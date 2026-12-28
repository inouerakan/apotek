import { createReadStream } from "node:fs";
import type { FastifyInstance } from "fastify";
import { defineRoutes } from "../../common/route.js";
import { idParams } from "../../common/validation.js";
import * as schemas from "./backups.schemas.js";
import * as service from "./backups.service.js";
import { systemStatus } from "./system-status.js";

/** Tidak ada endpoint restore: pemulihan hanya lewat CLI ke database terpisah (SDD §10.11). */
export function backupRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Backup dan server");
  const deps = service.backupDeps({
    db: app.deps.database.db,
    config: app.deps.config,
    clock: app.deps.clock,
    onError: (message, error) => app.log.error({ err: error }, message),
  });

  route({
    method: "GET",
    url: "/admin/backups",
    access: "backup.read",
    summary: "Riwayat backup",
    query: schemas.listBackupsQuery,
    handler: ({ ctx, query }) => service.listBackups(ctx, query),
  });
  route({
    method: "POST",
    url: "/admin/backups",
    access: "backup.create",
    summary: "Membuat backup sekarang",
    status: 202,
    handler: ({ ctx }) => service.requestBackup(ctx, app.deps.queue, deps),
  });
  route({
    method: "GET",
    url: "/admin/backups/:id",
    access: "backup.read",
    summary: "Status dan manifest backup",
    params: idParams,
    handler: ({ ctx, params }) => service.readBackup(ctx, params.id),
  });
  route({
    method: "GET",
    url: "/admin/backups/:id/download",
    access: "backup.read",
    summary: "Mengunduh arsip backup yang terenkripsi",
    params: idParams,
    handler: async ({ ctx, params, reply }) => {
      const file = await service.openBackup(ctx, deps, params.id);
      return reply
        .type("application/x-tar")
        .header("content-length", file.sizeBytes)
        .header("content-disposition", `attachment; filename="${file.fileName}"`)
        .send(createReadStream(file.path));
    },
  });
  route({
    method: "GET",
    url: "/admin/restore-drills",
    access: "backup.read",
    summary: "Riwayat uji restore",
    query: schemas.listDrillsQuery,
    handler: ({ ctx, query }) => service.listDrills(ctx, query),
  });
  route({
    method: "POST",
    url: "/admin/restore-drills",
    access: "backup.restore",
    summary: "Mencatat hasil uji restore yang dijalankan lewat CLI",
    body: schemas.recordDrillBody,
    status: 201,
    handler: ({ ctx, body }) => service.recordDrill(ctx, body),
  });
  route({
    method: "GET",
    url: "/admin/system-status",
    access: "backup.read",
    summary: "Kesehatan server, database, dan backup beserta peringatannya",
    handler: ({ ctx }) => systemStatus(ctx, app.deps.database.pool),
  });
}
