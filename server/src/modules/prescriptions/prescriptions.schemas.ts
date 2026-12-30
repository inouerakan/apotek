import { z } from "zod";
import {
  dateRange,
  dateText,
  optionalDate,
  optionalText,
  pagination,
  quantity,
  queryFlag,
  reasonText,
  requiredText,
  rupiah,
  search,
  uuid,
} from "../../common/validation.js";

/** OPEN = masih bisa diserahkan. */
export const STATUS_FILTER = [
  "OPEN",
  "DRAFT",
  "ACTIVE",
  "PARTIALLY_DISPENSED",
  "COMPLETED",
  "EXPIRED",
  "ARCHIVED",
  "CANCELLED",
] as const;

/** Saringan yang sama untuk daftar resep dan ekspor. */
export const prescriptionFilters = {
  ...dateRange,
  search,
  status: z.enum(STATUS_FILTER).optional(),
  patientId: uuid.optional(),
  doctorId: uuid.optional(),
  repeatSchedule: z.enum(["ONCE", "MONTHLY"]).optional(),
  periodEndFrom: dateText("Akhir periode dari").optional(),
  periodEndTo: dateText("Akhir periode sampai").optional(),
  /** Resep bulanan yang belum punya resep lanjutan. */
  needsContinuation: queryFlag.optional(),
};
export const listPrescriptionsQuery = z.strictObject({ ...pagination, ...prescriptionFilters });

const item = {
  /** Kosong berarti obat ditulis manual dan belum ada di master. */
  medicineId: uuid.nullish(),
  medicineName: optionalText("Nama obat", 160),
  unit: optionalText("Satuan", 20),
  dosageInstruction: optionalText("Aturan pakai", 300),
  quantityPrescribed: quantity("Jumlah obat"),
  notes: optionalText("Catatan obat", 300),
};
const createItem = z.strictObject(item);
const updateItem = z.strictObject({ id: uuid.nullish(), ...item });

const items = <T extends z.ZodType>(schema: T) =>
  z.array(schema).min(1, "Resep harus berisi minimal satu obat.").max(50, "Maksimal 50 obat per resep.");
const repeatSchedule = z.enum(["ONCE", "MONTHLY"]);

export const createPrescriptionBody = z.strictObject({
  patientId: uuid,
  /** Wajib untuk petugas apotek; akun dokter selalu memakai profilnya sendiri. */
  doctorId: uuid.nullish(),
  prescriptionDate: optionalDate("Tanggal resep"),
  validUntil: optionalDate("Berlaku sampai"),
  repeatSchedule: repeatSchedule.default("ONCE"),
  periodStart: optionalDate("Awal periode"),
  periodEnd: optionalDate("Akhir periode"),
  parentPrescriptionId: uuid.nullish(),
  notes: optionalText("Catatan", 1000),
  status: z.enum(["DRAFT", "ACTIVE"]).default("ACTIVE"),
  items: items(createItem),
});

export const updatePrescriptionBody = z.strictObject({
  expectedVersion: z.number().int().min(1),
  patientId: uuid.optional(),
  prescriptionDate: dateText("Tanggal resep").optional(),
  validUntil: optionalDate("Berlaku sampai"),
  repeatSchedule: repeatSchedule.optional(),
  periodStart: optionalDate("Awal periode"),
  periodEnd: optionalDate("Akhir periode"),
  notes: optionalText("Catatan", 1000),
  /** Mengesahkan draf. */
  status: z.literal("ACTIVE").optional(),
  /** Daftar lengkap bila dikirim; item yang tidak disebut akan dicabut. */
  items: items(updateItem).optional(),
  reason: optionalText("Alasan", 500),
});

export const cancelBody = z.strictObject({ reason: reasonText() });

export const linkMedicineBody = z.strictObject({
  expectedVersion: z.number().int().min(1),
  medicineId: uuid,
  /** Wajib bila satuan yang ditulis dokter berbeda dari satuan dasar obat. */
  quantityPrescribed: quantity("Jumlah obat").optional(),
});

export const consultationFeeBody = z
  .strictObject({
    expectedVersion: z.number().int().min(1),
    amount: rupiah("Biaya konsultasi").optional(),
    waive: z.boolean().default(false),
    reason: reasonText(),
  })
  .refine((body) => body.waive !== (body.amount !== undefined), {
    message: "Isi nominal baru, atau pilih bebaskan biaya.",
  });

export const itemParams = z.strictObject({ id: uuid, itemId: uuid });
export const suggestionsQuery = z.strictObject({ q: requiredText("Kata kunci", 100).optional() });
export const dosageInstructionBody = z.strictObject({ instructionText: requiredText("Aturan pakai", 300) });

export type ListPrescriptionsQuery = z.output<typeof listPrescriptionsQuery>;
export type CreatePrescriptionInput = z.output<typeof createPrescriptionBody>;
export type UpdatePrescriptionInput = z.output<typeof updatePrescriptionBody>;
export type ItemInput = z.output<typeof updateItem>;
export type LinkMedicineInput = z.output<typeof linkMedicineBody>;
export type ConsultationFeeInput = z.output<typeof consultationFeeBody>;
