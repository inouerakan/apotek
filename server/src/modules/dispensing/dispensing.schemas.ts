import { z } from "zod";
import { dateRange, optionalText, pagination, quantity, rupiah, search, uuid } from "../../common/validation.js";
import { expectedTotal, payments } from "../sales/sales.schemas.js";

const discountAmount = rupiah("Diskon").default(0n);
const items = z
  .array(z.strictObject({ prescriptionItemId: uuid, quantity: quantity("Jumlah diserahkan"), discountAmount }))
  .min(1, "Pilih minimal satu obat untuk diserahkan.")
  .max(50)
  .refine(
    (rows) => new Set(rows.map((row) => row.prescriptionItemId)).size === rows.length,
    "Satu baris resep hanya boleh dikirim sekali.",
  );

export const dispenseBody = z.strictObject({
  expectedVersion: z.number().int().min(1),
  items,
  discountAmount,
  payments,
  expectedTotal,
  notes: optionalText("Catatan", 500),
});

/** Tanpa `items`, server mengusulkan seluruh sisa resep yang bisa dipenuhi stok. */
export const dispenseQuoteBody = z.strictObject({ items: items.optional(), discountAmount });

export const listEventsQuery = z.strictObject({
  ...pagination,
  ...dateRange,
  search,
  prescriptionId: uuid.optional(),
  patientId: uuid.optional(),
  status: z.enum(["COMPLETED", "VOIDED"]).optional(),
});

export type DispenseInput = z.output<typeof dispenseBody>;
export type DispenseQuoteInput = z.output<typeof dispenseQuoteBody>;
export type ListEventsQuery = z.output<typeof listEventsQuery>;
