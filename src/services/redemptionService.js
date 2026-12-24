import { USE_MOCK, ok, fail, simulateDelay } from "./config";
import { getStore, saveStore, generateId, clone } from "./store";

/**
 * Target Tauri commands:
 * get_redemptions, create_redemption
 */

export async function getRedemptions({
  search = "",
  startDate = "",
  endDate = "",
  paymentMethod = "ALL",
} = {}) {
  if (!USE_MOCK) {
    return fail("Backend Rust belum terhubung");
  }
  await simulateDelay();

  const store = getStore();
  const q = search.trim().toLowerCase();

  const list = store.redemptions
    .filter((r) => {
      const txDate = String(r.redeemed_at).slice(0, 10);
      if (startDate && txDate < startDate) return false;
      if (endDate && txDate > endDate) return false;

      if (paymentMethod === "SPLIT") {
        if ((r.payments?.length || 0) < 2) return false;
      } else if (paymentMethod !== "ALL") {
        if (!r.payments?.some((p) => p.method === paymentMethod)) return false;
      }

      if (q) {
        const itemsText = (r.items || [])
          .map((i) => `${i.prescribed_name} ${i.dispensed_medicine_name}`)
          .join(" ");
        const hay = `${r.visit_label} ${r.patient_code} ${r.patient_name} ${itemsText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => new Date(b.redeemed_at) - new Date(a.redeemed_at));

  return ok(clone(list));
}

export async function createRedemption(payload) {
  if (!USE_MOCK) {
    return fail("Backend Rust belum terhubung");
  }
  await simulateDelay();

  const store = getStore();
  const rx = store.prescriptions.find((p) => p.id === payload?.prescription_id);
  if (!rx) return fail("Resep induk tidak ditemukan");

  const isConsultOnly = Boolean(payload.is_consult_only);
  const requestedItems = isConsultOnly ? [] : Array.isArray(payload.items) ? payload.items : [];

  if (!isConsultOnly && requestedItems.length === 0) {
    return fail("Pilih minimal 1 obat yang ditebus atau centang Hanya Konsul");
  }

  // Validate stock & prescription remaining quota before mutating store
  const preparedItems = [];
  for (const item of requestedItems) {
    const rxItem = rx.items.find((i) => i.id === item.prescription_item_id);
    if (!rxItem) {
      return fail("Item resep tidak ditemukan");
    }

    const med = store.medicines.find((m) => m.id === item.dispensed_medicine_id);
    if (!med) {
      return fail("Obat fisik dari master stok tidak ditemukan");
    }

    const dispensedQty = Number(item.dispensed_qty) || 0;
    const quotaDeducted =
      item.quota_deducted !== undefined ? Number(item.quota_deducted) : dispensedQty;

    if (dispensedQty <= 0 || quotaDeducted <= 0) {
      return fail(`Jumlah penebusan untuk ${rxItem.prescribed_name} harus lebih dari 0`);
    }
    if (quotaDeducted > rxItem.remaining_qty) {
      return fail(
        `Sisa kuota resep ${rxItem.prescribed_name} tidak mencukupi (sisa ${rxItem.remaining_qty} ${rxItem.unit})`
      );
    }
    if (dispensedQty > med.stock) {
      return fail(
        `Stok ${med.name} ${med.strength} tidak mencukupi (tersedia ${med.stock} ${med.unit})`
      );
    }

    const subtotal =
      item.subtotal !== undefined ? Number(item.subtotal) : dispensedQty * med.price_per_unit;

    preparedItems.push({
      rxItem,
      med,
      dispensedQty,
      quotaDeducted,
      subtotal,
    });
  }

  const consultationFee = Number(payload.consultation_fee) || 0;
  const itemsTotal = preparedItems.reduce((sum, x) => sum + x.subtotal, 0);
  const totalPayment =
    payload.total_payment !== undefined
      ? Number(payload.total_payment)
      : consultationFee + itemsTotal;

  const payments = Array.isArray(payload.payments)
    ? payload.payments
        .filter((p) => Number(p.amount) > 0)
        .map((p) => ({ method: p.method, amount: Number(p.amount) }))
    : [];

  if (payments.length === 0) {
    return fail("Masukkan minimal 1 metode pembayaran");
  }

  const paymentSum = payments.reduce((sum, p) => sum + p.amount, 0);
  if (paymentSum !== totalPayment) {
    return fail(
      `Total pembayaran (${paymentSum}) tidak sesuai dengan tagihan (${totalPayment})`
    );
  }

  // Apply mutations atomically
  const redemptionItems = preparedItems.map(({ rxItem, med, dispensedQty, quotaDeducted, subtotal }) => {
    rxItem.redeemed_qty += quotaDeducted;
    rxItem.remaining_qty = Math.max(0, rxItem.remaining_qty - quotaDeducted);
    med.stock = Math.max(0, med.stock - dispensedQty);

    return {
      prescription_item_id: rxItem.id,
      prescribed_name: rxItem.prescribed_name,
      dispensed_medicine_id: med.id,
      dispensed_medicine_name: `${med.name} ${med.strength}`.trim(),
      dispensed_qty: dispensedQty,
      quota_deducted: quotaDeducted,
      remaining_after: rxItem.remaining_qty,
      subtotal,
    };
  });

  // Auto-generate visit sequence & label per DATA_CONTRACT.md
  const existingForRx = store.redemptions.filter((r) => r.prescription_id === rx.id);
  let visitSequence = 0;
  let visitLabel = "Awal";

  if (isConsultOnly) {
    visitSequence = 0;
    visitLabel = "Hanya Konsul";
  } else if (existingForRx.length === 0 && payload.is_initial) {
    visitSequence = 0;
    visitLabel = "Awal";
  } else {
    visitSequence = rx.redemption_count + 1;
    visitLabel = `C${visitSequence}-${rx.patient_code}`;
    rx.redemption_count = visitSequence;
  }

  // Update prescription status
  const stillHasRemaining = rx.items.some((i) => i.remaining_qty > 0);
  rx.status = stillHasRemaining ? "ACTIVE" : "COMPLETED";

  const redemption = {
    id: generateId("red"),
    prescription_id: rx.id,
    patient_id: rx.patient_id,
    patient_code: rx.patient_code,
    patient_name: rx.patient_name,
    visit_sequence: visitSequence,
    visit_label: visitLabel,
    session_note: payload.session_note || "",
    redeemed_at: payload.redeemed_at || new Date().toISOString().slice(0, 19),
    is_consult_only: isConsultOnly,
    consultation_fee: consultationFee,
    items: redemptionItems,
    payments,
    total_payment: totalPayment,
  };

  store.redemptions.push(redemption);
  saveStore(store);

  return ok({
    redemption: clone(redemption),
    prescription: clone(rx),
  });
}
