import { USE_MOCK, ok, fail, simulateDelay } from "./config";
import { getStore, saveStore, generateId, clone } from "./store";
import { toISODate } from "../utils/format";

/**
 * Target Tauri commands:
 * get_patients, get_patient_detail, create_patient, update_patient
 */

export async function getPatients({ search = "" } = {}) {
  if (!USE_MOCK) {
    return fail("Backend Rust belum terhubung");
  }
  await simulateDelay();

  const store = getStore();
  const q = search.trim().toLowerCase();

  const enriched = store.patients
    .filter((p) => {
      if (!q) return true;
      const hay = `${p.patient_code} ${p.name} ${p.phone} ${p.address || ""}`.toLowerCase();
      return hay.includes(q);
    })
    .map((patient) => {
      const rxList = store.prescriptions.filter((rx) => rx.patient_id === patient.id);
      const redList = store.redemptions
        .filter((r) => r.patient_id === patient.id)
        .sort((a, b) => new Date(b.redeemed_at) - new Date(a.redeemed_at));
      const activeRx = rxList.filter((rx) => rx.status === "ACTIVE");
      const lastVisit = redList[0]?.redeemed_at || rxList[0]?.consultation_date || patient.created_at;

      return {
        ...clone(patient),
        total_visits: redList.length,
        active_prescriptions: activeRx.length,
        has_remaining_quota: activeRx.length > 0,
        last_visit_at: lastVisit,
      };
    })
    .sort((a, b) => a.patient_code.localeCompare(b.patient_code));

  return ok(enriched);
}

export async function getPatientDetail(id) {
  if (!USE_MOCK) {
    return fail("Backend Rust belum terhubung");
  }
  await simulateDelay();

  const store = getStore();
  const patient = store.patients.find((p) => p.id === id);
  if (!patient) return fail("Pasien tidak ditemukan");

  const prescriptions = clone(
    store.prescriptions
      .filter((rx) => rx.patient_id === id)
      .sort((a, b) => b.consultation_date.localeCompare(a.consultation_date))
  );
  const redemptions = clone(
    store.redemptions
      .filter((r) => r.patient_id === id)
      .sort((a, b) => new Date(b.redeemed_at) - new Date(a.redeemed_at))
  );

  return ok({
    patient: clone(patient),
    prescriptions,
    redemptions,
  });
}

export async function createPatient(payload) {
  if (!USE_MOCK) {
    return fail("Backend Rust belum terhubung");
  }
  await simulateDelay();

  const name = payload?.name?.trim();
  if (!name) return fail("Nama pasien wajib diisi");

  const store = getStore();
  const maxCodeNum = store.patients.reduce((max, p) => {
    const match = String(p.patient_code).match(/\d+/);
    const n = match ? parseInt(match[0], 10) : 0;
    return Math.max(max, n);
  }, 0);

  const patient_code =
    payload.patient_code?.trim().toUpperCase() ||
    `L${String(maxCodeNum + 1).padStart(3, "0")}`;

  if (
    store.patients.some(
      (p) => p.patient_code.toUpperCase() === patient_code.toUpperCase()
    )
  ) {
    return fail(`Kode pasien ${patient_code} sudah terdaftar`);
  }

  const record = {
    id: generateId("pat"),
    patient_code,
    name,
    phone: payload.phone?.trim() || "-",
    birth_date: payload.birth_date || "",
    gender: payload.gender || "L",
    address: payload.address?.trim() || "",
    allergy_notes: payload.allergy_notes?.trim() || "Tidak ada alergi obat diketahui",
    medical_notes: payload.medical_notes?.trim() || "",
    created_at: toISODate(new Date()),
  };

  store.patients.push(record);
  saveStore(store);
  return ok(clone(record));
}

export async function updatePatient(id, payload) {
  if (!USE_MOCK) {
    return fail("Backend Rust belum terhubung");
  }
  await simulateDelay();

  const store = getStore();
  const idx = store.patients.findIndex((p) => p.id === id);
  if (idx === -1) return fail("Pasien tidak ditemukan");

  const nextCode = payload.patient_code
    ? payload.patient_code.trim().toUpperCase()
    : store.patients[idx].patient_code;

  if (
    nextCode !== store.patients[idx].patient_code &&
    store.patients.some(
      (p) => p.id !== id && p.patient_code.toUpperCase() === nextCode
    )
  ) {
    return fail(`Kode pasien ${nextCode} sudah digunakan pasien lain`);
  }

  const nextName = payload.name?.trim() || store.patients[idx].name;

  const updated = {
    ...store.patients[idx],
    ...payload,
    id: store.patients[idx].id,
    patient_code: nextCode,
    name: nextName,
  };
  store.patients[idx] = updated;

  // Keep denormalized patient_code & patient_name consistent in prescriptions & redemptions
  for (const rx of store.prescriptions) {
    if (rx.patient_id === id) {
      rx.patient_code = nextCode;
      rx.patient_name = nextName;
    }
  }
  for (const r of store.redemptions) {
    if (r.patient_id === id) {
      r.patient_code = nextCode;
      r.patient_name = nextName;
    }
  }

  saveStore(store);
  return ok(clone(updated));
}

export async function getNextPatientCode() {
  if (!USE_MOCK) {
    return fail("Backend Rust belum terhubung");
  }
  const store = getStore();
  const maxCodeNum = store.patients.reduce((max, p) => {
    const match = String(p.patient_code).match(/\d+/);
    const n = match ? parseInt(match[0], 10) : 0;
    return Math.max(max, n);
  }, 0);
  return ok(`L${String(maxCodeNum + 1).padStart(3, "0")}`);
}
