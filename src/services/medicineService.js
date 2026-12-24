import { USE_MOCK, ok, fail, simulateDelay } from "./config";
import { getStore, saveStore, generateId, clone } from "./store";

/**
 * Target Tauri commands:
 * get_medicines, create_medicine, update_medicine, adjust_medicine_stock, delete_medicine
 */

export async function getMedicines({ search = "", status = "ALL" } = {}) {
  if (!USE_MOCK) {
    return fail("Backend Rust belum terhubung");
  }
  await simulateDelay();

  const store = getStore();
  const q = search.trim().toLowerCase();

  let list = store.medicines.filter((m) => {
    if (q) {
      const hay = `${m.code} ${m.name} ${m.strength} ${m.generic_group}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (status === "SAFE") return m.stock > m.min_stock;
    if (status === "LOW") return m.stock > 0 && m.stock <= m.min_stock;
    if (status === "EMPTY") return m.stock <= 0;
    return true;
  });

  list = clone(list).sort((a, b) => a.code.localeCompare(b.code));
  return ok(list);
}

export async function createMedicine(payload) {
  if (!USE_MOCK) {
    return fail("Backend Rust belum terhubung");
  }
  await simulateDelay();

  const name = payload?.name?.trim();
  if (!name) return fail("Nama obat wajib diisi");
  if ((Number(payload.stock) || 0) < 0) return fail("Stok tidak boleh negatif");

  const store = getStore();
  const nextNum = store.medicines.length + 1;
  const code = payload.code?.trim() || `OBT-${String(nextNum).padStart(3, "0")}`;

  if (store.medicines.some((m) => m.code.toLowerCase() === code.toLowerCase())) {
    return fail(`Kode obat ${code} sudah digunakan`);
  }

  const record = {
    id: generateId("med"),
    code,
    name,
    strength: payload.strength?.trim() || "-",
    generic_group: payload.generic_group?.trim() || name.split(" ")[0],
    unit: payload.unit?.trim() || "Tab",
    stock: Number(payload.stock) || 0,
    min_stock: Number(payload.min_stock) || 20,
    price_per_unit: Number(payload.price_per_unit) || 0,
    notes: payload.notes?.trim() || "",
  };

  store.medicines.push(record);
  saveStore(store);
  return ok(clone(record));
}

export async function updateMedicine(id, payload) {
  if (!USE_MOCK) {
    return fail("Backend Rust belum terhubung");
  }
  await simulateDelay();

  const store = getStore();
  const idx = store.medicines.findIndex((m) => m.id === id);
  if (idx === -1) return fail("Obat tidak ditemukan");

  const current = store.medicines[idx];
  const nextStock =
    payload.stock !== undefined ? Number(payload.stock) : current.stock;
  if (Number.isNaN(nextStock) || nextStock < 0) {
    return fail("Jumlah stok tidak valid");
  }

  const updated = {
    ...current,
    ...payload,
    id: current.id,
    stock: nextStock,
    min_stock:
      payload.min_stock !== undefined ? Number(payload.min_stock) : current.min_stock,
    price_per_unit:
      payload.price_per_unit !== undefined
        ? Number(payload.price_per_unit)
        : current.price_per_unit,
  };

  store.medicines[idx] = updated;
  saveStore(store);
  return ok(clone(updated));
}

export async function adjustMedicineStock(id, delta, reason = "") {
  if (!USE_MOCK) {
    return fail("Backend Rust belum terhubung");
  }
  await simulateDelay();

  const store = getStore();
  const med = store.medicines.find((m) => m.id === id);
  if (!med) return fail("Obat tidak ditemukan");

  const numericDelta = Number(delta || 0);
  const nextStock = med.stock + numericDelta;
  if (nextStock < 0) {
    return fail(`Stok ${med.name} tidak mencukupi (tersedia ${med.stock} ${med.unit})`);
  }

  const prevStock = med.stock;
  med.stock = nextStock;

  // Record optional adjustment log (additive field, backward compatible)
  if (!Array.isArray(store.stock_adjustments)) {
    store.stock_adjustments = [];
  }
  if (numericDelta !== 0) {
    store.stock_adjustments.unshift({
      id: generateId("adj"),
      medicine_id: med.id,
      medicine_code: med.code,
      medicine_name: `${med.name} ${med.strength}`.trim(),
      delta: numericDelta,
      previous_stock: prevStock,
      new_stock: nextStock,
      reason: String(reason || "").trim() || "Penyesuaian manual",
      adjusted_at: new Date().toISOString().slice(0, 19),
    });
    // Keep log compact
    store.stock_adjustments = store.stock_adjustments.slice(0, 200);
  }

  saveStore(store);
  return ok(clone(med));
}

export async function getStockAdjustments(medicineId = "") {
  if (!USE_MOCK) {
    return fail("Backend Rust belum terhubung");
  }
  await simulateDelay();

  const store = getStore();
  const logs = Array.isArray(store.stock_adjustments) ? store.stock_adjustments : [];
  const filtered = medicineId
    ? logs.filter((entry) => entry.medicine_id === medicineId)
    : logs;
  return ok(clone(filtered.slice(0, 20)));
}

export async function deleteMedicine(id) {
  if (!USE_MOCK) {
    return fail("Backend Rust belum terhubung");
  }
  await simulateDelay();

  const store = getStore();
  const idx = store.medicines.findIndex((m) => m.id === id);
  if (idx === -1) return fail("Obat tidak ditemukan");

  const [removed] = store.medicines.splice(idx, 1);
  saveStore(store);
  return ok(clone(removed));
}
