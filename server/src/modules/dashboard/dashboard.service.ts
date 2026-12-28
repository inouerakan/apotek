import { sql } from "drizzle-orm";
import { can, type Context } from "../../common/context.js";
import { addDays } from "../../common/dates.js";
import { formatQty, qtyFromDb, qtyToNumber, sum } from "../../common/decimal.js";
import { notFound } from "../../common/errors.js";
import { patients } from "../../db/schema/index.js";
import { medicineLabel } from "../medicines/medicines.lookup.js";
import { findMedicines, stockCounts } from "../medicines/medicines.repository.js";
import * as prescriptions from "../prescriptions/prescriptions.repository.js";
import { eachDay, type DateRange } from "../reports/report-range.js";
import * as reports from "../reports/reports.repository.js";
import { countByStatus, money, profitDto, qty, salesScope, scopedSales, totalsDto } from "../reports/reports.service.js";
import { recentSales } from "../sales/sales.service.js";

export type Range = "7d" | "30d";

/** Batch dianggap segera kedaluwarsa dalam 90 hari, sama dengan bawaan saringan stok. */
const EXPIRING_DAYS = 90;
const ATTENTION_DAYS = 7;
const MAX_SERIES = 12;

const periodOf = (ctx: Context, range: Range): DateRange => ({
  dateFrom: addDays(ctx.today, range === "30d" ? -29 : -6),
  dateTo: ctx.today,
});

async function prescriptionSection(ctx: Context) {
  const [counts, attention] = await Promise.all([
    reports.prescriptionsByStatus(ctx.db, prescriptions.statusSql(ctx.today), [prescriptions.visibleTo(ctx)]),
    prescriptions.listAttention(ctx, addDays(ctx.today, -ATTENTION_DAYS), addDays(ctx.today, ATTENTION_DAYS), 5),
  ]);
  return {
    prescriptions: { ...countByStatus(counts), needs_attention: attention[0]?.total ?? 0 },
    attention_prescriptions: attention.map(({ total: _, ...row }) => row),
  };
}

async function salesSection(ctx: Context, period: DateRange) {
  const forPeriod = scopedSales(ctx, period);
  const forToday = scopedSales(ctx, { dateFrom: ctx.today, dateTo: ctx.today });
  const [today, total, activity, payments, recent] = await Promise.all([
    reports.salesTotals(ctx.db, forToday),
    reports.salesTotals(ctx.db, forPeriod),
    reports.activityByDay(ctx.db, forPeriod),
    reports.paymentTotals(ctx.db, forToday),
    recentSales(ctx, salesScope(ctx) === "OWN" ? { cashierId: ctx.actor.userId } : {}, 6),
  ]);
  const activityToday = activity.find((row) => row.date === ctx.today);
  return {
    sales: {
      scope: salesScope(ctx),
      today: {
        ...totalsDto(today),
        units: qty(activityToday?.units ?? "0"),
        dispensing_count: activityToday?.dispensing_count ?? 0,
        payments: payments.map(({ method, amount }) => ({ method, amount: money(amount) })),
      },
      period: {
        ...totalsDto(total),
        units: qtyToNumber(sum(activity.map((row) => qtyFromDb(row.units)))),
        dispensing_count: activity.reduce((count, row) => count + row.dispensing_count, 0),
      },
    },
    recent_sales: recent,
  };
}

async function trendSection(ctx: Context, period: DateRange, show: { sales: boolean; prescriptions: boolean }) {
  const conditions = scopedSales(ctx, period);
  const [daily, activity, created] = await Promise.all([
    show.sales ? reports.salesByDay(ctx.db, conditions) : [],
    show.sales ? reports.activityByDay(ctx.db, conditions) : [],
    show.prescriptions ? prescriptions.countByDay(ctx, period.dateFrom, period.dateTo) : [],
  ]);
  const salesOn = new Map(daily.map((row) => [row.date, row]));
  const activityOn = new Map(activity.map((row) => [row.date, row]));
  const createdOn = new Map(created.map((row) => [row.date, row.total]));
  return eachDay(period).map((date) => ({
    date,
    ...(show.sales && {
      transactions: salesOn.get(date)?.transaction_count ?? 0,
      grand_total: money(salesOn.get(date)?.grand_total ?? "0"),
      voided: salesOn.get(date)?.voided_count ?? 0,
      units: qty(activityOn.get(date)?.units ?? "0"),
      dispensing_count: activityOn.get(date)?.dispensing_count ?? 0,
    }),
    ...(show.prescriptions && { prescriptions: createdOn.get(date) ?? 0 }),
  }));
}

async function financeSection(ctx: Context, period: DateRange) {
  const [today, total] = await Promise.all([
    reports.profitTotals(ctx.db, scopedSales(ctx, { dateFrom: ctx.today, dateTo: ctx.today })),
    reports.profitTotals(ctx.db, scopedSales(ctx, period)),
  ]);
  return { finance: { today: profitDto(today), period: profitDto(total) } };
}

async function medicineSection(ctx: Context) {
  const counts = await stockCounts(ctx.db, ctx.today, addDays(ctx.today, EXPIRING_DAYS));
  const { expiring, expired, ...availability } = counts;
  return { medicines: { ...availability, ...(can(ctx, "inventory.expired.read") && { expiring, expired }) } };
}

async function patientSection(ctx: Context) {
  return { patients: { total: await ctx.db.$count(patients, sql`not ${patients.isArchived}`) } };
}

/** Bagian yang tidak boleh dilihat pengguna tidak dikirim sama sekali, bukan dikosongkan. */
export async function summary(ctx: Context, range: Range) {
  const period = periodOf(ctx, range);
  const show = {
    sales: can(ctx, "sales.read"),
    prescriptions:
      can(ctx, "prescriptions.read.all") || (can(ctx, "prescriptions.read.own") && ctx.actor.doctorId !== null),
  };
  const [trend, ...sections] = await Promise.all([
    trendSection(ctx, period, show),
    show.prescriptions && prescriptionSection(ctx),
    show.sales && salesSection(ctx, period),
    can(ctx, "dashboard.finance.read") && financeSection(ctx, period),
    can(ctx, "medicines.read") && medicineSection(ctx),
    can(ctx, "patients.read") && patientSection(ctx),
  ]);
  return {
    range,
    date_from: period.dateFrom,
    date_to: period.dateTo,
    trend,
    ...sections.reduce((merged, section) => Object.assign(merged, section || {}), {}),
  };
}

/** Unit terjual per obat per hari: satu obat pilihan, atau 12 obat terbanyak. */
export async function medicineTrend(ctx: Context, range: Range, medicineId?: string) {
  const period = periodOf(ctx, range);
  const dates = eachDay(period);
  const rows = await reports.unitsByMedicineAndDay(ctx.db, scopedSales(ctx, period));
  const series = [...Map.groupBy(rows, (row) => row.medicine_id).values()].map((group) => {
    const byDate = new Map(group.map((row) => [row.date, row.qty]));
    return {
      medicine_id: group[0]!.medicine_id,
      medicine_name: medicineLabel(group[0]!.name, group[0]!.strength),
      unit: group[0]!.unit,
      total_units: qty(formatQty(sum(group.map((row) => qtyFromDb(row.qty))))),
      data: dates.map((date) => qty(byDate.get(date) ?? "0")),
    };
  });
  series.sort((a, b) => b.total_units - a.total_units);
  if (medicineId && !series.some((entry) => entry.medicine_id === medicineId)) {
    const [medicine] = await findMedicines(ctx.db, ctx.today, [medicineId]);
    if (!medicine) throw notFound("Obat");
    series.push({
      medicine_id: medicine.id,
      medicine_name: medicineLabel(medicine.name, medicine.strength),
      unit: medicine.unit,
      total_units: 0,
      data: dates.map(() => 0),
    });
  }
  return {
    range,
    date_from: period.dateFrom,
    date_to: period.dateTo,
    dates,
    available_medicines: series.map(({ data: _, ...entry }) => entry),
    series: medicineId ? series.filter((entry) => entry.medicine_id === medicineId) : series.slice(0, MAX_SERIES),
  };
}
