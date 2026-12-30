import { statfs } from "node:fs/promises";
import { cpus, freemem, loadavg, totalmem } from "node:os";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Context } from "../../common/context.js";
import type { Database } from "../../db/client.js";
import { backupRuns, restoreDrills } from "../../db/schema/index.js";
import { countViolations } from "./facts.js";

const HOUR = 3_600_000;
const STALE_BACKUP_HOURS = 26;
const DRILL_INTERVAL_DAYS = 100;

export interface Alert {
  level: "critical" | "warning";
  code: string;
  message: string;
}

export interface Health {
  now: Date;
  backupConfigured: boolean;
  schedulerEnabled: boolean;
  offsiteEnabled: boolean;
  lastRunFailed: boolean;
  lastSuccessAt: Date | null;
  lastDrillAt: Date | null;
  violations: number;
  diskUsedPercent: number;
  memoryUsedPercent: number;
  cpuLoadPercent: number;
  connectionsUsedPercent: number;
}

/** Ambang peringatan mengikuti SDD §14.1. */
export function alertsFor(health: Health): Alert[] {
  const alerts: Alert[] = [];
  const add = (level: Alert["level"], code: string, message: string) => alerts.push({ level, code, message });
  const hoursSince = (date: Date | null) => (date ? (health.now.getTime() - date.getTime()) / HOUR : Infinity);

  if (health.violations > 0) {
    add("critical", "DATA_MISMATCH", "Stok, kuota resep, subtotal, atau penerimaan surat pesanan tidak cocok dengan catatan transaksinya. Hentikan penyesuaian stok dan hubungi pengelola sistem.");
  }
  if (!health.backupConfigured) add("critical", "BACKUP_NOT_CONFIGURED", "Backup belum dikonfigurasi di server.");
  else if (hoursSince(health.lastSuccessAt) > STALE_BACKUP_HOURS) {
    add("critical", "BACKUP_STALE", "Belum ada backup yang berhasil dalam 26 jam terakhir.");
  }
  if (health.lastRunFailed) add("critical", "BACKUP_FAILED", "Backup terakhir gagal.");
  if (health.backupConfigured && !health.schedulerEnabled) add("warning", "SCHEDULER_OFF", "Backup otomatis tidak aktif.");
  if (health.backupConfigured && !health.offsiteEnabled) {
    add("warning", "OFFSITE_DISABLED", "Backup hanya tersimpan di server ini. Unduh salinannya atau aktifkan Google Drive.");
  }
  if (hoursSince(health.lastDrillAt) > DRILL_INTERVAL_DAYS * 24) {
    add("warning", "RESTORE_UNTESTED", "Belum ada uji restore yang berhasil dalam 100 hari terakhir.");
  }
  if (health.diskUsedPercent > 85) add("critical", "DISK_FULL", `Disk server terpakai ${health.diskUsedPercent}%.`);
  else if (health.diskUsedPercent > 70) add("warning", "DISK_HIGH", `Disk server terpakai ${health.diskUsedPercent}%.`);
  if (health.memoryUsedPercent > 90) add("warning", "MEMORY_HIGH", `Memori server terpakai ${health.memoryUsedPercent}%.`);
  if (health.cpuLoadPercent > 90) add("warning", "CPU_HIGH", `Beban prosesor server ${health.cpuLoadPercent}% selama 15 menit terakhir.`);
  if (health.connectionsUsedPercent > 80) add("warning", "CONNECTIONS_HIGH", "Koneksi database hampir penuh.");
  return alerts;
}

const percent = (used: number, total: number) => Math.round((used / total) * 100);

export async function systemStatus(ctx: Context, pool: Database["pool"]) {
  const { config } = ctx;
  const [database, violations, [lastRun], [lastSuccess], [lastDrill], disk] = await Promise.all([
    ctx.db.execute<{ size: string; version: string; connections: number; max_connections: number }>(sql`
      select pg_database_size(current_database()) as size, current_setting('server_version') as version,
        (select count(*)::int from pg_stat_activity where datname = current_database()) as connections,
        current_setting('max_connections')::int as max_connections
    `),
    countViolations(pool),
    ctx.db.select().from(backupRuns).orderBy(desc(backupRuns.startedAt)).limit(1),
    ctx.db.select().from(backupRuns).where(eq(backupRuns.status, "SUCCESS")).orderBy(desc(backupRuns.startedAt)).limit(1),
    ctx.db
      .select()
      .from(restoreDrills)
      .where(and(eq(restoreDrills.status, "SUCCESS")))
      .orderBy(desc(restoreDrills.startedAt))
      .limit(1),
    statfs(process.cwd()),
  ]);
  const db = database.rows[0]!;
  const diskTotal = disk.blocks * disk.bsize;
  const diskFree = disk.bavail * disk.bsize;
  const memoryTotal = totalmem();
  const memoryFree = freemem();
  const health: Health = {
    now: ctx.now,
    backupConfigured: Boolean(config.BACKUP_DATABASE_URL) && config.BACKUP_ENCRYPTION_RECIPIENT.length > 0,
    schedulerEnabled: config.SCHEDULER_ENABLED,
    offsiteEnabled: config.GOOGLE_DRIVE_ENABLED,
    lastRunFailed: lastRun?.status === "FAILED",
    lastSuccessAt: lastSuccess?.startedAt ?? null,
    lastDrillAt: lastDrill?.startedAt ?? null,
    violations: Object.values(violations).reduce((sum, count) => sum + count, 0),
    diskUsedPercent: percent(diskTotal - diskFree, diskTotal),
    memoryUsedPercent: percent(memoryTotal - memoryFree, memoryTotal),
    // Rata-rata 15 menit untuk seluruh server, bukan hanya container ini. Selalu 0 di Windows.
    cpuLoadPercent: percent(loadavg()[2]!, cpus().length),
    connectionsUsedPercent: percent(db.connections, db.max_connections),
  };
  return {
    alerts: alertsFor(health),
    server_time: ctx.now,
    uptime_seconds: Math.round(process.uptime()),
    database: {
      version: db.version,
      size_bytes: Number(db.size),
      connections: db.connections,
      max_connections: db.max_connections,
      violations,
    },
    disk: { total_bytes: diskTotal, free_bytes: diskFree, used_percent: health.diskUsedPercent },
    memory: { total_bytes: memoryTotal, free_bytes: memoryFree, used_percent: health.memoryUsedPercent },
    cpu: { cores: cpus().length, load_percent: health.cpuLoadPercent },
    backup: {
      configured: health.backupConfigured,
      scheduler_enabled: health.schedulerEnabled,
      offsite_enabled: health.offsiteEnabled,
      last_status: lastRun?.status ?? null,
      last_success_at: health.lastSuccessAt,
      last_restore_drill_at: health.lastDrillAt,
    },
  };
}
