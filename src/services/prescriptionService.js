import { USE_MOCK, ok, fail, simulateDelay } from "./config";
import { getStore, saveStore, generateId, clone } from "./store";
import { toISODate } from "../utils/format";

/**
 * Target Tauri commands:
 * get_prescriptions, get_prescription_by_id, create_prescription
 */

export async function getPrescriptions({ status = "ALL", search = "" } = {}) {
  if (!USE_MOCK) {
    return fail("Backend Rust belum terhubung");
  }
  await simulateDelay();

  const store = getStore();
  const q = search.trim().toLowerCase();

  const list = store.prescriptions
    .filter((rx) => {
      if (status !== "ALL" && rx.status !== status) return false;
      if (q) {
        const itemsText = rx.items.map((i) => `${i.prescribed_name} ${i.generic_group}`).join(" ");
        const hay = `${rx.patient_code} ${rx.patient_name} ${itemsText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => b.consultation_date.localeCompare(a.consultation_date));

  return ok(clone(list));
}

export async function getPrescriptionById(id) {
  if (!USE_MOCK) {
    return fail("Backend Rust belum terhubung");
  }
  await simulateDelay();

  const store = getStore();
  const rx = store.prescriptions.find((p) => p.id === id);
  if (!rx) return fail("Resep tidak ditemukan");

  const redemptions = store.redemptions
    .filter((r) => r.prescription_id === id)
    .sort((a, b) => new Date(b.redeemed_at) - new Date(a.redeemed_at));

  return ok({
    ...clone(rx),
    redemptions: clone(redemptions),
  });
}

export async function createPrescription(payload) {
  if (!USE_MOCK) {
    return fail("Backend Rust belum terhubung");
  }
  await simulateDelay();

  const store = getStore();
  const patient = store.patients.find((p) => p.id === payload?.patient_id);
  if (!patient) return fail("Pasien tidak ditemukan");

  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  if (rawItems.length === 0 && !payload.is_consult_only) {
    return fail("Tambahkan minimal 1 item obat resep");
  }

  const items = rawItems.map((item) => {
    const qty = Math.max(1, Number(item.prescribed_qty) || 1);
    return {
      id: generateId("rxi"),
      medicine_id: item.medicine_id || null,
      prescribed_name: item.prescribed_name?.trim() || "Obat",
      generic_group: item.generic_group?.trim() || "",
      unit: item.unit?.trim() || "Tab",
      prescribed_qty: qty,
      redeemed_qty: 0,
      remaining_qty: qty,
    };
  });

  const rx = {
    id: generateId("rx"),
    patient_id: patient.id,
    patient_code: patient.patient_code,
    patient_name: patient.name,
    consultation_date: payload.consultation_date || toISODate(new Date()),
    consultation_fee: Number(payload.consultation_fee) || 0,
    doctor_notes: payload.doctor_notes?.trim() || "",
    status: items.some((i) => i.remaining_qty > 0) ? "ACTIVE" : "COMPLETED",
    redemption_count: 0,
    items,
  };

  store.prescriptions.push(rx);
  saveStore(store);
  return ok(clone(rx));
}
