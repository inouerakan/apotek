import { ERROR_CODES, ok, fail, simulateDelay } from "./config";
import { apiRequest } from "./apiClient";
import {
  getStore,
  saveStore,
  generateId,
  clone,
  normalizeNik,
} from "./store";
import { nowWibISO } from "../utils/platform";

/**
 * Patient index service (v2.1 — sesuai docs/DATA_CONTRACT.md).
 * REST:
 * - GET   /patients?search=
 * - GET   /patients/:id
 * - POST  /patients
 * - PATCH /patients/:id
 *
 * Tauri commands:
 * - get_patients, get_patient_by_id, create_patient, update_patient
 */

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function normalizeNullable(value) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function getPatients({ search = "" } = {}) {
  const normalizedSearch = String(search || "").trim();

  return apiRequest({
    method: "GET",
    path: "/patients",
    query: { search: normalizedSearch },
    tauriCommand: "get_patients",
    tauriArgs: { search: normalizedSearch },
    mockHandler: async () => {
      await simulateDelay();
      const store = getStore();
      const q = normalizedSearch.toLowerCase();
      const qCompact = normalizeNik(normalizedSearch).toLowerCase();

      const list = (store.patients || [])
        .filter((pat) => {
          if (!q) return true;
          const hay = [
            pat.nik || "",
            pat.name || "",
            pat.phone || "",
            pat.address || "",
          ]
            .join(" ")
            .toLowerCase();
          return (
            hay.includes(q) ||
            (qCompact && normalizeNik(pat.nik).toLowerCase().includes(qCompact))
          );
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

export async function getPatientById(id) {
  const targetId = String(id || "").trim();
  if (!targetId) {
    return fail(ERROR_CODES.VALIDATION_ERROR, "ID pasien tidak valid.");
  }

  return apiRequest({
    method: "GET",
    path: `/patients/${encodeURIComponent(targetId)}`,
    tauriCommand: "get_patient_by_id",
    tauriArgs: { id: targetId },
    mockHandler: async () => {
      await simulateDelay();
      const store = getStore();
      const patient = (store.patients || []).find((p) => p.id === targetId);
      if (!patient) {
        return fail(ERROR_CODES.NOT_FOUND, "Pasien tidak ditemukan.");
      }
      return ok(clone(patient));
    },
  });
}

export async function createPatient(payload = {}) {
  return apiRequest({
    method: "POST",
    path: "/patients",
    body: payload,
    tauriCommand: "create_patient",
    tauriArgs: { payload },
    mockHandler: async () => {
      await simulateDelay();

      const nik = normalizeNik(payload?.nik);
      const name = String(payload?.name || "").trim();

      if (!nik) {
        return fail(
          ERROR_CODES.VALIDATION_ERROR,
          "NIK / identitas pasien wajib diisi."
        );
      }
      if (nik.length < 4) {
        return fail(
          ERROR_CODES.VALIDATION_ERROR,
          "NIK / identitas pasien minimal 4 karakter."
        );
      }
      if (!name) {
        return fail(ERROR_CODES.VALIDATION_ERROR, "Nama pasien wajib diisi.");
      }

      const rawBirth = normalizeNullable(payload?.birth_date);
      if (rawBirth && !ISO_DATE_RE.test(rawBirth)) {
        return fail(
          ERROR_CODES.VALIDATION_ERROR,
          "Format tanggal lahir harus YYYY-MM-DD."
        );
      }

      const draft = clone(getStore());
      const duplicate = (draft.patients || []).find(
        (p) => normalizeNik(p.nik).toLowerCase() === nik.toLowerCase()
      );
      if (duplicate) {
        return fail(
          ERROR_CODES.DUPLICATE_NIK,
          `NIK "${nik}" sudah terdaftar atas nama ${duplicate.name}.`
        );
      }

      const timestamp = nowWibISO();
      const patient = {
        id: generateId("pat"),
        nik,
        name,
        birth_date: rawBirth,
        phone: normalizeNullable(payload?.phone),
        address: normalizeNullable(payload?.address),
        created_at: timestamp,
        updated_at: timestamp,
      };

      draft.patients.push(patient);
      saveStore(draft);
      return ok(clone(patient));
    },
  });
}

export async function updatePatient(id, payload = {}) {
  const targetId = String(id || "").trim();
  if (!targetId) {
    return fail(ERROR_CODES.VALIDATION_ERROR, "ID pasien tidak valid.");
  }

  return apiRequest({
    method: "PATCH",
    path: `/patients/${encodeURIComponent(targetId)}`,
    body: payload,
    tauriCommand: "update_patient",
    tauriArgs: { id: targetId, payload },
    mockHandler: async () => {
      await simulateDelay();
      const draft = clone(getStore());
      const patient = (draft.patients || []).find((p) => p.id === targetId);
      if (!patient) {
        return fail(ERROR_CODES.NOT_FOUND, "Pasien tidak ditemukan.");
      }

      if (payload?.nik !== undefined) {
        const nextNik = normalizeNik(payload.nik);
        if (!nextNik || nextNik.length < 4) {
          return fail(
            ERROR_CODES.VALIDATION_ERROR,
            "NIK / identitas pasien minimal 4 karakter."
          );
        }
        const duplicate = (draft.patients || []).find(
          (p) =>
            p.id !== targetId &&
            normalizeNik(p.nik).toLowerCase() === nextNik.toLowerCase()
        );
        if (duplicate) {
          return fail(
            ERROR_CODES.DUPLICATE_NIK,
            `NIK "${nextNik}" sudah terdaftar atas nama ${duplicate.name}.`
          );
        }
        patient.nik = nextNik;
      }

      if (payload?.name !== undefined) {
        const nextName = String(payload.name || "").trim();
        if (!nextName) {
          return fail(ERROR_CODES.VALIDATION_ERROR, "Nama pasien wajib diisi.");
        }
        patient.name = nextName;
      }

      if (payload?.birth_date !== undefined) {
        const rawBirth = normalizeNullable(payload.birth_date);
        if (rawBirth && !ISO_DATE_RE.test(rawBirth)) {
          return fail(
            ERROR_CODES.VALIDATION_ERROR,
            "Format tanggal lahir harus YYYY-MM-DD."
          );
        }
        patient.birth_date = rawBirth;
      }

      if (payload?.phone !== undefined) {
        patient.phone = normalizeNullable(payload.phone);
      }

      if (payload?.address !== undefined) {
        patient.address = normalizeNullable(payload.address);
      }

      patient.updated_at = nowWibISO();

      // Keep linked active/archived prescription header identity in sync (audit logs stay immutable)
      for (const rx of draft.prescriptions || []) {
        if (rx.patient_id === targetId) {
          rx.patient_name = patient.name;
          rx.patient_nik = patient.nik;
        }
      }

      saveStore(draft);
      return ok(clone(patient));
    },
  });
}
