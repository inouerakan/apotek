import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { defineRoutes } from "../../common/route.js";
import { uuid } from "../../common/validation.js";
import * as service from "./dashboard.service.js";

const range = z.enum(["7d", "30d"]).default("7d");

export function dashboardRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Ringkasan");
  route({
    method: "GET",
    url: "/dashboard/summary",
    access: "dashboard.read",
    summary: "Ringkasan; isi mengikuti izin pengguna",
    query: z.strictObject({ range }),
    handler: ({ ctx, query }) => service.summary(ctx, query.range),
  });
  route({
    method: "GET",
    url: "/dashboard/medicine-trend",
    access: { anyOf: ["reports.operational.read", "sales.read"] },
    summary: "Unit terjual per obat per hari",
    query: z.strictObject({ range, medicineId: uuid.optional() }),
    handler: ({ ctx, query }) => service.medicineTrend(ctx, query.range, query.medicineId),
  });
}
