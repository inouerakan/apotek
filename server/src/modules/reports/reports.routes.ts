import type { FastifyInstance } from "fastify";
import { defineRoutes } from "../../common/route.js";
import * as schemas from "./reports.schemas.js";
import * as service from "./reports.service.js";

export function reportRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Laporan");
  route({
    method: "GET",
    url: "/reports/sales",
    access: { anyOf: ["reports.operational.read", "sales.read"] },
    summary: "Penjualan per hari, obat, atau kasir; tanpa izin laporan operasional hanya transaksi sendiri",
    query: schemas.salesReportQuery,
    handler: ({ ctx, query }) => service.salesReport(ctx, query),
  });
  route({
    method: "GET",
    url: "/reports/profit",
    access: "reports.finance.read",
    summary: "Laba kotor obat per hari dan per obat; biaya konsultasi dipisah",
    query: schemas.profitReportQuery,
    handler: ({ ctx, query }) => service.profitReport(ctx, query),
  });
  route({
    method: "GET",
    url: "/reports/inventory",
    access: "reports.operational.read",
    summary: "Saldo awal, mutasi, dan saldo akhir per obat",
    query: schemas.inventoryReportQuery,
    handler: ({ ctx, query }) => service.inventoryReport(ctx, query),
  });
  route({
    method: "GET",
    url: "/reports/prescriptions",
    access: { anyOf: ["prescriptions.read.all", "prescriptions.read.own"] },
    summary: "Jumlah resep per dokter dan status; dokter hanya melihat miliknya",
    query: schemas.prescriptionReportQuery,
    handler: ({ ctx, query }) => service.prescriptionReport(ctx, query),
  });
}
