import { ok, simulateDelay } from "./config";
import { apiRequest } from "./apiClient";
import {
  getStore,
  saveStore,
  clone,
  applyExpiryEvaluation,
  findMedicineForItem,
} from "./store";
import {
  getWibTodayISO,
  shiftISODate,
  formatDateShortWIB,
} from "../utils/platform";

/**
 * Dashboard summary & medicine trend service (v2.1 — sesuai PRD & docs/DATA_CONTRACT.md).
 * REST:
 * - GET /dashboard/summary?range=7d
 * - GET /dashboard/medicine-trend?range=7d&medicineId=
 *
 * Tauri commands:
 * - get_dashboard_summary, get_medicine_trend
 */

const WEEKDAY_SHORT_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const LOW_STOCK_THRESHOLD = 10;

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

      const medicines = store.medicines || [];
      const lowStockMedicinesCount = medicines.filter(
        (m) => (Number(m.stock_qty) || 0) <= LOW_STOCK_THRESHOLD
      ).length;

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
          totalPatients: (store.patients || []).length,
          totalMedicines: medicines.length,
          lowStockMedicinesCount,
        },
        statusBreakdown,
        trendSeries,
        recentLogs,
        attentionPrescriptions,
      });
    },
  });
}

/**
 * Daily dispensing line-chart trend aggregated per medicine (`COMPLETED` logs only).
 */
export async function getMedicineTrend({
  range = "7d",
  medicineId = "",
  limit = 5,
} = {}) {
  const { key: rangeKey, days } = normalizeRange(range);
  const targetMedicineId = String(medicineId || "").trim();
  const topLimit = Math.max(1, Math.min(12, Number(limit) || 5));

  return apiRequest({
    method: "GET",
    path: "/dashboard/medicine-trend",
    query: {
      range: rangeKey,
      medicineId: targetMedicineId,
    },
    tauriCommand: "get_medicine_trend",
    tauriArgs: { range: rangeKey, medicineId: targetMedicineId, limit: topLimit },
    mockHandler: async () => {
      await simulateDelay();
      const store = getStore();
      const todayISO = getWibTodayISO();
      const startISO = shiftISODate(todayISO, -(days - 1));

      const dates = [];
      const dateIndex = new Map();
      for (let i = days - 1; i >= 0; i--) {
        const dateISO = shiftISODate(todayISO, -i);
        dateIndex.set(dateISO, dates.length);
        dates.push({
          date: dateISO,
          label: formatDateShortWIB(dateISO),
          weekday: getWeekdayShort(dateISO),
        });
      }

      // Accumulate qty_taken per medicine key across COMPLETED logs inside range
      const seriesMap = new Map();

      for (const log of store.dispensing_logs || []) {
        if (log.status !== "COMPLETED") continue;
        const logDate = String(log.dispensed_at || "").slice(0, 10);
        const dayIdx = dateIndex.get(logDate);
        if (dayIdx === undefined) continue;

        for (const item of log.items || []) {
          const linkedMed = findMedicineForItem(store.medicines, {
            medicine_id: item.medicine_id,
            medicine_name: item.medicine_name,
          });
          const key =
            linkedMed?.id ||
            item.medicine_id ||
            String(item.medicine_name || "").trim().toLowerCase();
          if (!key) continue;

          if (!seriesMap.has(key)) {
            seriesMap.set(key, {
              medicine_id: linkedMed?.id || item.medicine_id || null,
              medicine_name: linkedMed?.name || item.medicine_name,
              unit: linkedMed?.unit || item.unit || "Tab",
              total_units: 0,
              data: new Array(dates.length).fill(0),
            });
          }

          const bucket = seriesMap.get(key);
          const qty = Number(item.qty_taken) || 0;
          bucket.data[dayIdx] += qty;
          bucket.total_units += qty;
        }
      }

      // Also include master medicines in dropdown selector even when period total is 0
      const availableMap = new Map();
      for (const med of store.medicines || []) {
        const bucket = seriesMap.get(med.id);
        availableMap.set(med.id, {
          id: med.id,
          name: med.name,
          unit: med.unit,
          total_units: bucket ? bucket.total_units : 0,
        });
      }
      for (const [key, bucket] of seriesMap.entries()) {
        if (!availableMap.has(key)) {
          availableMap.set(key, {
            id: bucket.medicine_id || key,
            name: bucket.medicine_name,
            unit: bucket.unit,
            total_units: bucket.total_units,
          });
        }
      }

      const availableMedicines = [...availableMap.values()].sort((a, b) => {
        if (b.total_units !== a.total_units) return b.total_units - a.total_units;
        return String(a.name).localeCompare(String(b.name), "id");
      });

      let series = [];
      if (targetMedicineId) {
        const existing = seriesMap.get(targetMedicineId);
        if (existing) {
          series = [existing];
        } else {
          const med = (store.medicines || []).find((m) => m.id === targetMedicineId);
          if (med) {
            series = [
              {
                medicine_id: med.id,
                medicine_name: med.name,
                unit: med.unit,
                total_units: 0,
                data: new Array(dates.length).fill(0),
              },
            ];
          }
        }
      } else {
        series = [...seriesMap.values()]
          .sort((a, b) => b.total_units - a.total_units)
          .slice(0, topLimit);
      }

      return ok({
        range: rangeKey,
        startDate: startISO,
        endDate: todayISO,
        dates,
        availableMedicines,
        series,
      });
    },
  });
}
