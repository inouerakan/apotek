import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runMaintenance } from "../../src/jobs/scheduler.js";
import { retryOffsite, runBackup, type BackupDeps } from "../../src/modules/backups/backups.service.js";
import { signInToDrive } from "../../src/modules/backups/drive-login.js";
import { GoogleDriveStorage } from "../../src/modules/backups/google-drive.js";
import type { Session, TestApp } from "../helpers/app.js";
import { createBackupApp } from "../helpers/backup.js";
import { startFakeDrive } from "../helpers/fake-drive.js";
import { cashSale, ok, sell, stockedMedicine } from "../helpers/fixtures.js";

let t: TestApp;
let deps: Awaited<ReturnType<typeof createBackupApp>>["deps"];
let admin: Session;
let medicine: { id: string };
let folder: string;
let errors: unknown[];

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), "apotek-backup-"));
  ({ t, errors, deps } = await createBackupApp());
  t.setNow("2026-06-16T03:00:00Z");
  admin = await t.as("ADMIN");
  medicine = await stockedMedicine(admin, 100, { cost: 1_000, price: 1_500 });
});
afterAll(async () => {
  await t.close();
  rmSync(folder, { recursive: true, force: true });
});

const stored = () => readdirSync(t.app.deps.config.BACKUP_DIR);

describe("Google Drive", () => {
  let drive: Awaited<ReturnType<typeof startFakeDrive>>;
  let online: BackupDeps;
  beforeAll(async () => {
    drive = await startFakeDrive(folder);
  });
  afterAll(() => drive.close());
  const withDrive = () => (online = deps({ offsite: new GoogleDriveStorage(drive.options) }));

  it("menyalin arsip ke folder Drive dan mencocokkan checksum-nya", async () => {
    const run = await runBackup(withDrive(), "MANUAL", null);
    expect(run).toMatchObject({ status: "SUCCESS", offsiteStatus: "UPLOADED", storageTarget: "LOCAL+GOOGLE_DRIVE" });
    const file = drive.files.get(run.remoteFileId!)!;
    expect(file).toMatchObject({ name: run.fileKey, parents: ["folder-uji"] });
    expect(createHash("sha256").update(file.content).digest("hex")).toBe(run.checksumSha256);
  });

  it("login akun Google biasa lewat browser menghasilkan kredensial yang langsung bisa dipakai", async () => {
    const credentials = await signInToDrive(drive.clientJson, (address) => {
      const callback = new URL(address).searchParams.get("redirect_uri")!;
      // Jawaban yang bukan milik login ini diabaikan.
      void fetch(`${callback}/?code=palsu&state=salah`).then(() => fetch(address));
    });
    expect(drive.state.scope).toBe("https://www.googleapis.com/auth/drive.file");
    const credentialsPath = join(folder, "authorized-user.json");
    writeFileSync(credentialsPath, JSON.stringify(credentials));
    const folderId = await new GoogleDriveStorage({ ...drive.options, credentialsPath }).createFolder("Backup Uji");
    const storage = new GoogleDriveStorage({ ...drive.options, credentialsPath, folderId });
    expect(await runBackup(deps({ offsite: storage }), "MANUAL", null)).toMatchObject({ offsiteStatus: "UPLOADED" });
  });

  it("mengulang unggahan yang terganggu tanpa membuat berkas ganda", async () => {
    drive.files.clear();
    drive.faults.push("unavailable", "lost-reply");
    drive.state.uploads = 0;
    const run = await runBackup(withDrive(), "MANUAL", null);
    expect(run).toMatchObject({ status: "SUCCESS", offsiteStatus: "UPLOADED" });
    // Unggahan kedua sampai walau jawabannya hilang, jadi tidak dikirim untuk ketiga kalinya.
    expect(drive.state.uploads).toBe(2);
    expect([...drive.files.keys()]).toEqual([run.remoteFileId]);
  });

  it("tidak menyebut berhasil bila Drive mati; menyusul begitu Drive kembali", async () => {
    drive.files.clear();
    drive.state.isDown = true;
    const run = await runBackup(withDrive(), "MANUAL", null);
    expect(run).toMatchObject({ status: "FAILED", offsiteStatus: "FAILED", errorMessage: expect.stringContaining("Google Drive") });
    expect(stored()).toContain(run.fileKey);

    drive.state.isDown = false;
    await retryOffsite(online);
    const [after] = ok(await admin.get("/admin/backups"));
    expect(after).toMatchObject({ id: run.id, status: "SUCCESS", offsite_status: "UPLOADED", error_message: null });
    expect(drive.files.size).toBe(1);
  });

  it("membuang salinan yang isinya berbeda, lalu mengirim ulang", async () => {
    drive.files.clear();
    drive.faults.push("corrupt");
    const run = await runBackup(withDrive(), "MANUAL", null);
    expect(run).toMatchObject({ status: "FAILED", offsiteStatus: "FAILED", remoteFileId: null });
    expect(String(errors)).toMatch(/Checksum berkas di Google Drive/);
    expect(drive.files.size).toBe(0);

    await retryOffsite(online);
    expect(ok(await admin.get(`/admin/backups/${run.id}`))).toMatchObject({ status: "SUCCESS", offsite_status: "UPLOADED" });
    const [file] = drive.files.values();
    expect(createHash("sha256").update(file!.content).digest("hex")).toBe(run.checksumSha256);
  });

  it("menghapus arsip lama di server dan di Drive setelah backup baru berhasil", async () => {
    drive.files.clear();
    t.setNow("2026-06-16T04:00:00Z");
    const old = await runBackup(withDrive(), "DAILY", null);
    expect(drive.files.has(old.remoteFileId!)).toBe(true);
    t.setNow("2026-07-20T04:00:00Z");
    const recent = await runBackup(withDrive(), "DAILY", null);
    expect([...drive.files.keys()]).toEqual([recent.remoteFileId]);
    expect(stored()).not.toContain(old.fileKey);
    expect(ok(await admin.get(`/admin/backups/${old.id}`))).toMatchObject({ can_download: false, pruned_at: expect.any(String) });
    expect((await admin.get(`/admin/backups/${old.id}/download`)).status).toBe(404);
  });
});

describe("Perawatan berkala", () => {
  it("membuat satu backup per malam dan membersihkan kunci idempotensi lama", async () => {
    t.setNow("2027-01-04T19:30:00Z");
    await sell(admin, [{ medicineId: medicine.id, quantity: 1 }]);
    const keys = async () => Number((await t.owner.query("select count(*) as n from idempotency_keys")).rows[0].n);
    expect(await keys()).toBeGreaterThan(1);
    const scheduled = async () =>
      ok(await admin.get("/admin/backups?pageSize=100")).filter((run: any) => run.started_at.startsWith("2027"));

    await runMaintenance(deps());
    expect(await keys()).toBe(1);
    expect(await scheduled()).toMatchObject([{ type: "QUARTERLY", status: "SUCCESS" }]);
    await runMaintenance(deps());
    expect(await scheduled()).toHaveLength(1);
    t.advance(24 * 3_600_000);
    await runMaintenance(deps());
    expect((await scheduled())[0]).toMatchObject({ type: "DAILY", status: "SUCCESS" });
  });

  it("transaksi ulang dengan kunci yang masih berlaku tetap mengembalikan hasil lama setelah pembersihan", async () => {
    const key = "kunci-uji-perawatan-01";
    const body = cashSale([{ medicineId: medicine.id, quantity: 1 }]);
    const first = ok(await admin.submit("/sales", body, key));
    await runMaintenance(deps());
    expect(ok(await admin.submit("/sales", body, key)).id).toBe(first.id);
  });
});

it("role backup hanya bisa membaca", async () => {
  const client = new pg.Client({ connectionString: t.urls.backup });
  await client.connect();
  await expect(client.query("update patients set name = 'x'")).rejects.toThrow(/permission denied/);
  await expect(client.query("delete from sales")).rejects.toThrow(/permission denied/);
  await client.end();
});
