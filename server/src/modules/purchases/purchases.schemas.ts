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
  /** Baris surat pesanan yang dipenuhi baris ini. PBF, obat, dan sisa jumlahnya diperiksa server. */
  purchaseOrderItemId: uuid.nullish(),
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
export const orderLinksBody = z.strictObject({
  expectedVersion: z.number().int().min(1),
  /** `null` melepas tautan. Baris yang tidak disebut tidak berubah. */
  links: z
    .array(z.strictObject({ invoiceItemId: uuid, purchaseOrderItemId: uuid.nullable() }))
    .min(1, "Pilih minimal satu baris faktur.")
    .max(200),
});

/** Saringan yang sama untuk daftar faktur dan ekspor. */
export const invoiceFilters = {
  ...dateRange,
  search,
  status: z.enum(["DRAFT", "POSTED", "VOIDED"]).optional(),
  supplierId: uuid.optional(),
  medicineId: uuid.optional(),
};
export const listInvoicesQuery = z.strictObject({ ...pagination, ...invoiceFilters });

export type InvoiceInput = z.output<typeof createInvoiceBody>;
export type UpdateInvoiceInput = z.output<typeof updateInvoiceBody>;
export type OrderLinksInput = z.output<typeof orderLinksBody>;
export type ListInvoicesQuery = z.output<typeof listInvoicesQuery>;
export type InvoiceFilter = Omit<ListInvoicesQuery, "page" | "pageSize">;
