import type { FastifyInstance } from "fastify";
import { defineRoutes } from "../../common/route.js";
import { idParams } from "../../common/validation.js";
import * as schemas from "./inventory.schemas.js";
import * as service from "./inventory.service.js";

export function inventoryRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Persediaan");
  route({
    method: "GET",
    url: "/inventory/stock",
    access: "inventory.read",
    summary: "Stok per obat: tersedia, hampir kedaluwarsa, kedaluwarsa, dan karantina",
    query: schemas.stockQuery,
    handler: ({ ctx, query }) => service.listStock(ctx, query),
  });
  route({
    method: "GET",
    url: "/inventory/batches",
    access: "inventory.read",
    summary: "Daftar batch",
    query: schemas.batchesQuery,
    handler: ({ ctx, query }) => service.listBatches(ctx, query),
  });
  route({
    method: "PATCH",
    url: "/inventory/batches/:id",
    access: "inventory.adjust",
    summary: "Mengoreksi nomor batch, tanggal kedaluwarsa, atau karantina",
    params: idParams,
    body: schemas.updateBatchBody,
    handler: ({ ctx, params, body }) => service.updateBatch(ctx, params.id, body),
  });
  route({
    method: "GET",
    url: "/inventory/movements",
    access: "inventory.read",
    summary: "Ledger mutasi stok",
    query: schemas.movementsQuery,
    handler: ({ ctx, query }) => service.listMovements(ctx, query),
  });
  route({
    method: "GET",
    url: "/inventory/reconciliation",
    access: "inventory.read",
    summary: "Mencocokkan sisa setiap batch dengan ledger",
    handler: ({ ctx }) => service.reconciliation(ctx),
  });
  route({
    method: "GET",
    url: "/inventory/adjustments",
    access: "inventory.read",
    summary: "Daftar penyesuaian stok",
    query: schemas.listAdjustmentsQuery,
    handler: ({ ctx, query }) => service.listAdjustments(ctx, query),
  });
  route({
    method: "GET",
    url: "/inventory/adjustments/:id",
    access: "inventory.read",
    summary: "Detail penyesuaian: jumlah sistem, hasil hitung, dan selisih",
    params: idParams,
    handler: ({ ctx, params }) => service.readAdjustment(ctx, ctx.db, params.id),
  });
  route({
    method: "POST",
    url: "/inventory/adjustments",
    access: "inventory.adjust",
    summary: "Membuat draf penyesuaian; stok belum berubah",
    body: schemas.createAdjustmentBody,
    status: 201,
    handler: ({ ctx, body }) => service.createAdjustment(ctx, body),
  });
  route({
    method: "POST",
    url: "/inventory/adjustments/:id/post",
    access: "inventory.adjust",
    summary: "Menerapkan penyesuaian ke stok",
    params: idParams,
    idempotent: true,
    handler: ({ ctx, params, idempotency }) => service.postAdjustment(ctx, params.id, idempotency),
  });
  route({
    method: "POST",
    url: "/inventory/adjustments/:id/cancel",
    access: "inventory.adjust",
    summary: "Membatalkan draf penyesuaian",
    params: idParams,
    handler: ({ ctx, params }) => service.cancelAdjustment(ctx, params.id),
  });
}
