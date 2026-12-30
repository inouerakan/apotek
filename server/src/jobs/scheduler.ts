import { Cron } from "croner";
import { gte, lt } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { TIMEZONE } from "../common/dates.js";
import { backupRuns, idempotencyKeys } from "../db/schema/index.js";
import { backupDeps, retryOffsite, runBackup, type BackupDeps } from "../modules/backups/backups.service.js";
import { dueBackup } from "../modules/backups/schedule.js";
import { purgeExpiredExports } from "../modules/exports/exports.service.js";

/** Cukup untuk mengenali arsip triwulan yang sedang berjalan. */
const HISTORY_DAYS = 100;

/** Satu putaran perawatan. Kegagalan satu tugas tidak menghentikan tugas lainnya. */
export async function runMaintenance(deps: BackupDeps) {
  const { db, config, clock, onError } = deps;
  const attempt = async (name: string, work: () => Promise<unknown>) => {
    try {
      await work();
    } catch (error) {
      onError(`${name} gagal`, error);
    }
  };
  await attempt("pembersihan kunci idempotensi", () =>
    db.delete(idempotencyKeys).where(lt(idempotencyKeys.expiresAt, clock())),
  );
  await attempt("pembersihan ekspor", () => purgeExpiredExports(db, config, clock()));
  await attempt("salinan backup tertunda", () => retryOffsite(deps));
  await attempt("backup terjadwal", async () => {
    const since = new Date(clock().getTime() - HISTORY_DAYS * 86_400_000);
    const type = dueBackup(await db.select().from(backupRuns).where(gte(backupRuns.startedAt, since)), clock());
    if (type) await runBackup(deps, type, null);
  });
}

/** Berjalan tiap jam dan sekali saat server menyala, supaya backup malam yang terlewat segera disusul. */
export function startScheduler(app: FastifyInstance) {
  const deps = backupDeps({
    db: app.deps.database.db,
    config: app.deps.config,
    clock: app.deps.clock,
    onError: (message, error) => app.log.error({ err: error }, message),
  });
  const tick = () => app.deps.queue.add("perawatan berkala", () => runMaintenance(deps));
  tick();
  return new Cron("0 * * * *", { timezone: TIMEZONE }, tick);
}
