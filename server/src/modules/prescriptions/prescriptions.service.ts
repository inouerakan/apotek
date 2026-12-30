import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { audit } from "../../common/audit.js";
import { can, requirePermission, type Context } from "../../common/context.js";
import { moneyToNumber, qtyFromDb, qtyLabel, qtyToNumber } from "../../common/decimal.js";
import { AppError, invalid, notFound, versionConflict } from "../../common/errors.js";
import { nextDocumentNo } from "../../common/numbering.js";
import { inTransaction, type Executor, type Tx } from "../../db/client.js";
import { dispensingEvents, doctors, prescriptionItems, prescriptions } from "../../db/schema/index.js";
import { pageOf } from "../../db/sql.js";
import { printCount } from "../documents/document-prints.js";
import { assertActive, assertPrecision, lookupMedicines, medicineLabel } from "../medicines/medicines.lookup.js";
import { findPatient } from "../patients/patients.service.js";
import { activeSettings, profileDto } from "../pharmacy-settings/pharmacy-settings.service.js";
import * as repository from "./prescriptions.repository.js";
import {
  assertEditable,
  nextPeriod,
  normalizeInstruction,
  normalizeSchedule,
  progressOf,
  type Schedule,
} from "./prescriptions.rules.js";
import type {
  ConsultationFeeInput,
  CreatePrescriptionInput,
  ItemInput,
  LinkMedicineInput,
  ListPrescriptionsQuery,
  UpdatePrescriptionInput,
} from "./prescriptions.schemas.js";

type Prescription = typeof prescriptions.$inferSelect;
type Item = typeof prescriptionItems.$inferSelect;
type ItemValues = Pick<
  typeof prescriptionItems.$inferInsert,
  "medicineId" | "medicineNameSnapshot" | "unitId" | "unitLabelSnapshot" | "dosageInstruction" | "quantityPrescribed" | "notes"
>;

const qty = (text: string) => qtyToNumber(qtyFromDb(text));

/** Kasir hanya menerima data yang diperlukan untuk menyerahkan obat; catatan dokter tidak ikut. */
const seesClinicalNotes = (ctx: Context, doctorId: string) =>
  can(ctx, "prescriptions.read.all") || (can(ctx, "prescriptions.read.own") && ctx.actor.doctorId === doctorId);

function prescriptionDto(ctx: Context, row: repository.PrescriptionRow, items: repository.PrescriptionItemRow[]) {
  const clinical = seesClinicalNotes(ctx, row.doctor_id);
  return {
    id: row.id,
    prescription_no: row.prescription_no,
    patient_id: row.patient_id,
    patient_name: row.patient_name,
    medical_record_no: row.medical_record_no,
    doctor_id: row.doctor_id,
    doctor_name: row.doctor_name,
    prescription_date: row.prescription_date,
    recorded_at: row.recorded_at,
    valid_until: row.valid_until,
    repeat_schedule: row.repeat_schedule,
    period_start: row.period_start,
    period_end: row.period_end,
    parent_prescription_id: row.parent_prescription_id,
    parent_prescription_no: row.parent_prescription_no,
    has_continuation: row.has_continuation,
    consultation_fee: moneyToNumber(BigInt(row.consultation_fee_snapshot)),
    consultation_fee_status: row.consultation_fee_status,
    status: row.status,
    version: row.version,
    created_by_name: row.created_by_name,
    updated_at: row.updated_at,
    ...(clinical ? { notes: row.notes, cancel_reason: row.cancel_reason } : {}),
    items: items.map((item) => ({
      id: item.id,
      medicine_id: item.medicine_id,
      medicine_name: item.medicine_name_snapshot,
      /** Nama di master saat ini; berbeda dari tulisan dokter bila item manual sudah dihubungkan. */
      catalog_name: item.catalog_name === null ? null : medicineLabel(item.catalog_name, item.catalog_strength),
      unit: item.unit_label_snapshot,
      /** Jumlah desimal yang diterima satuan ini; null untuk obat yang ditulis manual. */
      unit_precision: item.unit_precision,
      dosage_instruction: item.dosage_instruction,
      quantity_prescribed: qty(item.quantity_prescribed),
      quantity_dispensed: qty(item.quantity_dispensed),
      quantity_remaining: qty(item.quantity_remaining),
      ...(clinical ? { notes: item.notes } : {}),
    })),
  };
}

async function withItems(ctx: Context, db: Executor, rows: readonly repository.PrescriptionRow[]) {
  const items = Map.groupBy(await repository.listItems(db, rows.map((row) => row.id)), (item) => item.prescription_id);
  return (row: repository.PrescriptionRow) => prescriptionDto(ctx, row, items.get(row.id) ?? []);
}

export async function listPrescriptions(ctx: Context, query: ListPrescriptionsQuery) {
  const rows = await repository.listPrescriptions(ctx, query);
  return pageOf(rows, query, await withItems(ctx, ctx.db, rows));
}

export async function readPrescription(ctx: Context, db: Executor, id: string) {
  const row = await repository.findPrescription(ctx, db, id);
  if (!row) throw notFound("Resep");
  return prescriptionDto(ctx, row, await repository.listItems(db, [id]));
}

// ---------------------------------------------------------------------------------------------------------------------
// Pembuatan dan perubahan

/** Akun dokter hanya menulis atas namanya sendiri; petugas apotek memilih dokter penulisnya. */
function authorOf(ctx: Context, requested: string | null | undefined): string {
  const doctorId = requested ?? ctx.actor.doctorId;
  if (can(ctx, "prescriptions.update.any")) {
    if (!doctorId) throw invalid("Dokter penulis resep wajib dipilih.", { doctorId: "Wajib dipilih." });
    return doctorId;
  }
  if (!ctx.actor.doctorId) throw repository.unlinkedDoctor();
  if (doctorId !== ctx.actor.doctorId) {
    throw new AppError("FORBIDDEN", "Anda hanya dapat menulis resep atas nama sendiri.");
  }
  return ctx.actor.doctorId;
}

async function activePatient(tx: Tx, id: string) {
  const patient = await findPatient(tx, id);
  if (patient.isArchived) throw new AppError("CONFLICT", "Pasien ini sudah diarsipkan.");
  return patient;
}

/** Item dari master memakai nama dan satuan master; item manual memakai tulisan dokter apa adanya. */
async function resolveItems(tx: Tx, items: readonly ItemInput[], keep = new Map<string, Item>()): Promise<ItemValues[]> {
  const chosen = items.flatMap((item) => (item.medicineId ? [item.medicineId] : []));
  const medicines = await lookupMedicines(tx, chosen);
  return items.map((item) => {
    const common = {
      dosageInstruction: item.dosageInstruction ?? null,
      quantityPrescribed: item.quantityPrescribed,
      notes: item.notes ?? null,
    };
    const current = item.id ? keep.get(item.id) : undefined;
    if (item.medicineId) {
      const medicine = medicines.get(item.medicineId)!;
      assertPrecision(item.quantityPrescribed, medicine.unitPrecision, medicine.label, medicine.unit);
      if (current?.medicineId === item.medicineId) {
        const { medicineId, medicineNameSnapshot, unitId, unitLabelSnapshot } = current;
        return { ...common, medicineId, medicineNameSnapshot, unitId, unitLabelSnapshot };
      }
      assertActive(medicine);
      return {
        ...common,
        medicineId: medicine.id,
        medicineNameSnapshot: medicine.label,
        unitId: medicine.unitId,
        unitLabelSnapshot: medicine.unit,
      };
    }
    if (!item.medicineName || !item.unit) throw invalid("Obat yang ditulis manual harus memiliki nama dan satuan.");
    return { ...common, medicineId: null, medicineNameSnapshot: item.medicineName, unitId: null, unitLabelSnapshot: item.unit };
  });
}

const rememberInstructions = (tx: Tx, ctx: Context, doctorId: string, texts: readonly (string | null | undefined)[]) =>
  repository.rememberInstructions(
    tx,
    doctorId,
    texts.flatMap((text) => (text ? [{ text, normalized: normalizeInstruction(text) }] : [])),
    ctx.now,
  );

/** Resep lanjutan harus menunjuk resep bulanan pasien yang sama, dari periode sebelumnya. */
async function assertContinuable(ctx: Context, tx: Tx, parentId: string, patientId: string, schedule: Schedule) {
  const parent = await repository.findPrescription(ctx, tx, parentId);
  if (!parent) throw notFound("Resep periode sebelumnya");
  if (schedule.repeatSchedule !== "MONTHLY") throw invalid("Resep lanjutan harus berjadwal bulanan.");
  if (parent.patient_id !== patientId) throw invalid("Resep periode sebelumnya milik pasien lain.");
  if (parent.repeat_schedule !== "MONTHLY" || parent.status === "DRAFT" || parent.status === "CANCELLED") {
    throw invalid("Hanya resep bulanan yang sudah disahkan yang bisa dilanjutkan.");
  }
  if (schedule.periodStart! <= parent.period_start!) {
    throw invalid("Periode lanjutan harus sesudah periode resep sebelumnya.", { periodStart: "Harus sesudah periode sebelumnya." });
  }
}

export async function createPrescription(ctx: Context, input: CreatePrescriptionInput) {
  const doctorId = authorOf(ctx, input.doctorId);
  const schedule = normalizeSchedule(
    {
      prescriptionDate: input.prescriptionDate ?? ctx.today,
      validUntil: input.validUntil ?? null,
      repeatSchedule: input.repeatSchedule,
      periodStart: input.periodStart ?? null,
      periodEnd: input.periodEnd ?? null,
    },
    ctx.today,
  );
  return inTransaction(ctx.db, async (tx) => {
    const patient = await activePatient(tx, input.patientId);
    const [doctor] = await tx.select().from(doctors).where(eq(doctors.id, doctorId));
    if (!doctor) throw notFound("Dokter");
    if (!doctor.isActive) throw new AppError("CONFLICT", `${doctor.name} sudah dinonaktifkan.`);
    if (input.parentPrescriptionId) {
      await assertContinuable(ctx, tx, input.parentPrescriptionId, patient.id, schedule);
    }
    const items = await resolveItems(tx, input.items);
    const settings = await activeSettings(tx);

    const [created] = await tx
      .insert(prescriptions)
      .values({
        ...schedule,
        prescriptionNo: await nextDocumentNo(tx, "prescription_no_seq", "RX", ctx.today),
        patientId: patient.id,
        doctorId,
        patientNameSnapshot: patient.name,
        medicalRecordNoSnapshot: patient.medicalRecordNo,
        doctorNameSnapshot: doctor.name,
        doctorLicenseSnapshot: doctor.licenseNo,
        recordedAt: ctx.now,
        parentPrescriptionId: input.parentPrescriptionId ?? null,
        consultationFeeSnapshot: settings.defaultConsultationFee,
        notes: input.notes ?? null,
        status: input.status,
        createdBy: ctx.actor.userId,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      })
      .returning({ id: prescriptions.id });
    const id = created!.id;
    await tx
      .insert(prescriptionItems)
      .values(items.map((item, sortOrder) => ({ ...item, prescriptionId: id, sortOrder })));
    await rememberInstructions(tx, ctx, doctorId, items.map((item) => item.dosageInstruction));

    const after = await readPrescription(ctx, tx, id);
    await audit(tx, ctx, { action: "prescription.create", entityType: "prescription", entityId: id, after });
    return after;
  });
}

/** Mengunci resep yang boleh diubah pengguna ini. Resep dokter lain dijawab "tidak ditemukan". */
async function lockForChange(ctx: Context, tx: Tx, id: string): Promise<Prescription> {
  const [prescription] = await tx.select().from(prescriptions).where(eq(prescriptions.id, id)).for("update");
  if (!prescription) throw notFound("Resep");
  if (!can(ctx, "prescriptions.update.any")) {
    if (!ctx.actor.doctorId) throw repository.unlinkedDoctor();
    if (prescription.doctorId !== ctx.actor.doctorId) throw notFound("Resep");
  }
  return prescription;
}

const lockItems = (tx: Tx, prescriptionId: string) =>
  tx
    .select()
    .from(prescriptionItems)
    .where(and(eq(prescriptionItems.prescriptionId, prescriptionId), isNull(prescriptionItems.removedAt)))
    .orderBy(asc(prescriptionItems.id))
    .for("update");

const assertVersion = (prescription: Prescription, expected: number) => {
  if (prescription.version !== expected) throw versionConflict();
};

async function save(ctx: Context, tx: Tx, prescription: Prescription, changes: Partial<typeof prescriptions.$inferInsert>) {
  await tx
    .update(prescriptions)
    .set({ ...changes, version: prescription.version + 1, updatedAt: ctx.now, updatedBy: ctx.actor.userId })
    .where(eq(prescriptions.id, prescription.id));
}

/** Item yang sudah diserahkan tidak boleh hilang, berganti obat, atau dikurangi di bawah jumlah yang sudah keluar. */
async function replaceItems(ctx: Context, tx: Tx, prescription: Prescription, requested: readonly ItemInput[]) {
  const current = new Map((await lockItems(tx, prescription.id)).map((item) => [item.id, item]));
  const kept = requested.flatMap((item) => (item.id ? [item.id] : []));
  if (new Set(kept).size !== kept.length) throw invalid("Baris obat yang sama dikirim dua kali.");
  if (kept.some((id) => !current.has(id))) throw invalid("Baris obat tidak ditemukan pada resep ini.");

  const values = await resolveItems(tx, requested, current);
  for (const item of current.values()) {
    if (kept.includes(item.id)) continue;
    if (item.quantityDispensed > 0n) {
      throw new AppError("CONFLICT", `${item.medicineNameSnapshot} sudah diserahkan sebagian dan tidak bisa dihapus.`);
    }
    await tx.update(prescriptionItems).set({ removedAt: ctx.now }).where(eq(prescriptionItems.id, item.id));
  }

  const changedInstructions: (string | null | undefined)[] = [];
  for (const [sortOrder, value] of values.entries()) {
    const { id } = requested[sortOrder]!;
    const existing = id ? current.get(id) : undefined;
    if (existing?.dosageInstruction !== value.dosageInstruction) changedInstructions.push(value.dosageInstruction);
    if (!existing) {
      await tx.insert(prescriptionItems).values({ ...value, prescriptionId: prescription.id, sortOrder });
      continue;
    }
    const name = existing.medicineNameSnapshot;
    if (existing.quantityDispensed > 0n) {
      const isSame =
        value.medicineId === existing.medicineId &&
        value.medicineNameSnapshot === name &&
        value.unitLabelSnapshot === existing.unitLabelSnapshot;
      if (!isSame) throw new AppError("CONFLICT", `${name} sudah diserahkan sebagian dan tidak bisa diganti obat lain.`);
      if (value.quantityPrescribed < existing.quantityDispensed) {
        const dispensed = `${qtyLabel(existing.quantityDispensed)} ${existing.unitLabelSnapshot}`;
        throw new AppError("CONFLICT", `Jumlah ${name} tidak boleh kurang dari yang sudah diserahkan (${dispensed}).`);
      }
    }
    await tx.update(prescriptionItems).set({ ...value, sortOrder }).where(eq(prescriptionItems.id, existing.id));
  }
  await rememberInstructions(tx, ctx, prescription.doctorId, changedInstructions);
}

export async function updatePrescription(ctx: Context, id: string, input: UpdatePrescriptionInput) {
  return inTransaction(ctx.db, async (tx) => {
    const prescription = await lockForChange(ctx, tx, id);
    assertVersion(prescription, input.expectedVersion);
    assertEditable(prescription.status);
    const before = await readPrescription(ctx, tx, id);

    const [event] = await tx
      .select({ id: dispensingEvents.id })
      .from(dispensingEvents)
      .where(eq(dispensingEvents.prescriptionId, id))
      .limit(1);
    if (event && !input.reason) {
      throw invalid("Obat resep ini sudah pernah diserahkan. Isi alasan perubahan.", { reason: "Wajib diisi." });
    }

    const keepOr = <T>(next: T | undefined, current: T) => (next === undefined ? current : next);
    const schedule = normalizeSchedule(
      {
        prescriptionDate: input.prescriptionDate ?? prescription.prescriptionDate,
        validUntil: keepOr(input.validUntil, prescription.validUntil),
        repeatSchedule: input.repeatSchedule ?? prescription.repeatSchedule,
        periodStart: keepOr(input.periodStart, prescription.periodStart),
        periodEnd: keepOr(input.periodEnd, prescription.periodEnd),
      },
      ctx.today,
    );
    const changes: Partial<typeof prescriptions.$inferInsert> = {
      ...schedule,
      notes: keepOr(input.notes, prescription.notes),
    };

    if (input.patientId && input.patientId !== prescription.patientId) {
      if (event) throw new AppError("CONFLICT", "Pasien tidak bisa diganti setelah obat diserahkan.");
      const patient = await activePatient(tx, input.patientId);
      changes.patientId = patient.id;
      changes.patientNameSnapshot = patient.name;
      changes.medicalRecordNoSnapshot = patient.medicalRecordNo;
    }
    if (prescription.parentPrescriptionId) {
      const patientId = changes.patientId ?? prescription.patientId;
      await assertContinuable(ctx, tx, prescription.parentPrescriptionId, patientId, schedule);
    }

    if (input.items) await replaceItems(ctx, tx, prescription, input.items);
    const isDraft = prescription.status === "DRAFT" && input.status !== "ACTIVE";
    changes.status = isDraft ? "DRAFT" : progressOf(await lockItems(tx, id));
    await save(ctx, tx, prescription, changes);

    const after = await readPrescription(ctx, tx, id);
    await audit(tx, ctx, {
      action: "prescription.update",
      entityType: "prescription",
      entityId: id,
      before,
      after,
      reason: input.reason ?? null,
    });
    return after;
  });
}

/** Petugas apotek mencocokkan obat yang ditulis manual dengan master. Nama tulisan dokter tidak diubah. */
export async function linkMedicine(ctx: Context, id: string, itemId: string, input: LinkMedicineInput) {
  return inTransaction(ctx.db, async (tx) => {
    const prescription = await lockForChange(ctx, tx, id);
    assertVersion(prescription, input.expectedVersion);
    assertEditable(prescription.status);
    const item = (await lockItems(tx, id)).find((row) => row.id === itemId);
    if (!item) throw notFound("Baris obat");
    if (item.medicineId) throw new AppError("CONFLICT", "Obat ini sudah terhubung ke master.");

    const medicine = (await lookupMedicines(tx, [input.medicineId])).get(input.medicineId)!;
    assertActive(medicine);
    const isSameUnit = item.unitLabelSnapshot.toLowerCase() === medicine.unit.toLowerCase();
    if (!isSameUnit && input.quantityPrescribed === undefined) {
      const written = `${qtyLabel(item.quantityPrescribed)} ${item.unitLabelSnapshot}`;
      const message = `Dokter menulis ${written}, sedangkan stok dihitung dalam ${medicine.unit}. Isi jumlahnya dalam ${medicine.unit}.`;
      throw invalid(message, { quantityPrescribed: message });
    }
    const quantityPrescribed = isSameUnit ? item.quantityPrescribed : input.quantityPrescribed!;
    assertPrecision(quantityPrescribed, medicine.unitPrecision, medicine.label, medicine.unit);

    const before = await readPrescription(ctx, tx, id);
    await tx
      .update(prescriptionItems)
      .set({ medicineId: medicine.id, unitId: medicine.unitId, unitLabelSnapshot: medicine.unit, quantityPrescribed })
      .where(eq(prescriptionItems.id, itemId));
    await save(ctx, tx, prescription, {});
    const after = await readPrescription(ctx, tx, id);
    await audit(tx, ctx, { action: "prescription.link_medicine", entityType: "prescription", entityId: id, before, after });
    return after;
  });
}

export async function cancelPrescription(ctx: Context, id: string, reason: string) {
  return inTransaction(ctx.db, async (tx) => {
    const prescription = await lockForChange(ctx, tx, id);
    if (prescription.status === "CANCELLED") throw new AppError("PRESCRIPTION_LOCKED", "Resep ini sudah dibatalkan.");
    if ((await lockItems(tx, id)).some((item) => item.quantityDispensed > 0n)) {
      throw new AppError("CONFLICT", "Obat resep ini sudah diserahkan. Batalkan penyerahannya terlebih dahulu.");
    }
    await save(ctx, tx, prescription, { status: "CANCELLED", cancelReason: reason, cancelledAt: ctx.now });
    await audit(tx, ctx, {
      action: "prescription.cancel",
      entityType: "prescription",
      entityId: id,
      before: { status: prescription.status },
      after: { status: "CANCELLED" },
      reason,
    });
    return readPrescription(ctx, tx, id);
  });
}

async function setArchived(ctx: Context, id: string, archived: boolean) {
  return inTransaction(ctx.db, async (tx) => {
    const prescription = await lockForChange(ctx, tx, id);
    const isArchived = prescription.status === "ARCHIVED";
    if (prescription.status === "CANCELLED" || prescription.status === "DRAFT" || isArchived === archived) {
      const message = archived ? "Resep ini tidak bisa diarsipkan." : "Resep ini tidak sedang diarsipkan.";
      throw new AppError("PRESCRIPTION_LOCKED", message);
    }
    const status = archived ? "ARCHIVED" : progressOf(await lockItems(tx, id));
    await save(ctx, tx, prescription, { status, archivedAt: archived ? ctx.now : null });
    await audit(tx, ctx, {
      action: archived ? "prescription.archive" : "prescription.restore",
      entityType: "prescription",
      entityId: id,
      before: { status: prescription.status },
      after: { status },
    });
    return readPrescription(ctx, tx, id);
  });
}

export const archivePrescription = (ctx: Context, id: string) => setArchived(ctx, id, true);
export const restorePrescription = (ctx: Context, id: string) => setArchived(ctx, id, false);

/** Mengubah atau membebaskan biaya konsultasi satu resep, selama belum ditagih. */
export async function changeConsultationFee(ctx: Context, id: string, input: ConsultationFeeInput) {
  return inTransaction(ctx.db, async (tx) => {
    const prescription = await lockForChange(ctx, tx, id);
    assertVersion(prescription, input.expectedVersion);
    assertEditable(prescription.status);
    if (prescription.consultationFeeStatus === "BILLED") {
      throw new AppError("CONFLICT", "Biaya konsultasi resep ini sudah ditagih.");
    }
    const changes = input.waive
      ? ({ consultationFeeStatus: "WAIVED" } as const)
      : ({ consultationFeeStatus: "UNBILLED", consultationFeeSnapshot: input.amount! } as const);
    await save(ctx, tx, prescription, { ...changes, consultationFeeReason: input.reason });
    await audit(tx, ctx, {
      action: input.waive ? "prescription.consultation_fee.waive" : "prescription.consultation_fee.update",
      entityType: "prescription",
      entityId: id,
      before: { amount: prescription.consultationFeeSnapshot, status: prescription.consultationFeeStatus },
      after: { amount: changes.consultationFeeSnapshot ?? prescription.consultationFeeSnapshot, status: changes.consultationFeeStatus },
      reason: input.reason,
    });
    return readPrescription(ctx, tx, id);
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Kelanjutan bulanan, instruksi, dan dokumen

/**
 * Bahan pengisian form periode berikutnya beserta riwayatnya. Tidak membuat apa pun:
 * dokter tetap harus meninjau dan menyimpan resep barunya sendiri.
 */
export async function continuationSuggestions(ctx: Context, id: string) {
  const base = await readPrescription(ctx, ctx.db, id);
  if (base.repeat_schedule !== "MONTHLY" || base.status === "DRAFT" || base.status === "CANCELLED") {
    return { next: null, history: [] };
  }
  const { start, end } = nextPeriod(base.period_end!);
  const history = await repository.monthlyHistory(ctx, base.patient_id, base.period_start!);
  return {
    next: {
      parent_prescription_id: base.id,
      patient_id: base.patient_id,
      repeat_schedule: "MONTHLY",
      period_start: start,
      period_end: end,
      already_continued: base.has_continuation,
      items: base.items.map(({ medicine_id, medicine_name, unit, dosage_instruction, quantity_prescribed }) => ({
        medicine_id,
        medicine_name,
        unit,
        dosage_instruction,
        quantity_prescribed,
      })),
    },
    history: history.map(await withItems(ctx, ctx.db, history)),
  };
}

export const suggestInstructions = (ctx: Context, query: string | undefined) =>
  repository.suggestInstructions(ctx.db, ctx.actor.doctorId, normalizeInstruction(query ?? ""));

export const listGlobalInstructions = (ctx: Context, query: string | undefined) =>
  repository.listGlobalInstructions(ctx.db, normalizeInstruction(query ?? ""));

export async function createGlobalInstruction(ctx: Context, text: string) {
  const normalized = normalizeInstruction(text);
  if (!normalized) throw invalid("Aturan pakai wajib diisi.");
  return inTransaction(ctx.db, async (tx) => {
    const created = await repository.createGlobalInstruction(tx, text.trim(), normalized, ctx.now);
    await audit(tx, ctx, { action: "dosage_instruction.create", entityType: "dosage_instruction", entityId: created.id, after: created });
    return created;
  });
}

export async function deleteGlobalInstruction(ctx: Context, id: string) {
  return inTransaction(ctx.db, async (tx) => {
    const deleted = await repository.deleteGlobalInstruction(tx, id);
    if (!deleted) throw notFound("Aturan pakai");
    await audit(tx, ctx, { action: "dosage_instruction.delete", entityType: "dosage_instruction", entityId: id, before: deleted });
    return { id };
  });
}

export async function printData(ctx: Context, id: string) {
  const prescription = await readPrescription(ctx, ctx.db, id);
  if (!seesClinicalNotes(ctx, prescription.doctor_id)) requirePermission(ctx, "prescriptions.read.all");
  const [snapshot] = await ctx.db.select().from(prescriptions).where(eq(prescriptions.id, id));
  const patient = await findPatient(ctx.db, prescription.patient_id);
  const settings = await activeSettings(ctx.db);
  return {
    pharmacy: profileDto(settings),
    doctor: { name: snapshot!.doctorNameSnapshot, license_no: snapshot!.doctorLicenseSnapshot },
    patient: {
      name: snapshot!.patientNameSnapshot,
      medical_record_no: snapshot!.medicalRecordNoSnapshot,
      birth_date: patient.birthDate,
      gender: patient.gender,
    },
    prescription,
    previous_prints: await printCount(ctx.db, "PRESCRIPTION", id),
    printed_at: ctx.now,
  };
}

/** Dipakai modul penyerahan: menyesuaikan jumlah keluar dan menghitung ulang status. Resep harus sudah dikunci. */
export async function applyDispensed(
  ctx: Context,
  tx: Tx,
  prescription: Prescription,
  deltas: ReadonlyMap<string, bigint>,
  changes: Partial<typeof prescriptions.$inferInsert> = {},
) {
  for (const [itemId, delta] of deltas) {
    await tx
      .update(prescriptionItems)
      .set({
        quantityDispensed: sql`${prescriptionItems.quantityDispensed} + ${sql.param(delta, prescriptionItems.quantityDispensed)}`,
      })
      .where(eq(prescriptionItems.id, itemId));
  }
  const items = await lockItems(tx, prescription.id);
  // Resep yang sudah diarsipkan tidak terbuka kembali hanya karena penyerahannya dibatalkan.
  const status = prescription.status === "ARCHIVED" ? "ARCHIVED" : progressOf(items);
  await save(ctx, tx, prescription, { ...changes, status });
  return { items, status, version: prescription.version + 1 };
}
