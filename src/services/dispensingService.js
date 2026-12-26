import { ERROR_CODES, ok, fail, simulateDelay } from "./config";
import { apiRequest } from "./apiClient";
import {
  getStore,
  saveStore,
  generateId,
  clone,
  applyExpiryEvaluation,
  isExpiredDate,
  findMedicineForItem,
} from "./store";
import { getWibTodayISO, nowWibISO } from "../utils/platform";

/**
 * Dispensing & audit history service (v2 — sesuai docs/DATA_CONTRACT.md).
 * REST:
 * - POST /prescriptions/:id/dispense
 * - GET  /dispensing-logs?prescriptionId=&search=&medicine=&dateFrom=&dateTo=&status=
 * - POST /dispensing-logs/:id/void
 *
 * Tauri commands:
 * - dispense_prescription, get_dispensing_logs, void_dispensing_log
 */

const MIN_VOID_REASON_LENGTH = 5;

function parseQtyTaken(value) {
  if (
    typeof value === "boolean" ||
    value === null ||
    value === undefined ||
    value === ""
  ) {
    return null;
  }
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

export async function dispensePrescription(prescriptionId, payload = {}) {
  const rxId = String(prescriptionId || "").trim();
  if (!rxId) {
    return fail(ERROR_CODES.VALIDATION_ERROR, "ID resep tidak valid.");
  }

  return apiRequest({
    method: "POST",
    path: `/prescriptions/${encodeURIComponent(rxId)}/dispense`,
    body: payload,
    tauriCommand: "dispense_prescription",
    tauriArgs: { prescriptionId: rxId, payload },
    mockHandler: async () => {
      await simulateDelay();
      const draft = clone(getStore());
      const todayISO = getWibTodayISO();
      const expiryChanged = applyExpiryEvaluation(draft, todayISO);

      const rx = draft.prescriptions.find((p) => p.id === rxId);
      if (!rx) {
        if (expiryChanged) saveStore(draft);
        return fail(ERROR_CODES.NOT_FOUND, "Resep tidak ditemukan.");
      }

      if (rx.status !== "ACTIVE") {
        if (expiryChanged) saveStore(draft);
        if (rx.status === "EXHAUSTED") {
          return fail(
            ERROR_CODES.PRESCRIPTION_LOCKED,
            "Resep sudah habis (seluruh sisa limit 0) dan pengambilan obat dikunci."
          );
        }
        if (rx.status === "EXPIRED") {
          return fail(
            ERROR_CODES.PRESCRIPTION_LOCKED,
            "Resep sudah kedaluwarsa dan pengambilan obat dikunci."
          );
        }
        return fail(
          ERROR_CODES.PRESCRIPTION_LOCKED,
          "Resep sudah diarsipkan/nonaktif dan pengambilan obat dikunci."
        );
      }

      // Optimistic locking check for concurrent Desktop + Mobile updates
      if (
        payload?.expected_version !== undefined &&
        payload?.expected_version !== null &&
        Number(payload.expected_version) !== rx.version
      ) {
        return fail(
          ERROR_CODES.VERSION_CONFLICT,
          "Data resep baru saja diperbarui dari perangkat lain. Memuat ulang data terbaru..."
        );
      }

      const requestedItems = Array.isArray(payload?.items) ? payload.items : [];
      if (requestedItems.length === 0) {
        return fail(
          ERROR_CODES.VALIDATION_ERROR,
          "Pilih minimal 1 item obat dengan jumlah pengambilan lebih dari 0."
        );
      }

      // Strict atomic validation phase — NO mutation before every single item passes
      const seenItemIds = new Set();
      const prepared = [];

      for (const reqItem of requestedItems) {
        const itemId = String(reqItem?.prescription_item_id || "").trim();
        if (!itemId) {
          return fail(
            ERROR_CODES.VALIDATION_ERROR,
            "ID item obat pada permintaan pengambilan tidak valid."
          );
        }
        if (seenItemIds.has(itemId)) {
          return fail(
            ERROR_CODES.VALIDATION_ERROR,
            "Item obat tidak boleh duplikat dalam satu transaksi pengambilan."
          );
        }
        seenItemIds.add(itemId);

        const rxItem = (rx.items || []).find((it) => it.id === itemId);
        if (!rxItem) {
          return fail(
            ERROR_CODES.VALIDATION_ERROR,
            "Item obat tidak ditemukan pada resep ini."
          );
        }

        const qtyTaken = parseQtyTaken(reqItem?.qty_taken);
        if (qtyTaken === null) {
          return fail(
            ERROR_CODES.VALIDATION_ERROR,
            `Jumlah diambil untuk ${rxItem.medicine_name} harus berupa bilangan bulat lebih dari 0.`
          );
        }

        if (rxItem.remaining_limit <= 0) {
          return fail(
            ERROR_CODES.PRESCRIPTION_LOCKED,
            `Sisa limit ${rxItem.medicine_name} sudah habis (0 ${rxItem.unit}) dan tidak dapat diambil lagi.`
          );
        }

        if (qtyTaken > rxItem.remaining_limit) {
          return fail(
            ERROR_CODES.LIMIT_EXCEEDED,
            `Jumlah diambil (${qtyTaken}) melebihi sisa limit ${rxItem.medicine_name} (${rxItem.remaining_limit} ${rxItem.unit}).`
          );
        }

        const linkedMed = findMedicineForItem(draft.medicines, {
          medicine_id: rxItem.medicine_id,
          medicine_name: rxItem.medicine_name,
        });

        if (linkedMed && (Number(linkedMed.stock_qty) || 0) < qtyTaken) {
          return fail(
            ERROR_CODES.INSUFFICIENT_STOCK,
            `Stok ${linkedMed.name} tidak mencukupi (tersedia ${linkedMed.stock_qty} ${linkedMed.unit}, diminta ${qtyTaken} ${rxItem.unit}).`
          );
        }

        prepared.push({ rxItem, qtyTaken, linkedMed });
      }

      // Atomic commit phase: deduct prescription limit & master medicine stock together
      const timestamp = nowWibISO();
      const logId = generateId("log");
      const updatedMedicinesMap = new Map();

      const logItems = prepared.map(({ rxItem, qtyTaken, linkedMed }) => {
        rxItem.remaining_limit -= qtyTaken;

        if (linkedMed) {
          linkedMed.stock_qty = Math.max(
            0,
            (Number(linkedMed.stock_qty) || 0) - qtyTaken
          );
          linkedMed.updated_at = timestamp;
          updatedMedicinesMap.set(linkedMed.id, linkedMed);
        }

        return {
          id: generateId("logi"),
          dispensing_log_id: logId,
          prescription_item_id: rxItem.id,
          medicine_id: linkedMed ? linkedMed.id : rxItem.medicine_id || null,
          medicine_name: rxItem.medicine_name,
          unit: rxItem.unit,
          qty_taken: qtyTaken,
          remaining_after: rxItem.remaining_limit,
        };
      });

      const allExhausted = (rx.items || []).every(
        (it) => it.remaining_limit === 0
      );
      rx.status = allExhausted ? "EXHAUSTED" : "ACTIVE";
      rx.version += 1;
      rx.updated_at = timestamp;

      const log = {
        id: logId,
        prescription_id: rx.id,
        prescription_no: rx.prescription_no,
        patient_id: rx.patient_id || null,
        patient_nik: rx.patient_nik || null,
        patient_name: rx.patient_name,
        patient_identifier: rx.patient_identifier,
        dispensed_at: timestamp,
        operator_name: String(payload?.operator_name || "").trim() || "Petugas Apotek",
        notes: String(payload?.notes || "").trim() || null,
        status: "COMPLETED",
        void_reason: null,
        voided_at: null,
        voided_by: null,
        items: logItems,
      };

      draft.dispensing_logs.push(log);
      saveStore(draft);

      return ok({
        log: clone(log),
        prescription: clone(rx),
        updated_medicines: clone([...updatedMedicinesMap.values()]),
      });
    },
  });
}

export async function getDispensingLogs({
  prescriptionId = "",
  search = "",
  medicine = "",
  dateFrom = "",
  dateTo = "",
  status = "ALL",
} = {}) {
  const normalizedStatus = String(status || "ALL").toUpperCase();
  const normalizedSearch = String(search || "").trim();
  const normalizedMedicine = String(medicine || "").trim();
  const targetRxId = String(prescriptionId || "").trim();

  return apiRequest({
    method: "GET",
    path: "/dispensing-logs",
    query: {
      prescriptionId: targetRxId,
      search: normalizedSearch,
      medicine: normalizedMedicine,
      dateFrom,
      dateTo,
      status: normalizedStatus !== "ALL" ? normalizedStatus : "",
    },
    tauriCommand: "get_dispensing_logs",
    tauriArgs: {
      prescriptionId: targetRxId,
      search: normalizedSearch,
      medicine: normalizedMedicine,
      dateFrom,
      dateTo,
      status: normalizedStatus,
    },
    mockHandler: async () => {
      await simulateDelay();
      const store = getStore();
      const q = normalizedSearch.toLowerCase();
      const medQ = normalizedMedicine.toLowerCase();

      const list = store.dispensing_logs
        .filter((log) => {
          if (targetRxId && log.prescription_id !== targetRxId) return false;
          if (normalizedStatus !== "ALL" && log.status !== normalizedStatus) {
            return false;
          }

          const logDate = String(log.dispensed_at || "").slice(0, 10);
          if (dateFrom && logDate < dateFrom) return false;
          if (dateTo && logDate > dateTo) return false;

          if (medQ) {
            const hasMedicine = (log.items || []).some((it) =>
              String(it.medicine_name || "").toLowerCase().includes(medQ)
            );
            if (!hasMedicine) return false;
          }

          if (q) {
            const itemsText = (log.items || [])
              .map((it) => it.medicine_name)
              .join(" ");
            const hay = [
              log.patient_name,
              log.patient_nik || "",
              log.patient_identifier || "",
              log.prescription_no || "",
              log.operator_name || "",
              log.notes || "",
              log.void_reason || "",
              itemsText,
            ]
              .join(" ")
              .toLowerCase();
            if (!hay.includes(q)) return false;
          }

          return true;
        })
        .sort((a, b) => new Date(b.dispensed_at) - new Date(a.dispensed_at));

      return ok(clone(list));
    },
  });
}

export async function voidDispensingLog(
  logId,
  { reason = "", operator_name = "" } = {}
) {
  const targetLogId = String(logId || "").trim();
  if (!targetLogId) {
    return fail(ERROR_CODES.VALIDATION_ERROR, "ID transaksi histori tidak valid.");
  }

  const body = {
    reason: String(reason || "").trim(),
    operator_name: String(operator_name || "").trim() || "Petugas Apotek",
  };

  return apiRequest({
    method: "POST",
    path: `/dispensing-logs/${encodeURIComponent(targetLogId)}/void`,
    body,
    tauriCommand: "void_dispensing_log",
    tauriArgs: { logId: targetLogId, payload: body },
    mockHandler: async () => {
      await simulateDelay();

      if (body.reason.length < MIN_VOID_REASON_LENGTH) {
        return fail(
          ERROR_CODES.VALIDATION_ERROR,
          `Alasan koreksi/void wajib diisi minimal ${MIN_VOID_REASON_LENGTH} karakter.`
        );
      }

      const draft = clone(getStore());
      const todayISO = getWibTodayISO();
      applyExpiryEvaluation(draft, todayISO);

      const log = draft.dispensing_logs.find((l) => l.id === targetLogId);
      if (!log) {
        return fail(
          ERROR_CODES.NOT_FOUND,
          "Riwayat pengambilan tidak ditemukan."
        );
      }

      if (log.status === "VOIDED") {
        return fail(
          ERROR_CODES.ALREADY_VOIDED,
          "Transaksi ini sudah pernah di-void sebelumnya."
        );
      }

      const rx = draft.prescriptions.find((p) => p.id === log.prescription_id);
      if (!rx) {
        return fail(
          ERROR_CODES.NOT_FOUND,
          "Resep terkait transaksi ini tidak ditemukan."
        );
      }

      const voidedAt = nowWibISO();
      log.status = "VOIDED";
      log.void_reason = body.reason;
      log.voided_at = voidedAt;
      log.voided_by = body.operator_name;

      // Restore remaining_limit on prescription items AND stock_qty on master medicines atomically
      const restoredMedicinesMap = new Map();
      for (const logItem of log.items || []) {
        const qtyToRestore = Number(logItem.qty_taken) || 0;
        const rxItem = (rx.items || []).find(
          (it) => it.id === logItem.prescription_item_id
        );
        if (rxItem) {
          rxItem.remaining_limit = Math.min(
            rxItem.initial_limit,
            rxItem.remaining_limit + qtyToRestore
          );
        }

        const linkedMed = findMedicineForItem(draft.medicines, {
          medicine_id: logItem.medicine_id || rxItem?.medicine_id,
          medicine_name: logItem.medicine_name,
        });
        if (linkedMed) {
          linkedMed.stock_qty = Math.max(
            0,
            (Number(linkedMed.stock_qty) || 0) + qtyToRestore
          );
          linkedMed.updated_at = voidedAt;
          restoredMedicinesMap.set(linkedMed.id, linkedMed);
        }
      }

      rx.version += 1;
      rx.updated_at = voidedAt;

      // Re-activate prescription only if it was EXHAUSTED and is still within expiry window
      if (
        rx.status === "EXHAUSTED" &&
        !isExpiredDate(rx.expires_at, todayISO) &&
        (rx.items || []).some((it) => it.remaining_limit > 0)
      ) {
        rx.status = "ACTIVE";
      }

      saveStore(draft);

      return ok({
        log: clone(log),
        prescription: clone(rx),
        updated_medicines: clone([...restoredMedicinesMap.values()]),
      });
    },
  });
}
