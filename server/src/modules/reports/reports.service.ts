import { sql } from "drizzle-orm";
import { can, type Context } from "../../common/context.js";
import { divideRoundHalfUp, moneyToNumber, qtyFromDb, qtyToNumber } from "../../common/decimal.js";
import { medicineLabel } from "../medicines/medicines.lookup.js";
import { statusSql, visibleTo } from "../prescriptions/prescriptions.repository.js";
import { saleConditions } from "../sales/sales.repository.js";
import type { SaleFilter } from "../sales/sales.schemas.js";
import { eachDay, resolveRange } from "./report-range.js";
import * as repository from "./reports.repository.js";
import type {
  InventoryReportQuery,
  PrescriptionReportQuery,
  ProfitReportQuery,
  SalesReportQuery,
} from "./reports.schemas.js";

export const money = (text: string) => moneyToNumber(BigInt(text));
export const qty = (text: string) => qtyToNumber(qtyFromDb(text));

/**
 * Tanpa hak laporan operasional, pengguna hanya melihat transaksinya sendiri.
 * Satu-satunya tempat cakupan ini ditentukan; dipakai ringkasan, laporan, dan ekspor.
 */
export const salesScope = (ctx: Context) => (can(ctx, "reports.operational.read") ? "ALL" : "OWN");

export const scopedSales = (ctx: Context, filter: SaleFilter) => [
  ...saleConditions(filter),
  salesScope(ctx) === "OWN" && sql`s.cashier_user_id = ${ctx.actor.userId}`,
].filter((condition) => condition !== false);

/** Persen satu desimal; null bila tidak ada omzet. */
export const marginPercent = (profit: bigint, revenue: bigint) =>
  revenue > 0n ? Number(divideRoundHalfUp(profit * 1000n, revenue)) / 10 : null;

export const totalsDto = (row: repository.SalesTotalsRow) => ({
  transaction_count: row.transaction_count,
  subtotal: money(row.subtotal),
  discount_total: money(row.discount_total),
  consultation_fee: money(row.consultation_fee),
  grand_total: money(row.grand_total),
  voided_count: row.voided_count,
  voided_total: money(row.voided_total),
});

const NO_SALES: repository.SalesTotalsRow = {
  transaction_count: 0,
  subtotal: "0",
  discount_total: "0",
  consultation_fee: "0",
  grand_total: "0",
  voided_count: 0,
  voided_total: "0",
};

export async function salesReport(ctx: Context, query: SalesReportQuery) {
  const range = resolveRange(ctx, query);
  const conditions = scopedSales(ctx, { ...range, cashierId: query.cashierId, medicineId: query.medicineId });
  const [summary, payments, rows] = await Promise.all([
    repository.salesTotals(ctx.db, conditions),
    repository.paymentTotals(ctx.db, conditions),
    salesRows(ctx, query, conditions, range),
  ]);
  return {
    date_from: range.dateFrom,
    date_to: range.dateTo,
    group_by: query.groupBy,
    sales_scope: salesScope(ctx),
    summary: { ...totalsDto(summary), payments: payments.map(({ method, amount }) => ({ method, amount: money(amount) })) },
    rows,
  };
}

async function salesRows(
  ctx: Context,
  query: SalesReportQuery,
  conditions: ReturnType<typeof scopedSales>,
  range: { dateFrom: string; dateTo: string },
) {
  if (query.groupBy === "medicine") {
    const rows = await repository.salesByMedicine(ctx.db, conditions, query.medicineId);
    // Diskon transaksi dan biaya konsultasi tidak dibagi ke obat; jumlah omzet baris = subtotal ringkasan.
    return rows.map((row) => ({
      medicine_id: row.medicine_id,
      medicine_name: medicineLabel(row.name, row.strength),
      unit: row.unit,
      transaction_count: row.transaction_count,
      qty: qty(row.qty),
      line_discount: money(row.line_discount),
      revenue: money(row.revenue),
    }));
  }
  if (query.groupBy === "cashier") {
    const rows = await repository.salesByCashier(ctx.db, conditions);
    return rows.map((row) => ({ cashier_id: row.cashier_id, cashier_name: row.cashier_name, ...totalsDto(row) }));
  }
  const byDate = new Map((await repository.salesByDay(ctx.db, conditions)).map((row) => [row.date, row]));
  return eachDay(range).map((date) => ({ date, ...totalsDto(byDate.get(date) ?? NO_SALES) }));
}

/** Laba obat = omzet obat setelah diskon − harga pokok saat terjual. Biaya konsultasi tidak termasuk (DECISIONS B5). */
export function profitDto(row: repository.ProfitRow) {
  const revenue = BigInt(row.drug_revenue);
  const profit = revenue - BigInt(row.cost);
  return {
    drug_revenue: moneyToNumber(revenue),
    cost: money(row.cost),
    gross_profit: moneyToNumber(profit),
    margin_percent: marginPercent(profit, revenue),
    transaction_discount: money(row.transaction_discount),
    consultation_fee: money(row.consultation_fee),
  };
}

const NO_PROFIT: repository.ProfitRow = { drug_revenue: "0", cost: "0", consultation_fee: "0", transaction_discount: "0" };

export async function profitReport(ctx: Context, query: ProfitReportQuery) {
  const range = resolveRange(ctx, query);
  const conditions = saleConditions({ ...range, medicineId: query.medicineId });
  const [summary, days, medicines] = await Promise.all([
    repository.profitTotals(ctx.db, conditions),
    repository.profitByDay(ctx.db, conditions),
    repository.salesByMedicine(ctx.db, conditions, query.medicineId),
  ]);
  const byDate = new Map(days.map((row) => [row.date, row]));
  return {
    date_from: range.dateFrom,
    date_to: range.dateTo,
    /** Untuk satu obat, ringkasan mencakup seluruh isi transaksi yang memuatnya; angka obatnya ada di `by_medicine`. */
    summary: profitDto(summary),
    by_day: eachDay(range).map((date) => ({ date, ...profitDto(byDate.get(date) ?? NO_PROFIT) })),
    /** Jumlah laba per obat − `transaction_discount` = laba kotor ringkasan. */
    by_medicine: medicines.map((row) => {
      const revenue = BigInt(row.revenue);
      const profit = revenue - BigInt(row.cost);
      return {
        medicine_id: row.medicine_id,
        medicine_name: medicineLabel(row.name, row.strength),
        unit: row.unit,
        qty: qty(row.qty),
        revenue: moneyToNumber(revenue),
        cost: money(row.cost),
        gross_profit: moneyToNumber(profit),
        margin_percent: marginPercent(profit, revenue),
      };
    }),
  };
}

export const movementSummaryDto = (row: repository.MovementSummaryRow) => ({
  medicine_id: row.medicine_id,
  medicine_name: medicineLabel(row.name, row.strength),
  unit: row.unit,
  opening_qty: qty(row.opening_qty),
  received_qty: qty(row.received_qty),
  sold_qty: Math.abs(qty(row.sold_qty)),
  dispensed_qty: Math.abs(qty(row.dispensed_qty)),
  adjusted_qty: qty(row.adjusted_qty),
  reversed_qty: qty(row.reversed_qty),
  closing_qty: qty(row.closing_qty),
});

export async function inventoryReport(ctx: Context, query: InventoryReportQuery) {
  const range = resolveRange(ctx, query);
  const rows = await repository.movementSummary(ctx.db, range, query.medicineId);
  const valuation = can(ctx, "pricing.read") ? await repository.stockValuation(ctx.db, ctx.today, query.medicineId) : null;
  return {
    date_from: range.dateFrom,
    date_to: range.dateTo,
    ...(valuation && {
      /** Nilai stok saat ini menurut harga pokok batch, bukan pada akhir periode. */
      valuation: {
        as_of: ctx.today,
        sellable_value: money(valuation.sellable_value),
        expired_value: money(valuation.expired_value),
        quarantined_value: money(valuation.quarantined_value),
      },
    }),
    rows: rows.map(movementSummaryDto),
  };
}

const NO_PRESCRIPTIONS = {
  draft: 0,
  active: 0,
  partially_dispensed: 0,
  completed: 0,
  expired: 0,
  cancelled: 0,
  archived: 0,
};
type StatusCounts = typeof NO_PRESCRIPTIONS;

export function countByStatus(rows: readonly { status: string; total: number }[]) {
  const counts = { ...NO_PRESCRIPTIONS };
  for (const row of rows) counts[row.status.toLowerCase() as keyof StatusCounts] += row.total;
  return { total: rows.reduce((total, row) => total + row.total, 0), ...counts };
}

export async function prescriptionReport(ctx: Context, query: PrescriptionReportQuery) {
  const range = resolveRange(ctx, query);
  const rows = await repository.prescriptionsByStatus(ctx.db, statusSql(ctx.today), [
    visibleTo(ctx),
    sql`p.prescription_date between ${range.dateFrom} and ${range.dateTo}`,
    query.doctorId ? sql`p.doctor_id = ${query.doctorId}` : undefined,
  ]);
  const doctors = Map.groupBy(rows, (row) => row.doctor_id);
  return {
    date_from: range.dateFrom,
    date_to: range.dateTo,
    summary: countByStatus(rows),
    rows: [...doctors.values()].map((group) => ({
      doctor_id: group[0]!.doctor_id,
      doctor_name: group[0]!.doctor_name,
      ...countByStatus(group),
    })),
  };
}
