import type { FastifyInstance } from "fastify";
import { defineRoutes } from "../../common/route.js";
import { idParams } from "../../common/validation.js";
import * as schemas from "./dispensing.schemas.js";
import * as service from "./dispensing.service.js";

export function dispensingRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Penyerahan obat");
  route({
    method: "POST",
    url: "/prescriptions/:id/dispense-quote",
    access: "dispensing.create",
    summary: "Usulan jumlah dan pratinjau tagihan penyerahan; tidak mengikat",
    params: idParams,
    body: schemas.dispenseQuoteBody,
    handler: ({ ctx, params, body }) => service.dispenseQuote(ctx, params.id, body),
  });
  route({
    method: "POST",
    url: "/prescriptions/:id/dispense",
    access: "dispensing.create",
    summary: "Menyerahkan obat resep sekaligus mencatat pembayarannya",
    params: idParams,
    body: schemas.dispenseBody,
    status: 201,
    idempotent: true,
    handler: ({ ctx, params, body, idempotency }) => service.dispense(ctx, params.id, body, idempotency),
  });
  route({
    method: "GET",
    url: "/dispensing-events",
    access: "dispensing.read",
    summary: "Riwayat penyerahan obat",
    query: schemas.listEventsQuery,
    handler: ({ ctx, query }) => service.listEvents(ctx, query),
  });
  route({
    method: "GET",
    url: "/dispensing-events/:id/apograph-data",
    access: "dispensing.read",
    summary: "Data salinan resep (apograph)",
    params: idParams,
    handler: ({ ctx, params }) => service.apographData(ctx, params.id),
  });
}
