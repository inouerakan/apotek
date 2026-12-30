import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateX25519Identity } from "age-encryption";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { failInterruptedBackups, runBackup, startRun } from "../../src/modules/backups/backups.service.js";
import { restoreDrill } from "../../src/modules/backups/drill.js";
import { openArchive, restoreArchive, StepLog } from "../../src/modules/backups/restore.js";
import type { Session, TestApp } from "../helpers/app.js";
import { createBackupApp, pgBinDir } from "../helpers/backup.js";
import { createPatient, createPrescription, linkedDoctor, ok, sell, stockedMedicine } from "../helpers/fixtures.js";

const PATIENT = "Pasien Rahasia Uji";

let t: TestApp;
let deps: Awaited<ReturnType<typeof createBackupApp>>["deps"];
let admin: Session;
let medicine: { id: string };
let folder: string;
let identity: string;
let errors: unknown[];

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), "apotek-backup-"));
  ({ t, identity, errors, deps } = await createBackupApp());
  t.setNow("2026-06-16T03:00:00Z");
  admin = await t.as("ADMIN");
  medicine = await stockedMedicine(admin, 1_000, { cost: 1_000, price: 1_500 });
  const patient = await createPatient(admin, { name: PATIENT, nik: "3201010101010009" });
  const doctor = await linkedDoctor(t, admin);
  const prescription = await createPrescription(doctor.session, {
    patientId: patient.id,
    repeatSchedule: "ONCE",
    items: [{ medicineId: medicine.id, quantityPrescribed: 10 }],
  });
  ok(
    await admin.submit(`/prescriptions/${prescription.id}/dispense`, {
      expectedVersion: prescription.version,
      items: [{ prescriptionItemId: prescription.items[0].id, quantity: 4 }],
      payments: [{ method: "CASH", amount: 1_000_000 }],
    }),
  );
  const mistaken = await sell(admin, [{ medicineId: medicine.id, quantity: 3 }]);
  ok(await admin.submit(`/sales/${mistaken.id}/void`, { reason: "Salah pilih obat" }));
});
afterAll(async () => {
  await t.close();
  rmSync(folder, { recursive: true, force: true });
});

const stored = () => readdirSync(t.app.deps.config.BACKUP_DIR);

/** Backup lewat API, lalu diunduh seperti yang dilakukan admin. */
async function download() {
  const job = ok(await admin.post("/admin/backups"));
  await t.app.deps.queue.idle();
  const run = ok(await admin.get(`/admin/backups/${job.id}`));
  const reply = await admin.get(`/admin/backups/${job.id}/download`);
  const path = join(folder, run.file_name);
  writeFileSync(path, reply.raw);
  return { run, raw: reply.raw, path };
}

describe("Backup dan restore", () => {
  it("backup terenkripsi bisa dipulihkan ke database baru dan aplikasinya berjalan", async () => {
    const { run, raw, path } = await download();
    expect(run).toMatchObject({ type: "MANUAL", status: "SUCCESS", offsite_status: "DISABLED", can_download: true });
    expect(createHash("sha256").update(raw).digest("hex")).toBe(run.checksum_sha256);
    expect(run.manifest.facts.tables).toMatchObject({ patients: 1, prescriptions: 1, sales: 2, sale_voids: 1 });
    expect(run.manifest.facts.violations).toEqual({
      stock_off_ledger: 0,
      prescriptions_off_dispensing: 0,
      sales_off_items: 0,
      orders_off_receipts: 0,
    });

    // Petunjuk bisa dibaca tanpa kunci; data pasien tidak.
    const text = raw.toString("latin1");
    expect(text).toContain("CARA MEMULIHKAN BACKUP");
    expect(text).toContain("age-encryption.org/v1");
    expect(text).not.toMatch(new RegExp(`${PATIENT}|3201010101010009|PGDMP`));

    const report = await restoreDrill({ archivePath: path, identities: [identity], adminUrl: inject("adminUrl"), pgBinDir });
    expect(report.steps.filter((step) => !step.ok)).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.steps.map((step) => step.name)).toEqual([
      "Checksum arsip",
      "Database tujuan kosong",
      "Dekripsi dan pg_restore",
      "Versi skema",
      "Jumlah baris per tabel",
      "Total penjualan dan stok",
      "Konsistensi data",
      "Migration ke versi aplikasi ini",
      "Uji aplikasi",
    ]);
    const leftovers = await t.owner.query("select datname from pg_database where datname like 'apotek_drill_%'");
    expect(leftovers.rows).toEqual([]);

    // Hasilnya dicatat admin dan menghilangkan peringatan.
    const codes = async () => ok(await admin.get("/admin/system-status")).alerts.map((alert: any) => alert.code);
    expect(await codes()).toContain("RESTORE_UNTESTED");
    t.setNow(report.startedAt);
    expect((await admin.post("/admin/restore-drills", report)).status).toBe(201);
    expect(await codes()).not.toContain("RESTORE_UNTESTED");
    expect(ok(await admin.get("/admin/restore-drills"))[0]).toMatchObject({ status: "SUCCESS", backup_run_id: run.id });
    t.setNow("2026-06-16T03:10:00Z");
  });

  it("tetap konsisten walau kasir bertransaksi selama backup berjalan", async () => {
    let isRunning = true;
    let count = 0;
    const selling = (async () => {
      while (isRunning) {
        await sell(admin, [{ medicineId: medicine.id, quantity: 1 }]);
        count += 1;
      }
    })();
    const run = await runBackup(deps(), "MANUAL", null);
    isRunning = false;
    await selling;
    expect(run.status).toBe("SUCCESS");
    expect(count).toBeGreaterThan(0);
    const report = await restoreDrill({
      archivePath: join(t.app.deps.config.BACKUP_DIR, run.fileKey!),
      identities: [identity],
      adminUrl: inject("adminUrl"),
      pgBinDir,
    });
    expect(report.steps.filter((step) => !step.ok)).toEqual([]);
  });

  it("menolak kunci yang salah, berkas rusak, dan database yang sudah berisi", async () => {
    const { path } = await download();
    const drill = (archivePath: string, key: string) =>
      restoreDrill({ archivePath, identities: [key], adminUrl: inject("adminUrl"), pgBinDir });

    const wrongKey = await drill(path, await generateX25519Identity());
    expect(wrongKey.ok).toBe(false);
    expect(wrongKey.steps.at(-1)).toMatchObject({ name: "Dekripsi dan pg_restore", ok: false, detail: expect.stringContaining("Private key") });

    const damaged = readFileSync(path);
    damaged[damaged.length - 3_000]! ^= 1;
    const damagedPath = join(folder, "rusak.tar");
    writeFileSync(damagedPath, damaged);
    const broken = await drill(damagedPath, identity);
    expect(broken.steps).toMatchObject([{ name: "Checksum arsip", ok: false }]);

    writeFileSync(damagedPath, damaged.subarray(0, damaged.length - 20_000));
    await expect(openArchive(damagedPath)).rejects.toThrow(/terpotong/);

    // Database yang sedang dipakai aplikasi tidak bisa tertimpa.
    const log = new StepLog();
    await expect(
      restoreArchive(log, await openArchive(path), { identities: [identity], targetUrl: t.urls.owner, pgBinDir }),
    ).rejects.toThrow(/sudah berisi tabel/);
    expect(ok(await admin.get("/patients"))).toHaveLength(1);
  });

  it("kegagalan tercatat jelas, tanpa sisa berkas dan tanpa menghapus arsip lama", async () => {
    const before = stored();
    const config = { ...t.app.deps.config, PG_BIN_DIR: join(folder, "tidak-ada") };
    const run = await runBackup(deps({ config }), "DAILY", null);
    expect(run).toMatchObject({ status: "FAILED", fileKey: null, errorMessage: "Backup gagal dibuat. Periksa log server." });
    expect(errors).toHaveLength(1);
    expect(stored()).toEqual(before);
    expect(stored().filter((name) => name.endsWith(".part"))).toEqual([]);
    const status = ok(await admin.get("/admin/system-status"));
    expect(status.alerts.map((alert: any) => alert.code)).toContain("BACKUP_FAILED");
  });

  it("menolak backup kedua selagi yang pertama berjalan, dan melepasnya bila server sempat mati", async () => {
    const stuck = await startRun(deps(), "DAILY", null);
    expect((await admin.post("/admin/backups")).body.code).toBe("CONFLICT");
    await failInterruptedBackups(t.database.db, t.app.deps.clock());
    expect(ok(await admin.get(`/admin/backups/${stuck.id}`))).toMatchObject({
      status: "FAILED",
      can_download: false,
      error_message: "Server berhenti sebelum backup selesai.",
    });
    expect((await admin.post("/admin/backups")).status).toBe(202);
    await t.app.deps.queue.idle();
  });

  it("hanya admin yang bisa membuat, melihat, dan mengunduh", async () => {
    const [run] = ok(await admin.get("/admin/backups?status=SUCCESS"));
    for (const role of ["PHARMACIST", "CASHIER", "DOCTOR"] as const) {
      const session = await t.as(role);
      expect((await session.post("/admin/backups")).status).toBe(403);
      expect((await session.get(`/admin/backups/${run.id}/download`)).status).toBe(403);
      expect((await session.get("/admin/system-status")).status).toBe(403);
    }
    const logs = await t.owner.query("select 1 from audit_logs where action = 'backup.download'");
    expect(logs.rowCount).toBeGreaterThan(0);
  });
});
