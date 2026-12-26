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
  normalizeNik,
} from "./store";
import { getWibTodayISO, nowWibISO } from "../utils/platform";

/**
 * Prescription service (v2 — sesuai docs/DATA_CONTRACT.md).
 * REST:
 * - GET    /prescriptions?search=&status=
 * - GET    /prescriptions/:id
 * - POST   /prescriptions
 * - PATCH  /prescriptions/:id
 * - POST   /prescriptions/:id/archive
 *
 * Tauri commands:
 * - get_prescriptions, get_prescription_by_id, create_prescription,
 *   update_prescription, archive_prescription
 */

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function generatePrescriptionNo(prescriptions, todayISO) {
  const ym = `${todayISO.slice(2, 4)}${todayISO.slice(5, 7)}`;
  const prefix = `RX-${ym}-`;
  let maxSeq = 0;

  for (const rx of prescriptions) {
    const no = String(rx.prescription_no || "");
    if (no.startsWith(prefix)) {
      const seq = parseInt(no.slice(prefix.length), 10);
      if (Number.isFinite(seq)) maxSeq = Math.max(maxSeq, seq);
    }
  }

  return `${prefix}${String(maxSeq + 1).padStart(3, "0")}`;
}

function parsePositiveInt(val) {
  if (typeof val === "boolean" || val === null || val === undefined || val === "") {
    return null;
  }
  const num = Number(val);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

function validateExpiresAt(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return { valid: true, value: null };
  }
  const cleaned = String(raw).trim();
  if (!ISO_DATE_RE.test(cleaned)) {
    return {
      valid: false,
      error: "Format tanggal kedaluwarsa harus YYYY-MM-DD.",
    };
  }
  return { valid: true, value: cleaned };
}

function normalizeNullableText(value) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function getPrescriptions({ search = "", status = "ALL" } = {}) {
  const normalizedStatus = String(status || "ALL").toUpperCase();
  const normalizedSearch = String(search || "").trim();

  return apiRequest({
    method: "GET",
    path: "/prescriptions",
    query: {
      search: normalizedSearch,
      status: normalizedStatus !== "ALL" ? normalizedStatus : "",
    },
    tauriCommand: "get_prescriptions",
    tauriArgs: { search: normalizedSearch, status: normalizedStatus },
    mockHandler: async () => {
      await simulateDelay();
      const store = getStore();
      if (applyExpiryEvaluation(store)) {
        saveStore(store);
      }

      const q = normalizedSearch.toLowerCase();
      const list = store.prescriptions
        .filter((rx) => {
          if (normalizedStatus !== "ALL" && rx.status !== normalizedStatus) {
            return false;
          }
          if (q) {
            const itemsText = (rx.items || [])
              .map((i) => `${i.medicine_name} ${i.dosage_notes || ""}`)
              .join(" ");
            const hay = [
              rx.patient_name,
              rx.patient_nik || "",
              rx.patient_identifier || "",
              rx.prescription_no || "",
              rx.notes || "",
              itemsText,
            ]
              .join(" ")
              .toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        })
        .sort((a, b) =>
          String(b.updated_at || b.created_at).localeCompare(
            String(a.updated_at || a.created_at)
          )
        );

      return ok(clone(list));
    },
  });
}

export async function getPrescriptionById(id) {
  const targetId = String(id || "").trim();
  if (!targetId) {
    return fail(ERROR_CODES.VALIDATION_ERROR, "ID resep tidak valid.");
  }

  return apiRequest({
    method: "GET",
    path: `/prescriptions/${encodeURIComponent(targetId)}`,
    tauriCommand: "get_prescription_by_id",
    tauriArgs: { id: targetId },
    mockHandler: async () => {
      await simulateDelay();
      const store = getStore();
      if (applyExpiryEvaluation(store)) {
        saveStore(store);
      }

      const rx = store.prescriptions.find((p) => p.id === targetId);
      if (!rx) {
        return fail(ERROR_CODES.NOT_FOUND, "Resep tidak ditemukan.");
      }

      return ok(clone(rx));
    },
  });
}

export async function createPrescription(payload = {}) {
  return apiRequest({
    method: "POST",
    path: "/prescriptions",
    body: payload,
    tauriCommand: "create_prescription",
    tauriArgs: { payload },
    mockHandler: async () => {
      await simulateDelay();

      const patientName = String(payload?.patient_name || "").trim();
      if (!patientName) {
        return fail(ERROR_CODES.VALIDATION_ERROR, "Nama pasien wajib diisi.");
      }

      const expiryCheck = validateExpiresAt(payload?.expires_at);
      if (!expiryCheck.valid) {
        return fail(ERROR_CODES.VALIDATION_ERROR, expiryCheck.error);
      }

      const rawItems = Array.isArray(payload?.items) ? payload.items : [];
      if (rawItems.length === 0) {
        return fail(
          ERROR_CODES.VALIDATION_ERROR,
          "Tambahkan minimal 1 item obat beserta limit awalnya."
        );
      }

      const validatedItems = [];
      for (let i = 0; i < rawItems.length; i++) {
        const raw = rawItems[i];
        const medName = String(raw?.medicine_name || "").trim();
        if (!medName) {
          return fail(
            ERROR_CODES.VALIDATION_ERROR,
            `Nama obat pada baris #${i + 1} wajib diisi.`
          );
        }
        const initialLimit = parsePositiveInt(raw?.initial_limit);
        if (initialLimit === null) {
          return fail(
            ERROR_CODES.VALIDATION_ERROR,
            `Limit awal untuk ${medName} harus berupa bilangan bulat lebih dari 0.`
          );
        }
        validatedItems.push({
          medicine_id: normalizeNullableText(raw?.medicine_id),
          medicine_name: medName,
          unit: String(raw?.unit || "").trim() || "Tab",
          dosage_notes: normalizeNullableText(raw?.dosage_notes),
          initial_limit: initialLimit,
        });
      }

      const draft = clone(getStore());
      const todayISO = getWibTodayISO();
      const timestamp = nowWibISO();
      const rxId = generateId("rx");
      const prescriptionNo =
        normalizeNullableText(payload?.prescription_no) ||
        generatePrescriptionNo(draft.prescriptions, todayISO);

      const requestedPatientId = normalizeNullableText(payload?.patient_id);
      const linkedPatient = requestedPatientId
        ? (draft.patients || []).find((p) => p.id === requestedPatientId)
        : null;
      const patientNik =
        normalizeNullableText(normalizeNik(payload?.patient_nik)) ||
        linkedPatient?.nik ||
        null;

      const items = validatedItems.map((it) => {
        const linkedMed = findMedicineForItem(draft.medicines, {
          medicine_id: it.medicine_id,
          medicine_name: it.medicine_name,
        });
        return {
          id: generateId("rxi"),
          prescription_id: rxId,
          medicine_id: linkedMed ? linkedMed.id : it.medicine_id,
          medicine_name: it.medicine_name,
          unit: it.unit,
          dosage_notes: it.dosage_notes,
          initial_limit: it.initial_limit,
          remaining_limit: it.initial_limit,
        };
      });

      const rx = {
        id: rxId,
        prescription_no: prescriptionNo,
        patient_id: linkedPatient ? linkedPatient.id : requestedPatientId,
        patient_nik: patientNik,
        patient_name: patientName,
        patient_identifier: normalizeNullableText(payload?.patient_identifier),
        doctor_name: normalizeNullableText(payload?.doctor_name),
        notes: normalizeNullableText(payload?.notes),
        expires_at: expiryCheck.value,
        status: isExpiredDate(expiryCheck.value, todayISO) ? "EXPIRED" : "ACTIVE",
        version: 1,
        created_at: timestamp,
        updated_at: timestamp,
        items,
      };

      draft.prescriptions.push(rx);
      saveStore(draft);
      return ok(clone(rx));
    },
  });
}

export async function updatePrescription(id, payload = {}) {
  const targetId = String(id || "").trim();
  if (!targetId) {
    return fail(ERROR_CODES.VALIDATION_ERROR, "ID resep tidak valid.");
  }

  return apiRequest({
    method: "PATCH",
    path: `/prescriptions/${encodeURIComponent(targetId)}`,
    body: payload,
    tauriCommand: "update_prescription",
    tauriArgs: { id: targetId, payload },
    mockHandler: async () => {
      await simulateDelay();
      const draft = clone(getStore());
      const todayISO = getWibTodayISO();
      applyExpiryEvaluation(draft, todayISO);

      const rx = draft.prescriptions.find((p) => p.id === targetId);
      if (!rx) {
        return fail(ERROR_CODES.NOT_FOUND, "Resep tidak ditemukan.");
      }

      if (rx.status === "ARCHIVED") {
        return fail(
          ERROR_CODES.PRESCRIPTION_LOCKED,
          "Resep yang sudah diarsipkan tidak dapat diedit."
        );
      }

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

      if (payload?.patient_name !== undefined) {
        const nextName = String(payload.patient_name || "").trim();
        if (!nextName) {
          return fail(ERROR_CODES.VALIDATION_ERROR, "Nama pasien wajib diisi.");
        }
        rx.patient_name = nextName;
      }

      if (payload?.patient_id !== undefined) {
        const nextPatientId = normalizeNullableText(payload.patient_id);
        const linkedPatient = nextPatientId
          ? (draft.patients || []).find((p) => p.id === nextPatientId)
          : null;
        rx.patient_id = linkedPatient ? linkedPatient.id : nextPatientId;
        if (linkedPatient && payload?.patient_nik === undefined) {
          rx.patient_nik = linkedPatient.nik;
        }
      }

      if (payload?.patient_nik !== undefined) {
        rx.patient_nik = normalizeNullableText(normalizeNik(payload.patient_nik));
      }

      if (payload?.patient_identifier !== undefined) {
        rx.patient_identifier = normalizeNullableText(payload.patient_identifier);
      }

      if (payload?.prescription_no !== undefined) {
        rx.prescription_no = normalizeNullableText(payload.prescription_no);
      }

      if (payload?.doctor_name !== undefined) {
        rx.doctor_name = normalizeNullableText(payload.doctor_name);
      }

      if (payload?.notes !== undefined) {
        rx.notes = normalizeNullableText(payload.notes);
      }

      if (payload?.expires_at !== undefined) {
        const expiryCheck = validateExpiresAt(payload.expires_at);
        if (!expiryCheck.valid) {
          return fail(ERROR_CODES.VALIDATION_ERROR, expiryCheck.error);
        }
        rx.expires_at = expiryCheck.value;
      }

      if (payload?.items !== undefined) {
        if (!Array.isArray(payload.items) || payload.items.length === 0) {
          return fail(
            ERROR_CODES.VALIDATION_ERROR,
            "Resep wajib memiliki minimal 1 item obat."
          );
        }

        const existingById = new Map(rx.items.map((item) => [item.id, item]));
        const retainedIds = new Set();
        const nextItems = [];

        for (let i = 0; i < payload.items.length; i++) {
          const raw = payload.items[i];
          const medName = String(raw?.medicine_name || "").trim();
          if (!medName) {
            return fail(
              ERROR_CODES.VALIDATION_ERROR,
              `Nama obat pada baris #${i + 1} wajib diisi.`
            );
          }
          const initialLimit = parsePositiveInt(raw?.initial_limit);
          if (initialLimit === null) {
            return fail(
              ERROR_CODES.VALIDATION_ERROR,
              `Limit awal untuk ${medName} harus berupa bilangan bulat lebih dari 0.`
            );
          }

          if (raw?.id && existingById.has(raw.id)) {
            const existing = existingById.get(raw.id);
            const alreadyTaken = Math.max(
              0,
              existing.initial_limit - existing.remaining_limit
            );
            if (initialLimit < alreadyTaken) {
              return fail(
                ERROR_CODES.VALIDATION_ERROR,
                `Limit awal ${medName} (${initialLimit}) tidak boleh kurang dari jumlah yang sudah diambil (${alreadyTaken}).`
              );
            }
            const linkedMed = findMedicineForItem(draft.medicines, {
              medicine_id:
                raw?.medicine_id !== undefined ? raw.medicine_id : existing.medicine_id,
              medicine_name: medName,
            });
            retainedIds.add(existing.id);
            nextItems.push({
              ...existing,
              medicine_id: linkedMed
                ? linkedMed.id
                : raw?.medicine_id !== undefined
                ? normalizeNullableText(raw.medicine_id)
                : existing.medicine_id || null,
              medicine_name: medName,
              unit: String(raw?.unit || "").trim() || existing.unit || "Tab",
              dosage_notes:
                raw?.dosage_notes !== undefined
                  ? normalizeNullableText(raw.dosage_notes)
                  : existing.dosage_notes,
              initial_limit: initialLimit,
              remaining_limit: initialLimit - alreadyTaken,
            });
          } else {
            const linkedMed = findMedicineForItem(draft.medicines, {
              medicine_id: raw?.medicine_id,
              medicine_name: medName,
            });
            nextItems.push({
              id: generateId("rxi"),
              prescription_id: rx.id,
              medicine_id: linkedMed
                ? linkedMed.id
                : normalizeNullableText(raw?.medicine_id),
              medicine_name: medName,
              unit: String(raw?.unit || "").trim() || "Tab",
              dosage_notes: normalizeNullableText(raw?.dosage_notes),
              initial_limit: initialLimit,
              remaining_limit: initialLimit,
            });
          }
        }

        // Prevent deleting existing items that already have dispensing history
        for (const existing of rx.items) {
          const alreadyTaken = Math.max(
            0,
            existing.initial_limit - existing.remaining_limit
          );
          if (!retainedIds.has(existing.id) && alreadyTaken > 0) {
            return fail(
              ERROR_CODES.PRESCRIPTION_LOCKED,
              `Item ${existing.medicine_name} tidak dapat dihapus karena sudah pernah diambil (${alreadyTaken} ${existing.unit}).`
            );
          }
        }

        rx.items = nextItems;
      }

      // Re-evaluate status cleanly
      if (isExpiredDate(rx.expires_at, todayISO)) {
        rx.status = "EXPIRED";
      } else if (rx.items.every((item) => item.remaining_limit === 0)) {
        rx.status = "EXHAUSTED";
      } else {
        rx.status = "ACTIVE";
      }

      rx.version += 1;
      rx.updated_at = nowWibISO();

      saveStore(draft);
      return ok(clone(rx));
    },
  });
}

/**
 * Soft delete / Archive prescription so dispensing history stays auditable.
 */
export async function archivePrescription(id, payload = {}) {
  const targetId = String(id || "").trim();
  if (!targetId) {
    return fail(ERROR_CODES.VALIDATION_ERROR, "ID resep tidak valid.");
  }

  return apiRequest({
    method: "POST",
    path: `/prescriptions/${encodeURIComponent(targetId)}/archive`,
    body: payload,
    tauriCommand: "archive_prescription",
    tauriArgs: { id: targetId, payload },
    mockHandler: async () => {
      await simulateDelay();
      const draft = clone(getStore());
      const rx = draft.prescriptions.find((p) => p.id === targetId);
      if (!rx) {
        return fail(ERROR_CODES.NOT_FOUND, "Resep tidak ditemukan.");
      }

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

      if (rx.status === "ARCHIVED") {
        return fail(
          ERROR_CODES.PRESCRIPTION_LOCKED,
          "Resep sudah berstatus Arsip."
        );
      }

      rx.status = "ARCHIVED";
      rx.version += 1;
      rx.updated_at = nowWibISO();

      saveStore(draft);
      return ok(clone(rx));
    },
  });
}
