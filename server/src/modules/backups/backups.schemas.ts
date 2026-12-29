import { z } from "zod";
import { pagination, requiredText, uuid } from "../../common/validation.js";
import { backupType, jobStatus } from "../../db/schema/index.js";

export const listBackupsQuery = z.strictObject({
  ...pagination,
  type: z.enum(backupType.enumValues).optional(),
  status: z.enum(jobStatus.enumValues).optional(),
});
export const listDrillsQuery = z.strictObject(pagination);

/** Isi berkas laporan yang ditulis `npm run restore:check`. */
export const recordDrillBody = z.strictObject({
  backupId: uuid,
  fileName: requiredText("Nama berkas"),
  startedAt: z.iso.datetime({ error: "Waktu mulai tidak valid." }),
  durationMs: z.number().int().min(0).max(86_400_000),
  ok: z.boolean(),
  steps: z
    .array(z.strictObject({ name: requiredText("Langkah"), ok: z.boolean(), detail: z.string().max(500), ms: z.number().int().min(0) }))
    .min(1)
    .max(50),
});

export type ListBackupsQuery = z.output<typeof listBackupsQuery>;
export type RecordDrillInput = z.output<typeof recordDrillBody>;
