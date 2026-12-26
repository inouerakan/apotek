import { ERROR_CODES, ok, fail, simulateDelay } from "./config";
import { apiRequest } from "./apiClient";
import {
  getStore,
  saveStore,
  generateId,
  clone,
  findMedicineForItem,
} from "./store";
import { getWibTodayISO, nowWibISO } from "../utils/platform";

/**
 * Medicine index & purchase invoice service (v2.1 — sesuai docs/DATA_CONTRACT.md).
 * REST:
 * - GET  /medicines?search=
 * - POST /medicine-purchases
 * - GET  /medicine-purchases?medicineId=&search=
 *
 * Tauri commands:
 * - get_medicines, add_medicine_purchase, get_medicine_purchases
 */

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parsePositiveInt(value) {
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

export async function getMedicines({ search = "" } = {}) {
  const normalizedSearch = String(search || "").trim();

  return apiRequest({
    method: "GET",
    path: "/medicines",
    query: { search: normalizedSearch },
    tauriCommand: "get_medicines",
    tauriArgs: { search: normalizedSearch },
    mockHandler: async () => {
      await simulateDelay();
      const store = getStore();
      const q = normalizedSearch.toLowerCase();

      const list = (store.medicines || [])
        .filter((med) => {
          if (!q) return true;
          return `${med.name} ${med.unit}`.toLowerCase().includes(q);
        })
        .sort((a, b) => String(a.name).localeCompare(String(b.name), "id"));

      return ok(clone(list));
    },
  });
}

export async function addMedicinePurchase({
  invoice_no,
  medicine_name,
  unit,
  qty,
  purchase_date,
} = {}) {
  const body = {
    invoice_no: String(invoice_no || "").trim(),
    medicine_name: String(medicine_name || "").trim(),
    unit: String(unit || "").trim() || "Tab",
    qty,
    purchase_date: String(purchase_date || "").trim() || getWibTodayISO(),
  };

  return apiRequest({
    method: "POST",
    path: "/medicine-purchases",
    body,
    tauriCommand: "add_medicine_purchase",
    tauriArgs: { payload: body },
    mockHandler: async () => {
      await simulateDelay();

      if (!body.invoice_no) {
        return fail(
          ERROR_CODES.VALIDATION_ERROR,
          "Nomor faktur pembelian wajib diisi."
        );
      }
      if (!body.medicine_name) {
        return fail(ERROR_CODES.VALIDATION_ERROR, "Nama obat wajib diisi.");
      }

      const numericQty = parsePositiveInt(body.qty);
      if (numericQty === null) {
        return fail(
          ERROR_CODES.VALIDATION_ERROR,
          "Jumlah pembelian (qty) harus berupa bilangan bulat lebih dari 0."
        );
      }

      if (!ISO_DATE_RE.test(body.purchase_date)) {
        return fail(
          ERROR_CODES.VALIDATION_ERROR,
          "Format tanggal faktur harus YYYY-MM-DD."
        );
      }

      const draft = clone(getStore());
      const timestamp = nowWibISO();

      let medicine = findMedicineForItem(draft.medicines, {
        medicine_name: body.medicine_name,
      });
      let created = false;

      if (medicine) {
        medicine.stock_qty = Math.max(0, (Number(medicine.stock_qty) || 0) + numericQty);
        medicine.updated_at = timestamp;
      } else {
        medicine = {
          id: generateId("med"),
          name: body.medicine_name,
          unit: body.unit,
          stock_qty: numericQty,
          updated_at: timestamp,
        };
        draft.medicines.push(medicine);
        created = true;
      }

      const purchase = {
        id: generateId("pur"),
        medicine_id: medicine.id,
        medicine_name: medicine.name,
        invoice_no: body.invoice_no,
        qty: numericQty,
        purchase_date: body.purchase_date,
        created_at: timestamp,
      };

      draft.medicine_purchases.push(purchase);
      saveStore(draft);

      return ok({
        medicine: clone(medicine),
        purchase: clone(purchase),
        created,
      });
    },
  });
}

export async function getMedicinePurchases({ medicineId = "", search = "" } = {}) {
  const targetMedId = String(medicineId || "").trim();
  const normalizedSearch = String(search || "").trim();

  return apiRequest({
    method: "GET",
    path: "/medicine-purchases",
    query: {
      medicineId: targetMedId,
      search: normalizedSearch,
    },
    tauriCommand: "get_medicine_purchases",
    tauriArgs: { medicineId: targetMedId, search: normalizedSearch },
    mockHandler: async () => {
      await simulateDelay();
      const store = getStore();
      const q = normalizedSearch.toLowerCase();

      const list = (store.medicine_purchases || [])
        .filter((pur) => {
          if (targetMedId && pur.medicine_id !== targetMedId) return false;
          if (q) {
            const hay = `${pur.invoice_no} ${pur.medicine_name} ${pur.purchase_date}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        })
        .sort((a, b) => {
          const dateCmp = String(b.purchase_date || "").localeCompare(
            String(a.purchase_date || "")
          );
          if (dateCmp !== 0) return dateCmp;
          return String(b.created_at || "").localeCompare(String(a.created_at || ""));
        });

      return ok(clone(list));
    },
  });
}
