import { z } from "zod";
import {
  dateRange,
  optionalText,
  pagination,
  quantity,
  reasonText,
  rupiah,
  search,
  uuid,
} from "../../common/validation.js";
import { paymentMethod } from "../../db/schema/index.js";

const discountAmount = rupiah("Diskon").default(0n);

export const payments = z
  .array(
    z.strictObject({
      method: z.enum(paymentMethod.enumValues),
      amount: rupiah("Nominal pembayaran").refine((amount) => amount > 0n, "Nominal pembayaran harus lebih dari 0."),
      referenceNo: optionalText("Nomor referensi", 80),
    }),
  )
  .max(5, "Maksimal 5 pembayaran per transaksi.");

/**
 * Total yang ditampilkan di layar petugas. Bukan dasar perhitungan: bila berbeda dari hitungan server
 * (harga baru saja diubah), transaksi ditolak agar uang yang diminta tidak berbeda dari yang tercatat.
 */
export const expectedTotal = rupiah("Total").optional();

const saleItems = z
  .array(z.strictObject({ medicineId: uuid, quantity: quantity("Jumlah"), discountAmount }))
  .min(1, "Keranjang masih kosong.")
  .max(100, "Maksimal 100 baris per transaksi.");

export const quoteBody = z.strictObject({ items: saleItems, discountAmount });

export const createSaleBody = z.strictObject({
  patientId: uuid.nullish(),
  items: saleItems,
  discountAmount,
  payments,
  expectedTotal,
  notes: optionalText("Catatan", 500),
});

export const voidSaleBody = z.strictObject({ reason: reasonText() });

/** Saringan yang sama untuk daftar transaksi, laporan, dan ekspor. */
export const saleFilters = {
  ...dateRange,
  search,
  /** Nomor struk persis. */
  receiptNo: z.string().trim().max(40).optional(),
  saleType: z.enum(["RETAIL", "PRESCRIPTION"]).optional(),
  patientId: uuid.optional(),
  prescriptionId: uuid.optional(),
  doctorId: uuid.optional(),
  cashierId: uuid.optional(),
  /** Transaksi yang memuat obat ini. */
  medicineId: uuid.optional(),
  paymentMethod: z.enum(paymentMethod.enumValues).optional(),
};
export const saleStatus = z.enum(["PAID", "VOIDED"]).optional();

export const listSalesQuery = z.strictObject({ ...pagination, ...saleFilters, status: saleStatus });

export type CreateSaleInput = z.output<typeof createSaleBody>;
export type QuoteInput = z.output<typeof quoteBody>;
export type ListSalesQuery = z.output<typeof listSalesQuery>;
export type SaleFilter = Omit<ListSalesQuery, "page" | "pageSize">;
export type PaymentInput = z.output<typeof payments>[number];
