import { z } from "zod";
import { optionalDate, optionalText, pagination, queryFlag, requiredText, search } from "../../common/validation.js";

const nik = z
  .union([z.string().trim().regex(/^\d{16}$/, "NIK harus 16 digit angka."), z.literal("")])
  .nullish()
  .transform((value) => (value === undefined ? undefined : value || null));
const phone = z
  .union([z.string().trim().regex(/^\+?[\d\s()-]{6,20}$/, "Nomor telepon tidak valid."), z.literal("")])
  .nullish()
  .transform((value) => (value === undefined ? undefined : value || null));
const gender = z.enum(["MALE", "FEMALE"], "Jenis kelamin tidak valid.").nullish();
const medicalRecordNo = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9./-]{0,29}$/, "No. RM hanya boleh berisi huruf, angka, titik, garis miring, atau strip.")
  .transform((value) => value.toUpperCase());

const details = {
  nik,
  birthDate: optionalDate("Tanggal lahir"),
  gender,
  phone,
  address: optionalText("Alamat", 300),
  notes: optionalText("Catatan", 500),
};

export const listPatientsQuery = z.strictObject({ ...pagination, search, archived: queryFlag.default(false) });

export const createPatientBody = z.strictObject({
  /** Kosong berarti nomor dibuat server. */
  medicalRecordNo: z
    .union([medicalRecordNo, z.literal("")])
    .nullish()
    .transform((value) => value || null),
  name: requiredText("Nama pasien", 120),
  ...details,
});

export const updatePatientBody = z.strictObject({
  medicalRecordNo: medicalRecordNo.optional(),
  name: requiredText("Nama pasien", 120).optional(),
  ...details,
});

export type ListPatientsQuery = z.output<typeof listPatientsQuery>;
export type CreatePatientInput = z.output<typeof createPatientBody>;
export type UpdatePatientInput = z.output<typeof updatePatientBody>;
