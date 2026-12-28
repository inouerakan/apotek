import { addDays, addMonths, daysBetween } from "../../common/dates.js";
import { AppError, invalid } from "../../common/errors.js";
import type { prescriptions } from "../../db/schema/index.js";

export type StoredStatus = (typeof prescriptions.$inferSelect)["status"];
export type PrescriptionStatus = StoredStatus | "EXPIRED";

/** Satu periode bulanan, kedua tanggal ikut dihitung (SDD §7.1). */
export const MAX_PERIOD_DAYS = 31;

interface Quantities {
  quantityPrescribed: bigint;
  quantityDispensed: bigint;
}

/** Selesai hanya bila semua item terpenuhi, bukan karena salah satunya habis. */
export function progressOf(items: readonly Quantities[]): "ACTIVE" | "PARTIALLY_DISPENSED" | "COMPLETED" {
  if (items.every((item) => item.quantityDispensed === 0n)) return "ACTIVE";
  return items.every((item) => item.quantityDispensed === item.quantityPrescribed) ? "COMPLETED" : "PARTIALLY_DISPENSED";
}

/** Status yang dilihat pengguna. Resep masih berlaku pada tanggal valid_until (DECISIONS B3). */
export function effectiveStatus(status: StoredStatus, validUntil: string | null, today: string): PrescriptionStatus {
  const isOpen = status === "ACTIVE" || status === "PARTIALLY_DISPENSED";
  return isOpen && validUntil !== null && validUntil < today ? "EXPIRED" : status;
}

const CLOSED: Partial<Record<PrescriptionStatus, string>> = {
  DRAFT: "masih draf",
  COMPLETED: "sudah selesai",
  EXPIRED: "sudah melewati masa berlakunya",
  ARCHIVED: "sudah diarsipkan",
  CANCELLED: "sudah dibatalkan",
};
const locked = (status: PrescriptionStatus, consequence: string) =>
  new AppError("PRESCRIPTION_LOCKED", `Resep ini ${CLOSED[status]}. ${consequence}`, { status });

export function assertEditable(status: StoredStatus) {
  if (status !== "DRAFT" && CLOSED[status]) throw locked(status, "Isinya tidak bisa diubah.");
}

export function assertDispensable(status: PrescriptionStatus) {
  if (CLOSED[status]) throw locked(status, "Obat tidak bisa diserahkan.");
}

export interface Schedule {
  prescriptionDate: string;
  validUntil: string | null;
  repeatSchedule: "ONCE" | "MONTHLY";
  periodStart: string | null;
  periodEnd: string | null;
}

/** Memeriksa tanggal dan jadwal; periode dikosongkan untuk resep sekali pakai. */
export function normalizeSchedule(schedule: Schedule, today: string): Schedule {
  const { prescriptionDate, validUntil, repeatSchedule, periodStart, periodEnd } = schedule;
  const fail = (field: string, message: string) => invalid(message, { [field]: message });
  if (prescriptionDate > today) throw fail("prescriptionDate", "Tanggal resep tidak boleh di masa depan.");
  if (validUntil && validUntil < prescriptionDate) {
    throw fail("validUntil", "Masa berlaku tidak boleh sebelum tanggal resep.");
  }
  if (repeatSchedule === "ONCE") return { ...schedule, periodStart: null, periodEnd: null };
  if (!periodStart || !periodEnd) throw fail("periodStart", "Resep bulanan harus memiliki awal dan akhir periode.");
  if (periodEnd < periodStart) throw fail("periodEnd", "Akhir periode tidak boleh sebelum awal periode.");
  if (daysBetween(periodStart, periodEnd) >= MAX_PERIOD_DAYS) {
    throw fail("periodEnd", `Satu periode bulanan maksimal ${MAX_PERIOD_DAYS} hari.`);
  }
  return schedule;
}

/** Usulan periode berikutnya: dimulai sehari setelah periode sebelumnya berakhir. */
export function nextPeriod(previousEnd: string) {
  const start = addDays(previousEnd, 1);
  return { start, end: addDays(addMonths(start, 1), -1) };
}

/** Bentuk pembanding instruksi: huruf besar-kecil dan spasi berlebih diabaikan. */
export const normalizeInstruction = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();
