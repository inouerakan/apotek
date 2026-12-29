import type { FastifyInstance } from "fastify";
import { defineRoutes } from "../../common/route.js";
import { idParams } from "../../common/validation.js";
import * as schemas from "./purchases.schemas.js";
import * as service from "./purchases.service.js";

export function purchaseRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Pembelian");
  route({
    method: "GET",
    url: "/purchase-invoices",
    access: "purchases.read",
    summary: "Daftar faktur pembelian",
    query: schemas.listInvoicesQuery,
    handler: ({ ctx, query }) => service.listInvoices(ctx, query),
  });
  route({
    method: "GET",
    url: "/purchase-invoices/:id",
    access: "purchases.read",
    summary: "Detail faktur beserta semua barisnya",
    params: idParams,
    handler: ({ ctx, params }) => service.readInvoice(ctx.db, params.id),
  });
  route({
    method: "POST",
    url: "/purchase-invoices",
    access: "purchases.create",
    summary: "Membuat draf faktur; stok belum berubah",
    body: schemas.createInvoiceBody,
    status: 201,
    handler: ({ ctx, body }) => service.createInvoice(ctx, body),
  });
  route({
    method: "PATCH",
    url: "/purchase-invoices/:id",
    access: "purchases.create",
    summary: "Mengganti isi draf faktur",
    params: idParams,
    body: schemas.updateInvoiceBody,
    handler: ({ ctx, params, body }) => service.updateInvoice(ctx, params.id, body),
  });
  route({
    method: "POST",
    url: "/purchase-invoices/:id/post",
    access: "purchases.post",
    summary: "Memposting faktur: semua baris masuk stok sekaligus",
    params: idParams,
    idempotent: true,
    handler: ({ ctx, params, idempotency }) => service.postInvoice(ctx, params.id, idempotency),
  });
  route({
    method: "POST",
    url: "/purchase-invoices/:id/void",
    access: { anyOf: ["purchases.create", "purchases.void"] },
    summary: "Membatalkan draf, atau faktur terposting yang stoknya masih utuh",
    params: idParams,
    body: schemas.voidInvoiceBody,
    handler: ({ ctx, params, body }) => service.voidInvoice(ctx, params.id, body.reason),
  });
  route({
    method: "POST",
    url: "/purchase-invoices/:id/order-links",
    access: "purchases.post",
    summary: "Menautkan baris faktur ke surat pesanan, atau melepasnya; stok tidak berubah",
    params: idParams,
    body: schemas.orderLinksBody,
    handler: ({ ctx, params, body }) => service.linkOrders(ctx, params.id, body),
  });
}
