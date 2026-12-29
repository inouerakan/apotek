import { mkdir, rm, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { audit } from "../../common/audit.js";
import type { Context } from "../../common/context.js";
import { AppError, notFound } from "../../common/errors.js";
import type { AppDeps } from "../../common/route.js";
import type { AppConfig } from "../../config/env.js";
import type { Db } from "../../db/client.js";
import { exportJobs } from "../../db/schema/index.js";
import { pageOf, totalRows } from "../../db/sql.js";
import { activeSettings } from "../pharmacy-settings/pharmacy-settings.service.js";
import { assertMayExport, collect, describe, TITLES } from "./exports.data.js";
import type { CreateExportInput, ExportType } from "./exports.schemas.js";
import { renderToFile } from "./render.js";

type Job = typeof exportJobs.$inferSelect;
type Background = Pick<AppDeps, "queue" | "clock">;

const FORMATS = {
  PDF: { mime: "application/pdf", limit: { rows: 3_000, hint: "Pilih XLSX atau CSV, atau persempit saringannya." } },
  XLSX: {
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    limit: { rows: 50_000, hint: "Persempit rentang tanggal atau saringannya." },
  },
  CSV: { mime: "text/csv; charset=utf-8", limit: { rows: 50_000, hint: "Persempit rentang tanggal atau saringannya." } },
} as const;

const MAX_WAITING = 3;
const UNEXPECTED = "Berkas gagal dibuat. Coba lagi, atau hubungi admin bila berulang.";
const INTERRUPTED = "Server dimulai ulang sebelum berkas selesai. Silakan ekspor ulang.";

const pathOf = (config: AppConfig, fileKey: string) => join(resolve(config.EXPORT_DIR), fileKey);

/** Status yang dilihat pengguna: berkas yang lewat masa simpannya tidak menunggu pembersihan berkala. */
const statusAt = (job: Job, now: Date) =>
  job.status === "SUCCESS" && job.expiresAt !== null && job.expiresAt <= now ? "EXPIRED" : job.status;

const jobDto = (job: Job, now: Date) => ({
  id: job.id,
  type: job.exportType,
  title: TITLES[job.exportType as ExportType],
  format: job.format,
  filters: job.filtersJson,
  status: statusAt(job, now),
  file_name: job.fileName,
  row_count: job.rowCount,
  size_bytes: job.sizeBytes,
  checksum_sha256: job.checksumSha256,
  created_at: job.createdAt,
  completed_at: job.completedAt,
  expires_at: job.expiresAt,
  error_message: job.errorMessage,
});

export async function createExport(ctx: Context, background: Background, input: CreateExportInput) {
  assertMayExport(ctx, input.type);
  const waiting = await ctx.db.$count(
    exportJobs,
    and(eq(exportJobs.requestedBy, ctx.actor.userId), inArray(exportJobs.status, ["PENDING", "RUNNING"])),
  );
  if (waiting >= MAX_WAITING) throw new AppError("CONFLICT", "Masih ada ekspor Anda yang diproses. Tunggu sampai selesai.");

  const job = await ctx.db.transaction(async (tx) => {
    const [created] = await tx
      .insert(exportJobs)
      .values({
        requestedBy: ctx.actor.userId,
        exportType: input.type,
        filtersJson: input.filters,
        format: input.format,
        createdAt: ctx.now,
      })
      .returning();
    await audit(tx, ctx, { action: "export.create", entityType: "export", entityId: created!.id, after: input });
    return created!;
  });
  background.queue.add(`ekspor ${job.id}`, () => run(ctx, background.clock, job.id, input));
  return jobDto(job, ctx.now);
}

async function run(ctx: Context, clock: () => Date, id: string, input: CreateExportInput) {
  const update = (values: Partial<Job>) => ctx.db.update(exportJobs).set(values).where(eq(exportJobs.id, id));
  try {
    await update({ status: "RUNNING" });
    const { limit } = FORMATS[input.format];
    const { range, tables } = await collect(ctx, input, limit);
    const extension = input.format.toLowerCase();
    const fileKey = `${id}.${extension}`;
    await mkdir(resolve(ctx.config.EXPORT_DIR), { recursive: true, mode: 0o700 });
    const rendered = await renderToFile({
      format: input.format,
      path: pathOf(ctx.config, fileKey),
      report: {
        pharmacy: (await activeSettings(ctx.db)).pharmacyName,
        title: TITLES[input.type],
        subtitle: await describe(ctx, input, range),
        generatedAt: ctx.now.toISOString(),
        generatedBy: ctx.actor.displayName,
        tables,
      },
    });
    const completedAt = clock();
    const period = range ? `${range.dateFrom}_${range.dateTo}` : ctx.today;
    await update({
      status: "SUCCESS",
      fileKey,
      fileName: `${TITLES[input.type].toLowerCase().replaceAll(" ", "-")}_${period}.${extension}`,
      rowCount: tables[0]!.rows.length,
      sizeBytes: rendered.sizeBytes,
      checksumSha256: rendered.sha256,
      completedAt,
      expiresAt: new Date(completedAt.getTime() + ctx.config.EXPORT_TTL_HOURS * 3_600_000),
    });
  } catch (error) {
    // Pengguna hanya menerima pesan yang memang ditulis untuknya; sisanya masuk log server.
    const expected = error instanceof AppError;
    await update({ status: "FAILED", completedAt: clock(), errorMessage: expected ? error.message : UNEXPECTED });
    if (!expected) throw error;
  }
}

export async function listExports(ctx: Context, query: { page: number; pageSize: number }) {
  const rows = await ctx.db
    .select({ job: exportJobs, total: totalRows })
    .from(exportJobs)
    .where(eq(exportJobs.requestedBy, ctx.actor.userId))
    .orderBy(desc(exportJobs.createdAt), exportJobs.id)
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);
  return pageOf(rows, query, ({ job }) => jobDto(job, ctx.now));
}

/** Hanya pembuatnya: isi berkas mengikuti hak akses orang yang memintanya. */
async function ownJob(ctx: Context, id: string) {
  const [job] = await ctx.db
    .select()
    .from(exportJobs)
    .where(and(eq(exportJobs.id, id), eq(exportJobs.requestedBy, ctx.actor.userId)));
  if (!job) throw notFound("Ekspor");
  return job;
}

export const readExport = async (ctx: Context, id: string) => jobDto(await ownJob(ctx, id), ctx.now);

/** Izin diperiksa lagi saat mengunduh, karena bisa sudah dicabut sejak berkas dibuat. */
export async function openExport(ctx: Context, id: string) {
  const job = await ownJob(ctx, id);
  assertMayExport(ctx, job.exportType as ExportType);
  const status = statusAt(job, ctx.now);
  if (status === "EXPIRED") throw new AppError("CONFLICT", "Berkas ekspor sudah kedaluwarsa. Silakan ekspor ulang.");
  if (status !== "SUCCESS") throw new AppError("CONFLICT", "Berkas ekspor belum tersedia.");
  const path = pathOf(ctx.config, job.fileKey!);
  if (!(await stat(path).catch(() => null))) throw notFound("Berkas ekspor");
  await audit(ctx.db, ctx, { action: "export.download", entityType: "export", entityId: id });
  return { path, fileName: job.fileName!, mime: FORMATS[job.format].mime, sizeBytes: job.sizeBytes! };
}

/** Menghapus berkas yang lewat masa simpannya; catatannya tetap ada. */
export async function purgeExpiredExports(db: Db, config: AppConfig, now: Date): Promise<number> {
  const expired = await db
    .select()
    .from(exportJobs)
    .where(and(eq(exportJobs.status, "SUCCESS"), lt(exportJobs.expiresAt, now)));
  for (const job of expired) {
    await rm(pathOf(config, job.fileKey!), { force: true });
    await db.update(exportJobs).set({ status: "EXPIRED", fileKey: null }).where(eq(exportJobs.id, job.id));
  }
  return expired.length;
}

/** Antrean hidup di dalam proses; pekerjaan yang tertinggal saat server mati tidak akan dilanjutkan. */
export async function failInterruptedExports(db: Db, now: Date) {
  await db
    .update(exportJobs)
    .set({ status: "FAILED", completedAt: now, errorMessage: INTERRUPTED })
    .where(inArray(exportJobs.status, ["PENDING", "RUNNING"]));
}
