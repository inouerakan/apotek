import { z } from "zod";
import { optionalText, pagination, quantity, queryFlag, requiredText, search, uuid } from "../../common/validation.js";
import { purchaseOrderType } from "../../db/schema/index.js";

export const AVAILABILITY = ["ALL", "AVAILABLE", "OUT_OF_STOCK", "LOW_STOCK", "EXPIRED"] as const;

/** NONE: obat yang golongan surat pesanannya belum ditetapkan apoteker. */
export const orderTypeFilter = z.enum([...purchaseOrderType.enumValues, "NONE"]).optional();

export const listMedicinesQuery = z.strictObject({
  ...pagination,
  search,
  availability: z.enum(AVAILABILITY).default("ALL"),
  categoryId: uuid.optional(),
  orderType: orderTypeFilter,
  archived: queryFlag.default(false),
});

const details = {
  sku: optionalText("SKU", 40),
  genericName: optionalText("Nama generik", 160),
  brandName: optionalText("Merek", 160),
  categoryId: uuid.nullish(),
  dosageForm: optionalText("Bentuk sediaan", 60),
  strength: optionalText("Kekuatan", 60),
  barcode: optionalText("Barcode", 60),
  minStock: quantity("Stok minimum", { allowZero: true }).optional(),
};

export const createMedicineBody = z.strictObject({
  name: requiredText("Nama obat", 160),
  baseUnitId: uuid,
  /** Wajib diisi apoteker menurut kemasan atau izin edar. */
  purchaseOrderType: z.enum(purchaseOrderType.enumValues, "Pilih golongan surat pesanan."),
  ...details,
});
export const updateMedicineBody = z.strictObject({
  name: requiredText("Nama obat", 160).optional(),
  baseUnitId: uuid.optional(),
  purchaseOrderType: z.enum(purchaseOrderType.enumValues, "Pilih golongan surat pesanan.").optional(),
  ...details,
});

export const conversionsBody = z.strictObject({
  conversions: z
    .array(z.strictObject({ unitId: uuid, toBaseFactor: quantity("Isi per satuan") }))
    .max(10)
    .refine((rows) => new Set(rows.map((row) => row.unitId)).size === rows.length, "Satuan tidak boleh berulang."),
});

export const categoryBody = z.strictObject({ name: requiredText("Nama kategori", 80) });
export const updateCategoryBody = z.strictObject({
  name: requiredText("Nama kategori", 80).optional(),
  isActive: z.boolean().optional(),
});

const precisionScale = z.number().int().min(0).max(3, "Presisi satuan 0 sampai 3 desimal.");
export const unitBody = z.strictObject({
  code: requiredText("Kode satuan", 12),
  name: requiredText("Nama satuan", 60),
  precisionScale: precisionScale.default(0),
});
export const updateUnitBody = z.strictObject({
  name: requiredText("Nama satuan", 60).optional(),
  precisionScale: precisionScale.optional(),
});

export type ListMedicinesQuery = z.output<typeof listMedicinesQuery>;
export type CreateMedicineInput = z.output<typeof createMedicineBody>;
export type UpdateMedicineInput = z.output<typeof updateMedicineBody>;
