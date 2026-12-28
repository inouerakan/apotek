import type { FastifyInstance } from "fastify";
import { defineRoutes } from "../../common/route.js";
import { idParams } from "../../common/validation.js";
import * as schemas from "./sales.schemas.js";
import * as service from "./sales.service.js";
import { voidSale } from "./void.service.js";

export function saleRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Kasir");
  route({
    method: "POST",
    url: "/sales/quote",
    access: "sales.create",
    summary: "Pratinjau harga dan stok keranjang; tidak mengikat",
    body: schemas.quoteBody,
    handler: ({ ctx, body }) => service.quoteSale(ctx, body),
  });
  route({
    method: "POST",
    url: "/sales",
    access: "sales.create",
    summary: "Penjualan retail",
    body: schemas.createSaleBody,
    status: 201,
    idempotent: true,
    handler: ({ ctx, body, idempotency }) => service.checkout(ctx, body, idempotency),
  });
  route({
    method: "GET",
    url: "/sales",
    access: "sales.read",
    summary: "Daftar transaksi",
    query: schemas.listSalesQuery,
    handler: ({ ctx, query }) => service.listSales(ctx, query),
  });
  route({
    method: "GET",
    url: "/sales/:id",
    access: "sales.read",
    summary: "Detail transaksi",
    params: idParams,
    handler: ({ ctx, params }) => service.readSale(ctx, ctx.db, params.id),
  });
  route({
    method: "GET",
    url: "/sales/:id/receipt-data",
    access: "sales.read",
    summary: "Data struk pembelian",
    params: idParams,
    handler: ({ ctx, params }) => service.receiptData(ctx, params.id),
  });
  route({
    method: "POST",
    url: "/sales/:id/void",
    access: "sales.void",
    summary: "Membatalkan transaksi seutuhnya; penyerahan resep juga butuh izin dispensing.void",
    params: idParams,
    body: schemas.voidSaleBody,
    idempotent: true,
    handler: ({ ctx, params, body, idempotency }) => voidSale(ctx, params.id, body.reason, idempotency),
  });
}
