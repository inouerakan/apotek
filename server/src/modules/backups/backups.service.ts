import { randomUUID } from "node:crypto";
import { rm, stat } from "node:fs/promises";
import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { audit } from "../../common/audit.js";
import type { Context } from "../../common/context.js";
import { AppError, notFound } from "../../common/errors.js";
import type { AppConfig } from "../../config/env.js";
import type { Db } from "../../db/client.js";
import { backupRuns, restoreDrills, users } from "../../db/schema/index.js";
import { pageOf, totalRows } from "../../db/sql.js";
import type { JobQueue } from "../../jobs/queue.js";
import { sha256Of, writeTar } from "./archive.js";
import type { ListBackupsQuery, RecordDrillInput } from "./backups.schemas.js";
import { dumpEncrypted } from "./dump.js";
import { GoogleDriveStorage } from "./google-drive.js";
import { buildManifest, DUMP_ENTRY, guide, GUIDE_ENTRY, MANIFEST_ENTRY } from "./manifest.js";
import { expiredRuns, type BackupType } from "./schedule.js";
import { ChecksumMismatch, LocalPrivateStorage, type BackupStorage } from "./storage.js";

type Run = typeof backupRuns.$inferSelect;

/** Yang dibutuhkan untuk membuat backup, baik dari server maupun dari CLI. */
export interface BackupDeps {
  db: Db;
  config: AppConfig;
  clock: () => Date;
  local: LocalPrivateStorage;
  /** null bila salinan di luar server belum diaktifkan. */
  offsite: BackupStorage | null;
  onError: (message: string, error: unknown) => void;
}

export function backupDeps(input: Pick<BackupDeps, "db" | "config" | "clock" | "onError">): BackupDeps {
  const { config } = input;
  return {
    ...input,
    local: new LocalPrivateStorage(config.BACKUP_DIR),
    offsite: config.GOOGLE_DRIVE_ENABLED
      ? new GoogleDriveStorage({
          credentialsPath: config.GOOGLE_APPLICATION_CREDENTIALS!,
          folderId: config.GOOGLE_DRIVE_FOLDER_ID!,
        })
      : null,
  };
}

const CREATE_FAILED = "Backup gagal dibuat. Periksa log server.";
const OFFSITE_FAILED = "Backup tersimpan di server, tetapi belum berhasil disalin ke Google Drive. Akan dicoba lagi tiap jam.";
const INTERRUPTED = "Server berhenti sebelum backup selesai.";

async function update(deps: BackupDeps, id: string, values: Partial<Run>): Promise<Run> {
  const [run] = await deps.db.update(backupRuns).set(values).where(eq(backupRuns.id, id)).returning();
  return run!;
}

export async function startRun(deps: BackupDeps, type: BackupType, createdBy: string | null): Promise<Run> {
  const [run] = await deps.db
    .insert(backupRuns)
    .values({
      backupType: type,
      status: "RUNNING",
      storageTarget: deps.offsite ? "LOCAL+GOOGLE_DRIVE" : "LOCAL",
      startedAt: deps.clock(),
      createdBy,
    })
    .returning();
  return run!;
}

/**
 * Membuat arsip, memeriksanya, lalu menyalinnya ke luar server. Berstatus SUCCESS hanya setelah semua salinan
 * yang diaktifkan terbukti checksum-nya cocok (SDD §13.3).
 */
export async function performRun(deps: BackupDeps, run: Run): Promise<Run> {
  const { config, local } = deps;
  const stamp = run.startedAt.toISOString().replace(/[-:]|\.\d+/g, "");
  const name = `apotek-${stamp}-${run.backupType.toLowerCase()}-${run.id.slice(0, 8)}.tar`;
  const partial = `${local.pathOf(name)}.part`;
  const dumpPath = `${local.pathOf(name)}.dump.part`;
  let created: Run;
  try {
    const recipients = config.BACKUP_ENCRYPTION_RECIPIENT;
    if (!config.BACKUP_DATABASE_URL || recipients.length === 0) {
      throw new Error("BACKUP_DATABASE_URL dan BACKUP_ENCRYPTION_RECIPIENT wajib diisi.");
    }
    await local.prepare();
    const dump = await dumpEncrypted({
      databaseUrl: config.BACKUP_DATABASE_URL,
      recipients,
      path: dumpPath,
      pgBinDir: config.PG_BIN_DIR,
    });
    const manifest = buildManifest({ id: run.id, type: run.backupType, createdAt: run.startedAt, recipients, dump });
    const text = (content: string) => ({ content: Buffer.from(content, "utf8"), size: Buffer.byteLength(content) });
    await writeTar(
      partial,
      [
        { name: GUIDE_ENTRY, ...text(guide(manifest)) },
        { name: MANIFEST_ENTRY, ...text(JSON.stringify(manifest, null, 2)) },
        { name: DUMP_ENTRY, content: dumpPath, size: dump.encrypted.size },
      ],
      run.startedAt,
    );
    const object = { path: partial, name, sizeBytes: (await stat(partial)).size, sha256: await sha256Of(partial) };
    await local.store(object, await local.reserveId(name));
    created = await update(deps, run.id, {
      fileKey: name,
      checksumSha256: object.sha256,
      sizeBytes: object.sizeBytes,
      manifestJson: manifest,
      ...(deps.offsite
        ? { offsiteStatus: "PENDING" as const }
        : {
            offsiteStatus: "DISABLED" as const,
            status: "SUCCESS" as const,
            completedAt: deps.clock(),
            errorMessage: null,
          }),
    });
  } catch (error) {
    deps.onError("backup gagal dibuat", error);
    await rm(partial, { force: true });
    return update(deps, run.id, { status: "FAILED", completedAt: deps.clock(), errorMessage: CREATE_FAILED });
  } finally {
    await rm(dumpPath, { force: true });
  }
  return deps.offsite ? copyOffsite(deps, deps.offsite, created) : created;
}

async function copyOffsite(deps: BackupDeps, offsite: BackupStorage, run: Run): Promise<Run> {
  const name = run.fileKey!;
  let { remoteFileId } = run;
  try {
    if (!remoteFileId) {
      // Disimpan sebelum mengirim: pengiriman yang terputus diulang dengan id yang sama, jadi tidak pernah ganda.
      remoteFileId = await offsite.reserveId(name);
      await update(deps, run.id, { remoteFileId });
    }
    await offsite.store(
      { path: deps.local.pathOf(name), name, sizeBytes: run.sizeBytes!, sha256: run.checksumSha256! },
      remoteFileId,
    );
    const now = deps.clock();
    return await update(deps, run.id, {
      status: "SUCCESS",
      offsiteStatus: "UPLOADED",
      remoteUploadedAt: now,
      completedAt: now,
      errorMessage: null,
    });
  } catch (error) {
    deps.onError("backup gagal disalin ke luar server", error);
    if (remoteFileId && error instanceof ChecksumMismatch) {
      // Salinan yang isinya berbeda dibuang; percobaan berikutnya mengirim dari awal dengan id baru.
      await offsite.remove(remoteFileId).then(
        () => (remoteFileId = null),
        (reason: unknown) => deps.onError("salinan rusak gagal dihapus", reason),
      );
    }
    return update(deps, run.id, {
      remoteFileId,
      status: "FAILED",
      offsiteStatus: "FAILED",
      completedAt: deps.clock(),
      errorMessage: OFFSITE_FAILED,
    });
  }
}

/** Mengulang salinan yang belum sampai ke luar server. */
export async function retryOffsite(deps: BackupDeps) {
  if (!deps.offsite) return;
  const waiting = await deps.db
    .select()
    .from(backupRuns)
    .where(
      and(inArray(backupRuns.offsiteStatus, ["PENDING", "FAILED"]), isNotNull(backupRuns.fileKey), isNull(backupRuns.prunedAt)),
    )
    .orderBy(desc(backupRuns.startedAt));
  for (const run of waiting) if (await deps.local.exists(run.fileKey!)) await copyOffsite(deps, deps.offsite, run);
}

/** Dipanggil hanya setelah backup baru berhasil, sehingga kegagalan beruntun tidak pernah menghabiskan arsip lama. */
export async function pruneExpired(deps: BackupDeps) {
  const runs = await deps.db.select().from(backupRuns).where(and(isNotNull(backupRuns.fileKey), isNull(backupRuns.prunedAt)));
  for (const { id } of expiredRuns(runs, deps.clock())) {
    const run = runs.find((candidate) => candidate.id === id)!;
    try {
      if (run.remoteFileId && deps.offsite) await deps.offsite.remove(run.remoteFileId);
      await deps.local.remove(run.fileKey!);
      await update(deps, id, { prunedAt: deps.clock() });
    } catch (error) {
      deps.onError("arsip lama gagal dihapus", error);
    }
  }
}

export async function runBackup(deps: BackupDeps, type: BackupType, createdBy: string | null): Promise<Run> {
  const run = await performRun(deps, await startRun(deps, type, createdBy));
  if (run.status === "SUCCESS") await pruneExpired(deps);
  return run;
}

export async function failInterruptedBackups(db: Db, now: Date) {
  await db
    .update(backupRuns)
    .set({ status: "FAILED", completedAt: now, errorMessage: INTERRUPTED })
    .where(eq(backupRuns.status, "RUNNING"));
}

// ---------------------------------------------------------------------------------------------------------------------
// API admin

const runDto = (run: Run, createdByName: string | null) => ({
  id: run.id,
  type: run.backupType,
  status: run.status,
  storage_target: run.storageTarget,
  offsite_status: run.offsiteStatus,
  remote_uploaded_at: run.remoteUploadedAt,
  size_bytes: run.sizeBytes,
  checksum_sha256: run.checksumSha256,
  file_name: run.fileKey,
  can_download: run.fileKey !== null && run.prunedAt === null,
  started_at: run.startedAt,
  completed_at: run.completedAt,
  pruned_at: run.prunedAt,
  created_by_name: createdByName,
  error_message: run.errorMessage,
});

export async function listBackups(ctx: Context, query: ListBackupsQuery) {
  const rows = await ctx.db
    .select({ run: backupRuns, name: users.displayName, total: totalRows })
    .from(backupRuns)
    .leftJoin(users, eq(users.id, backupRuns.createdBy))
    .where(
      and(
        query.type ? eq(backupRuns.backupType, query.type) : undefined,
        query.status ? eq(backupRuns.status, query.status) : undefined,
      ),
    )
    .orderBy(desc(backupRuns.startedAt), backupRuns.id)
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);
  return pageOf(rows, query, ({ run, name }) => runDto(run, name));
}

async function findRun(ctx: Context, id: string) {
  const [row] = await ctx.db
    .select({ run: backupRuns, name: users.displayName })
    .from(backupRuns)
    .leftJoin(users, eq(users.id, backupRuns.createdBy))
    .where(eq(backupRuns.id, id));
  if (!row) throw notFound("Backup");
  return row;
}

export async function readBackup(ctx: Context, id: string) {
  const { run, name } = await findRun(ctx, id);
  return { ...runDto(run, name), manifest: run.manifestJson };
}

export async function requestBackup(ctx: Context, queue: JobQueue, deps: BackupDeps) {
  if (!ctx.config.BACKUP_DATABASE_URL || ctx.config.BACKUP_ENCRYPTION_RECIPIENT.length === 0) {
    throw new AppError("CONFLICT", "Backup belum dikonfigurasi di server. Hubungi pengelola server.");
  }
  if ((await ctx.db.$count(backupRuns, eq(backupRuns.status, "RUNNING"))) > 0) {
    throw new AppError("CONFLICT", "Masih ada backup yang berjalan.");
  }
  const run = await startRun(deps, "MANUAL", ctx.actor.userId);
  await audit(ctx.db, ctx, { action: "backup.create", entityType: "backup", entityId: run.id });
  queue.add(`backup ${run.id}`, async () => {
    const finished = await performRun(deps, run);
    if (finished.status === "SUCCESS") await pruneExpired(deps);
  });
  return runDto(run, ctx.actor.displayName);
}

/** Berkas yang diunduh sudah terenkripsi; membukanya tetap membutuhkan private key milik owner. */
export async function openBackup(ctx: Context, deps: BackupDeps, id: string) {
  const { run } = await findRun(ctx, id);
  if (!run.fileKey || run.prunedAt || !(await deps.local.exists(run.fileKey))) throw notFound("Berkas backup");
  await audit(ctx.db, ctx, { action: "backup.download", entityType: "backup", entityId: id });
  return { path: deps.local.pathOf(run.fileKey), fileName: run.fileKey, sizeBytes: run.sizeBytes! };
}

// ---------------------------------------------------------------------------------------------------------------------
// Uji restore

const drillDto = (drill: typeof restoreDrills.$inferSelect) => ({
  id: drill.id,
  backup_run_id: drill.backupRunId,
  file_name: drill.fileName,
  status: drill.status,
  started_at: drill.startedAt,
  completed_at: drill.completedAt,
  duration_ms: drill.durationMs,
  details: drill.detailsJson,
});

/** Uji restore dijalankan lewat CLI, biasanya di komputer lain; hasilnya dicatat di sini. */
export async function recordDrill(ctx: Context, input: RecordDrillInput) {
  const [drill] = await ctx.db
    .insert(restoreDrills)
    .values({
      id: randomUUID(),
      backupRunId: input.backupId,
      fileName: input.fileName,
      status: input.ok ? "SUCCESS" : "FAILED",
      startedAt: new Date(input.startedAt),
      completedAt: new Date(Date.parse(input.startedAt) + input.durationMs),
      durationMs: input.durationMs,
      detailsJson: { steps: input.steps },
    })
    .returning();
  await audit(ctx.db, ctx, { action: "restore_drill.record", entityType: "restore_drill", entityId: drill!.id, after: input });
  return drillDto(drill!);
}

export async function listDrills(ctx: Context, query: { page: number; pageSize: number }) {
  const rows = await ctx.db
    .select({ drill: restoreDrills, total: totalRows })
    .from(restoreDrills)
    .orderBy(desc(restoreDrills.startedAt))
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);
  return pageOf(rows, query, ({ drill }) => drillDto(drill));
}
