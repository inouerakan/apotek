import { USE_MOCK, ok, fail, simulateDelay } from "./config";
import { getStore, clone } from "./store";
import { toISODate, formatDateShort } from "../utils/format";

/**
 * Dashboard aggregation service (target Tauri command: get_dashboard_summary).
 * Supports period presets: "TODAY" | "7D" | "30D" | "MONTH" | "ALL"
 */

function resolveRange(period, redemptions) {
  // Determine "today" — fall back to latest redemption date if system clock is far from seed data
  const systemToday = toISODate(new Date());
  const hasTodayData = redemptions.some((r) => String(r.redeemed_at).slice(0, 10) === systemToday);
  const latestDate =
    redemptions
      .map((r) => String(r.redeemed_at).slice(0, 10))
      .sort()
      .pop() || systemToday;

  const anchorStr = hasTodayData ? systemToday : latestDate;
  const anchor = new Date(`${anchorStr}T00:00:00`);

  if (period === "TODAY") {
    return { anchorStr, startStr: anchorStr, endStr: anchorStr, chartDays: 7 };
  }
  if (period === "7D") {
    const start = new Date(anchor);
    start.setDate(start.getDate() - 6);
    return { anchorStr, startStr: toISODate(start), endStr: anchorStr, chartDays: 7 };
  }
  if (period === "30D") {
    const start = new Date(anchor);
    start.setDate(start.getDate() - 29);
    return { anchorStr, startStr: toISODate(start), endStr: anchorStr, chartDays: 14 };
  }
  if (period === "MONTH") {
    const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    return { anchorStr, startStr: toISODate(start), endStr: anchorStr, chartDays: 14 };
  }
  // ALL
  const allDates = redemptions.map((r) => String(r.redeemed_at).slice(0, 10)).sort();
  return {
    anchorStr,
    startStr: allDates[0] || anchorStr,
    endStr: anchorStr,
    chartDays: 14,
  };
}

export async function getDashboardSummary({ period = "7D" } = {}) {
  if (!USE_MOCK) {
    return fail("Backend Rust belum terhubung");
  }
  await simulateDelay();

  const store = getStore();
  const { anchorStr, startStr, endStr, chartDays } = resolveRange(period, store.redemptions);

  const filteredRedemptions = store.redemptions.filter((r) => {
    const d = String(r.redeemed_at).slice(0, 10);
    return d >= startStr && d <= endStr;
  });

  const todayRedemptions = store.redemptions.filter(
    (r) => String(r.redeemed_at).slice(0, 10) === anchorStr
  );

  // Totals for selected period
  const periodRevenue = filteredRedemptions.reduce((s, r) => s + (Number(r.total_payment) || 0), 0);
  const periodConsultFee = filteredRedemptions.reduce(
    (s, r) => s + (Number(r.consultation_fee) || 0),
    0
  );
  const periodMedicineRevenue = Math.max(0, periodRevenue - periodConsultFee);

  // Split counts for KPI badges
  const todayConsultCount = todayRedemptions.filter(
    (r) => r.visit_label === "Awal" || r.is_consult_only
  ).length;
  const todayCopyCount = todayRedemptions.filter((r) =>
    /^C\d+/.test(r.visit_label)
  ).length;

  const periodConsultCount = filteredRedemptions.filter(
    (r) => r.visit_label === "Awal" || r.is_consult_only
  ).length;
  const periodCopyCount = filteredRedemptions.filter((r) =>
    /^C\d+/.test(r.visit_label)
  ).length;

  // Payment breakdown (CASH / TRF / QRIS)
  const paymentBreakdown = { CASH: 0, TRF: 0, QRIS: 0 };
  for (const r of filteredRedemptions) {
    for (const p of r.payments || []) {
      if (paymentBreakdown[p.method] !== undefined) {
        paymentBreakdown[p.method] += Number(p.amount) || 0;
      }
    }
  }
  const splitTxCount = filteredRedemptions.filter((r) => (r.payments?.length || 0) > 1).length;

  // Daily trend series ending at anchorStr
  const anchorDate = new Date(`${anchorStr}T00:00:00`);
  const trendSeries = [];
  for (let i = chartDays - 1; i >= 0; i--) {
    const d = new Date(anchorDate);
    d.setDate(d.getDate() - i);
    const iso = toISODate(d);
    const dayTx = store.redemptions.filter((r) => String(r.redeemed_at).slice(0, 10) === iso);
    const revenue = dayTx.reduce((s, r) => s + (Number(r.total_payment) || 0), 0);
    const consults = dayTx.reduce((s, r) => s + (Number(r.consultation_fee) || 0), 0);
    const tablets = dayTx.reduce(
      (s, r) => s + (r.items || []).reduce((t, item) => t + (Number(item.dispensed_qty) || 0), 0),
      0
    );

    trendSeries.push({
      date: iso,
      label: formatDateShort(iso),
      weekday: d.toLocaleDateString("id-ID", { weekday: "short" }),
      revenue,
      medicineRevenue: Math.max(0, revenue - consults),
      consultRevenue: consults,
      transactions: dayTx.length,
      tablets,
    });
  }

  // Last 7 days bar chart data (occupation/volume style from 01-layout-fullpage.png)
  const last7Days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(anchorDate);
    d.setDate(d.getDate() - i);
    const iso = toISODate(d);
    const dayTx = store.redemptions.filter((r) => String(r.redeemed_at).slice(0, 10) === iso);
    const tablets = dayTx.reduce(
      (s, r) => s + (r.items || []).reduce((t, item) => t + (Number(item.dispensed_qty) || 0), 0),
      0
    );
    const revenue = dayTx.reduce((s, r) => s + (Number(r.total_payment) || 0), 0);
    last7Days.push({
      date: iso,
      weekday: d.toLocaleDateString("id-ID", { weekday: "short" }),
      label: formatDateShort(iso),
      tablets,
      transactions: dayTx.length,
      revenue,
    });
  }

  // Active patients & remaining quotas
  const activePrescriptions = store.prescriptions.filter((rx) => rx.status === "ACTIVE");
  const activePatientIds = new Set(activePrescriptions.map((rx) => rx.patient_id));
  const totalRemainingQuota = activePrescriptions.reduce(
    (sum, rx) => sum + rx.items.reduce((s, i) => s + (Number(i.remaining_qty) || 0), 0),
    0
  );

  // Low stock medicines (stock <= min_stock)
  const lowStockMedicines = clone(
    store.medicines
      .filter((m) => m.stock <= m.min_stock)
      .sort((a, b) => a.stock - b.stock)
  );
  const outOfStockCount = lowStockMedicines.filter((m) => m.stock <= 0).length;

  // Group breakdown of remaining quota by generic group (for bottom-left card)
  const groupTotalsMap = {};
  for (const rx of activePrescriptions) {
    for (const item of rx.items) {
      if (item.remaining_qty <= 0) continue;
      const g = item.generic_group || "Lainnya";
      groupTotalsMap[g] = (groupTotalsMap[g] || 0) + item.remaining_qty;
    }
  }
  const quotaByGroup = Object.entries(groupTotalsMap)
    .map(([group, remaining]) => ({ group, remaining }))
    .sort((a, b) => b.remaining - a.remaining);

  // Recent redemptions (latest 6)
  const recentRedemptions = clone(
    [...store.redemptions]
      .sort((a, b) => new Date(b.redeemed_at) - new Date(a.redeemed_at))
      .slice(0, 6)
  );

  // Total revenue all-time & today
  const todayRevenue = todayRedemptions.reduce((s, r) => s + (Number(r.total_payment) || 0), 0);

  return ok({
    anchorDate: anchorStr,
    startDate: startStr,
    endDate: endStr,
    kpis: {
      periodRevenue,
      periodMedicineRevenue,
      periodConsultFee,
      periodTxCount: filteredRedemptions.length,
      periodConsultCount,
      periodCopyCount,
      todayRevenue,
      todayTxCount: todayRedemptions.length,
      todayConsultCount,
      todayCopyCount,
      totalPatients: store.patients.length,
      activePatientsWithQuota: activePatientIds.size,
      totalRemainingQuota,
      lowStockCount: lowStockMedicines.length,
      outOfStockCount,
      splitTxCount,
    },
    paymentBreakdown,
    trendSeries,
    last7Days,
    quotaByGroup,
    lowStockMedicines,
    recentRedemptions,
  });
}
