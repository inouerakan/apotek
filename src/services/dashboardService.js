import { ok, simulateDelay } from "./config";
import { apiRequest } from "./apiClient";
import { getStore, saveStore, clone, applyExpiryEvaluation } from "./store";
import {
  getWibTodayISO,
  shiftISODate,
  formatDateShortWIB,
} from "../utils/platform";

/**
 * Dashboard summary service (v2 — sesuai PRD v2 & docs/DATA_CONTRACT.md).
 * REST: GET /dashboard/summary?range=7d
 * Tauri: get_dashboard_summary
 */

const WEEKDAY_SHORT_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

function getWeekdayShort(isoDate) {
  const [y, m, d] = String(isoDate).split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return WEEKDAY_SHORT_ID[dt.getUTCDay()];
}

function normalizeRange(range) {
  const raw = String(range || "7d").toLowerCase();
  if (raw === "30d") return { key: "30d", days: 30 };
  return { key: "7d", days: 7 };
}

function isAlmostExhaustedPrescription(rx) {
  if (rx.status !== "ACTIVE") return false;
  return (rx.items || []).some(
    (item) =>
      item.remaining_limit === 0 ||
      (item.initial_limit > 0 && item.remaining_limit / item.initial_limit <= 0.25)
  );
}

export async function getDashboardSummary({ range = "7d" } = {}) {
  const { key: rangeKey, days } = normalizeRange(range);

  return apiRequest({
    method: "GET",
    path: "/dashboard/summary",
    query: { range: rangeKey },
    tauriCommand: "get_dashboard_summary",
    tauriArgs: { range: rangeKey },
    mockHandler: async () => {
      await simulateDelay();
      const store = getStore();
      const todayISO = getWibTodayISO();
      if (applyExpiryEvaluation(store, todayISO)) {
        saveStore(store);
      }

      const startISO = shiftISODate(todayISO, -(days - 1));

      // Prescription status distribution
      const statusBreakdown = {
        ACTIVE: 0,
        EXHAUSTED: 0,
        EXPIRED: 0,
        ARCHIVED: 0,
      };
      let almostExhaustedCount = 0;

      for (const rx of store.prescriptions) {
        if (statusBreakdown[rx.status] !== undefined) {
          statusBreakdown[rx.status] += 1;
        }
        if (isAlmostExhaustedPrescription(rx)) {
          almostExhaustedCount += 1;
        }
      }

      // Today metrics
      const todayCompletedLogs = store.dispensing_logs.filter(
        (log) =>
          log.status === "COMPLETED" &&
          String(log.dispensed_at || "").slice(0, 10) === todayISO
      );
      const todayUnitsDispensed = todayCompletedLogs.reduce(
        (sum, log) =>
          sum +
          (log.items || []).reduce((s, it) => s + (Number(it.qty_taken) || 0), 0),
        0
      );

      // Range metrics & daily trend series
      const trendSeries = [];
      let periodCompletedCount = 0;
      let periodVoidedCount = 0;
      let periodUnitsDispensed = 0;

      for (let i = days - 1; i >= 0; i--) {
        const dateISO = shiftISODate(todayISO, -i);
        const dayLogs = store.dispensing_logs.filter(
          (log) => String(log.dispensed_at || "").slice(0, 10) === dateISO
        );
        const completed = dayLogs.filter((l) => l.status === "COMPLETED");
        const voided = dayLogs.filter((l) => l.status === "VOIDED");
        const units = completed.reduce(
          (sum, log) =>
            sum +
            (log.items || []).reduce((s, it) => s + (Number(it.qty_taken) || 0), 0),
          0
        );

        periodCompletedCount += completed.length;
        periodVoidedCount += voided.length;
        periodUnitsDispensed += units;

        trendSeries.push({
          date: dateISO,
          label: formatDateShortWIB(dateISO),
          weekday: getWeekdayShort(dateISO),
          transactions: completed.length,
          voided: voided.length,
          units,
        });
      }

      const totalVoidedCount = store.dispensing_logs.filter(
        (log) => log.status === "VOIDED"
      ).length;

      const recentLogs = clone(
        [...store.dispensing_logs]
          .sort((a, b) => new Date(b.dispensed_at) - new Date(a.dispensed_at))
          .slice(0, 6)
      );

      const attentionPrescriptions = clone(
        store.prescriptions
          .filter((rx) => isAlmostExhaustedPrescription(rx))
          .map((rx) => {
            const totalInitial = (rx.items || []).reduce(
              (sum, it) => sum + (Number(it.initial_limit) || 0),
              0
            );
            const totalRemaining = (rx.items || []).reduce(
              (sum, it) => sum + (Number(it.remaining_limit) || 0),
              0
            );
            const ratio = totalInitial > 0 ? totalRemaining / totalInitial : 0;
            return { ...rx, _ratio: ratio };
          })
          .sort((a, b) => a._ratio - b._ratio)
          .slice(0, 5)
          .map(({ _ratio, ...rest }) => rest)
      );

      return ok({
        range: rangeKey,
        todayDate: todayISO,
        startDate: startISO,
        endDate: todayISO,
        kpis: {
          totalPrescriptions: store.prescriptions.length,
          activePrescriptions: statusBreakdown.ACTIVE,
          exhaustedCount: statusBreakdown.EXHAUSTED,
          expiredCount: statusBreakdown.EXPIRED,
          archivedCount: statusBreakdown.ARCHIVED,
          almostExhaustedCount,
          lowOrExhaustedCount: almostExhaustedCount + statusBreakdown.EXHAUSTED,
          todayDispensingCount: todayCompletedLogs.length,
          todayUnitsDispensed,
          periodDispensingCount: periodCompletedCount,
          periodUnitsDispensed,
          voidedCount: periodVoidedCount,
          totalVoidedCount,
        },
        statusBreakdown,
        trendSeries,
        recentLogs,
        attentionPrescriptions,
      });
    },
  });
}
