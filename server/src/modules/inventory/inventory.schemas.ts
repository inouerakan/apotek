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
import { movementType } from "../../db/schema/index.js";
import { AVAILABILITY, orderTypeFilter } from "../medicines/medicines.schemas.js";

/** Status batch seperti yang dilihat pengguna; EXPIRED dan DEPLETED dihitung, tidak disimpan. */
export const BATCH_STATUS = ["ACTIVE", "EXPIRED", "QUARANTINED", "DEPLETED", "VOIDED"] as const;

export const stockFilters = {
  search,
  availability: z.enum(AVAILABILITY).default("ALL"),
  /** SOON: ada batch layak jual yang kedaluwarsa dalam `withinDays` hari. */
  expiry: z.enum(["ALL", "SOON", "EXPIRED"]).default("ALL"),
  withinDays: z.coerce.number().int().min(1).max(730).default(90),
  categoryId: uuid.optional(),
  orderType: orderTypeFilter,
};
export const stockQuery = z.strictObject({ ...pagination, ...stockFilters });

export const batchesQuery = z.strictObject({
  ...pagination,
  search,
  medicineId: uuid.optional(),
  expiryFrom: dateText("Kedaluwarsa dari").optional(),
  expiryTo: dateText("Kedaluwarsa sampai").optional(),
  status: z.enum(["IN_STOCK", ...BATCH_STATUS]).optional(),
});

export const movementFilters = {
  ...dateRange,
  medicineId: uuid.optional(),
  batchId: uuid.optional(),
  movementType: z.enum(movementType.enumValues).optional(),
};
export const movementsQuery = z.strictObject({ ...pagination, ...movementFilters });

export const updateBatchBody = z
  .strictObject({
    batchNo: optionalText("Nomor batch", 60),
    expiryDate: optionalDate("Tanggal kedaluwarsa"),
    status: z.enum(["ACTIVE", "QUARANTINED"]).optional(),
    reason: reasonText(),
  })
  .refine((body) => body.batchNo !== undefined || body.expiryDate !== undefined || body.status !== undefined, {
    message: "Tidak ada perubahan yang dikirim.",
  });

const countedBatch = z.strictObject({
  batchId: uuid,
  countedQty: quantity("Hasil hitung", { allowZero: true }),
});
const newBatch = z.strictObject({
  medicineId: uuid,
  countedQty: quantity("Hasil hitung"),
  unitCost: rupiah("Harga pokok"),
  batchNo: optionalText("Nomor batch", 60),
  expiryDate: optionalDate("Tanggal kedaluwarsa"),
});

export const createAdjustmentBody = z
  .strictObject({
    type: z.enum(["CORRECTION", "OPENING_BALANCE"]).default("CORRECTION"),
    reason: reasonText(),
    /** Menghitung batch yang ada, atau mencatat stok yang belum punya batch. */
    items: z.array(z.union([countedBatch, newBatch])).min(1, "Isi minimal satu baris.").max(300),
  })
  .refine((body) => body.type !== "OPENING_BALANCE" || body.items.every((item) => "medicineId" in item), {
    path: ["items"],
    message: "Stok awal hanya untuk obat yang belum punya batch.",
  })
  .refine(
    (body) => {
      const batches = body.items.flatMap((item) => ("batchId" in item ? [item.batchId] : []));
      return new Set(batches).size === batches.length;
    },
    { path: ["items"], message: "Satu batch hanya boleh dihitung sekali." },
  );

export const listAdjustmentsQuery = z.strictObject({
  ...pagination,
  ...dateRange,
  search,
  status: z.enum(["DRAFT", "POSTED", "CANCELLED"]).optional(),
});

export type StockQuery = z.output<typeof stockQuery>;
export type BatchesQuery = z.output<typeof batchesQuery>;
export type MovementsQuery = z.output<typeof movementsQuery>;
export type UpdateBatchInput = z.output<typeof updateBatchBody>;
export type CreateAdjustmentInput = z.output<typeof createAdjustmentBody>;
export type ListAdjustmentsQuery = z.output<typeof listAdjustmentsQuery>;
