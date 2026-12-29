import { createReadStream } from "node:fs";
import type { FastifyInstance } from "fastify";
import { defineRoutes } from "../../common/route.js";
import { idParams } from "../../common/validation.js";
import { createExportBody, listExportsQuery } from "./exports.schemas.js";
import * as service from "./exports.service.js";

export function exportRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Ekspor");
  route({
    method: "POST",
    url: "/exports",
    access: "reports.export",
    summary: "Meminta berkas PDF, XLSX, atau CSV; juga butuh izin membaca datanya",
    body: createExportBody,
    status: 202,
    handler: ({ ctx, body }) => service.createExport(ctx, app.deps, body),
  });
  route({
    method: "GET",
    url: "/exports",
    access: "reports.export",
    summary: "Ekspor milik sendiri",
    query: listExportsQuery,
    handler: ({ ctx, query }) => service.listExports(ctx, query),
  });
  route({
    method: "GET",
    url: "/exports/:id",
    access: "reports.export",
    summary: "Status ekspor",
    params: idParams,
    handler: ({ ctx, params }) => service.readExport(ctx, params.id),
  });
  route({
    method: "GET",
    url: "/exports/:id/download",
    access: "reports.export",
    summary: "Mengunduh berkas; hanya untuk pembuatnya selama masa simpan",
    params: idParams,
    handler: async ({ ctx, params, reply }) => {
      const file = await service.openExport(ctx, params.id);
      return reply
        .type(file.mime)
        .header("content-length", file.sizeBytes)
        .header("content-disposition", `attachment; filename="${file.fileName}"`)
        .send(createReadStream(file.path));
    },
  });
}
