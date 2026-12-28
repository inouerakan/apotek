import { describe, expect, it } from "vitest";
import { dueBackup, expiredRuns, type BackupType, type PastRun } from "../../src/modules/backups/schedule.js";
import { alertsFor, type Health } from "../../src/modules/backups/system-status.js";

let sequence = 0;
const run = (startedAt: string, backupType: BackupType, extra: Partial<PastRun> = {}): PastRun => ({
  id: String(++sequence),
  backupType,
  status: "SUCCESS",
  startedAt: new Date(startedAt),
  fileKey: `${sequence}.tar`,
  ...extra,
});
const failed = (startedAt: string) => run(startedAt, "DAILY", { status: "FAILED", fileKey: null });
/** 02.00 WIB = 19.00 UTC hari sebelumnya. */
const at = (date: string, time = "02:00") => new Date(`${date}T${time}:00+07:00`);

describe("Jadwal backup", () => {
  it("mulai 02.00 WIB, sekali per malam", () => {
    const history = [run("2026-06-01T02:00:00+07:00", "QUARTERLY"), run("2026-06-15T02:00:00+07:00", "WEEKLY")];
    expect(dueBackup(history, at("2026-06-16", "01:59"))).toBeNull();
    expect(dueBackup(history, at("2026-06-16", "02:00"))).toBe("DAILY");
    expect(dueBackup([...history, run("2026-06-16T02:00:00+07:00", "DAILY")], at("2026-06-16", "03:00"))).toBeNull();
  });

  it("menyusul malam yang terlewat begitu server menyala", () => {
    const history = [run("2026-06-01T02:00:00+07:00", "QUARTERLY"), run("2026-06-15T02:00:00+07:00", "WEEKLY")];
    expect(dueBackup(history, at("2026-06-18", "08:30"))).toBe("DAILY");
  });

  it("menjadikan backup pertama tiap triwulan dan tiap minggu sebagai arsip berumur panjang", () => {
    expect(dueBackup([], at("2026-06-16"))).toBe("QUARTERLY");
    const history = [run("2026-06-10T02:00:00+07:00", "QUARTERLY")];
    // 15 Juni 2026 adalah Senin.
    expect(dueBackup(history, at("2026-06-14"))).toBe("DAILY");
    expect(dueBackup(history, at("2026-06-15"))).toBe("WEEKLY");
    expect(dueBackup(history, at("2026-07-01"))).toBe("QUARTERLY");
  });

  it("mencoba lagi setelah gagal, tetapi tidak tanpa batas", () => {
    const history = [run("2026-06-15T02:00:00+07:00", "QUARTERLY"), failed("2026-06-16T02:00:00+07:00")];
    expect(dueBackup(history, at("2026-06-16", "03:00"))).toBe("DAILY");
    const many = [...history, ...["03", "04", "05", "06"].map((hour) => failed(`2026-06-16T${hour}:00:00+07:00`))];
    expect(dueBackup(many, at("2026-06-16", "07:00"))).toBeNull();
    // Arsip yang sudah jadi tetapi gagal diunggah tidak dibuat ulang.
    const unsent = run("2026-06-16T02:00:00+07:00", "DAILY", { status: "FAILED" });
    expect(dueBackup([history[0]!, unsent], at("2026-06-16", "03:00"))).toBeNull();
  });

  it("backup manual tidak menggantikan backup malam", () => {
    const history = [run("2026-06-15T02:00:00+07:00", "QUARTERLY"), run("2026-06-16T01:00:00+07:00", "MANUAL")];
    expect(dueBackup(history, at("2026-06-16"))).toBe("DAILY");
  });
});

describe("Masa simpan", () => {
  it("setelah dua tahun tersisa ±30 harian, 8 mingguan, dan minimal 4 triwulanan", () => {
    let kept: PastRun[] = [];
    for (let day = 0; day < 730; day++) {
      const now = new Date(at("2026-01-01").getTime() + day * 86_400_000);
      const type = dueBackup(kept, now);
      expect(type).not.toBeNull();
      kept.push(run(now.toISOString(), type!));
      const removed = new Set(expiredRuns(kept, now));
      kept = kept.filter((entry) => !removed.has(entry));
    }
    const count = (type: BackupType) => kept.filter((entry) => entry.backupType === type).length;
    // Beberapa hari dalam sebulan diwakili arsip mingguan atau triwulanan.
    expect(count("DAILY") + count("WEEKLY") + count("QUARTERLY")).toBeGreaterThanOrEqual(30 + 4 + 4);
    expect(count("WEEKLY")).toBeGreaterThanOrEqual(7);
    expect(count("WEEKLY")).toBeLessThanOrEqual(9);
    expect(count("QUARTERLY")).toBeGreaterThanOrEqual(5);
    expect(kept.length).toBeLessThan(50);
  });

  it("tidak pernah menghapus satu-satunya backup yang berhasil", () => {
    const only = run("2025-01-01T02:00:00+07:00", "DAILY");
    const unsent = run("2025-01-02T02:00:00+07:00", "DAILY", { status: "FAILED" });
    expect(expiredRuns([only, unsent], at("2026-06-16"))).toEqual([unsent]);
  });
});

describe("Peringatan server", () => {
  const healthy: Health = {
    now: at("2026-06-16", "10:00"),
    backupConfigured: true,
    schedulerEnabled: true,
    offsiteEnabled: true,
    lastRunFailed: false,
    lastSuccessAt: at("2026-06-16"),
    lastDrillAt: at("2026-06-01"),
    violations: 0,
    diskUsedPercent: 40,
    memoryUsedPercent: 60,
    connectionsUsedPercent: 10,
  };
  const codes = (change: Partial<Health>) => alertsFor({ ...healthy, ...change }).map((alert) => alert.code);

  it("diam saat semuanya sehat", () => expect(codes({})).toEqual([]));
  it("memberi tahu backup yang gagal, terlambat, atau tidak punya salinan di luar server", () => {
    expect(codes({ lastRunFailed: true })).toEqual(["BACKUP_FAILED"]);
    expect(codes({ lastSuccessAt: at("2026-06-15", "02:00") })).toEqual(["BACKUP_STALE"]);
    expect(codes({ lastSuccessAt: null })).toEqual(["BACKUP_STALE"]);
    expect(codes({ offsiteEnabled: false })).toEqual(["OFFSITE_DISABLED"]);
    expect(codes({ lastDrillAt: null })).toEqual(["RESTORE_UNTESTED"]);
  });
  it("memberi tahu disk, memori, dan data yang tidak cocok", () => {
    expect(codes({ diskUsedPercent: 71 })).toEqual(["DISK_HIGH"]);
    expect(codes({ diskUsedPercent: 90, memoryUsedPercent: 95 })).toEqual(["DISK_FULL", "MEMORY_HIGH"]);
    expect(codes({ violations: 1 })).toEqual(["DATA_MISMATCH"]);
  });
});
