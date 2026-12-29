import { addDays, toWibDate, TIMEZONE } from "../../common/dates.js";
import type { Manifest } from "./manifest.js";

export type BackupType = Manifest["backup_type"];

/** Backup malam mulai jam 02.00 WIB. */
const BACKUP_HOUR = 2;
const MAX_ATTEMPTS_PER_DAY = 5;

/**
 * Lama simpan sejak dibuat. Harian 30 hari dan mingguan 8 minggu (SDD §13.2); 460 hari menjamin sedikitnya
 * empat arsip triwulan selalu ada.
 */
export const KEEP_DAYS: Record<BackupType, number> = { DAILY: 30, WEEKLY: 56, QUARTERLY: 460, MANUAL: 90 };

export interface PastRun {
  id: string;
  backupType: BackupType;
  status: string;
  startedAt: Date;
  fileKey: string | null;
}

const hourInWib = new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "2-digit", hourCycle: "h23" });

const startOfWeek = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
const startOfQuarter = (date: string) => {
  const month = Math.floor((Number(date.slice(5, 7)) - 1) / 3) * 3 + 1;
  return `${date.slice(0, 5)}${String(month).padStart(2, "0")}-01`;
};

/**
 * Backup yang perlu dibuat sekarang, atau null. Dipanggil tiap jam, jadi malam yang terlewat karena server mati
 * atau gagal langsung disusul. Backup pertama yang berhasil dalam satu triwulan menjadi arsip triwulanan, dan yang
 * pertama dalam satu minggu menjadi arsip mingguan.
 */
export function dueBackup(runs: readonly PastRun[], now: Date): BackupType | null {
  const today = toWibDate(now);
  if (Number(hourInWib.format(now)) < BACKUP_HOUR) return null;
  const scheduled = runs.filter((run) => run.backupType !== "MANUAL");
  const isSince = (run: PastRun, date: string) => toWibDate(run.startedAt) >= date;
  const attempts = scheduled.filter((run) => isSince(run, today));
  // Berkas yang sudah jadi tetapi gagal diunggah diulang unggahannya, bukan dibuat lagi.
  if (attempts.some((run) => run.status === "RUNNING" || run.fileKey !== null)) return null;
  if (attempts.length >= MAX_ATTEMPTS_PER_DAY) return null;

  const done = scheduled.filter((run) => run.fileKey !== null);
  if (!done.some((run) => run.backupType === "QUARTERLY" && isSince(run, startOfQuarter(today)))) return "QUARTERLY";
  if (!done.some((run) => run.backupType !== "DAILY" && isSince(run, startOfWeek(today)))) return "WEEKLY";
  return "DAILY";
}

/** Backup yang lewat masa simpannya. Backup berhasil yang terbaru tidak pernah ikut dihapus. */
export function expiredRuns(runs: readonly PastRun[], now: Date): PastRun[] {
  const stored = runs.filter((run) => run.fileKey !== null);
  const newest = stored
    .filter((run) => run.status === "SUCCESS")
    .reduce<PastRun | null>((latest, run) => (!latest || run.startedAt > latest.startedAt ? run : latest), null);
  return stored.filter(
    (run) => run !== newest && now.getTime() - run.startedAt.getTime() > KEEP_DAYS[run.backupType] * 86_400_000,
  );
}
