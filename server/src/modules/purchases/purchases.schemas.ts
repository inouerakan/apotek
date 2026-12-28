import { z } from "zod";
import {
  dateRange,
  dateText,
  optionalDate,
  optionalText,
  pagination,
  quantity,
  reasonText,
  rupiah,
  search,
  uuid,
} from "../../common/validation.js";

const item = z.strictObject({
  medicineId: uuid,
  /** Default satuan dasar. Satuan lain harus punya konversi pada obat ini. */
  unitId: uuid.nullish(),
  quantity: quantity("Jumlah"),
  unitCost: rupiah("Harga beli"),
  lineDiscount: rupiah("Diskon baris").default(0n),
  batchNo: optionalText("Nomor batch", 60),
  expiryDate: optionalDate("Tanggal kedaluwarsa"),
});

const invoice = {
  supplierId: uuid.nullish(),
  supplierInvoiceNo: optionalText("Nomor faktur supplier", 60),
  purchaseDate: dateText("Tanggal faktur"),
  discountAmount: rupiah("Diskon faktur").default(0n),
  notes: optionalText("Catatan", 500),
  items: z.array(item).min(1, "Faktur harus berisi minimal satu obat.").max(200, "Maksimal 200 baris per faktur."),
};

export const createInvoiceBody = z.strictObject(invoice);
/** Draf disimpan utuh: seluruh isi faktur dikirim ulang. */
export const updateInvoiceBody = z.strictObject({ expectedVersion: z.number().int().min(1), ...invoice });
export const voidInvoiceBody = z.strictObject({ reason: reasonText() });

export const listInvoicesQuery = z.strictObject({
  ...pagination,
  ...dateRange,
  search,
  status: z.enum(["DRAFT", "POSTED", "VOIDED"]).optional(),
  supplierId: uuid.optional(),
  medicineId: uuid.optional(),
});

export type InvoiceInput = z.output<typeof createInvoiceBody>;
export type UpdateInvoiceInput = z.output<typeof updateInvoiceBody>;
export type ListInvoicesQuery = z.output<typeof listInvoicesQuery>;
