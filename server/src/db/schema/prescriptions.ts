import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgSequence,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, instant, qty, rupiah, updatedAt, zero } from "../columns.js";
import { users } from "./identity.js";
import { doctors, medicines, patients, units } from "./master.js";
import { sales } from "./sales.js";

/** EXPIRED tidak disimpan; dihitung saat dibaca dari valid_until. */
export const prescriptionStatus = pgEnum("prescription_status", [
  "DRAFT",
  "ACTIVE",
  "PARTIALLY_DISPENSED",
  "COMPLETED",
  "ARCHIVED",
  "CANCELLED",
]);
export const repeatSchedule = pgEnum("repeat_schedule", ["ONCE", "MONTHLY"]);
export const consultationFeeStatus = pgEnum("consultation_fee_status", ["UNBILLED", "BILLED", "REVERSED", "WAIVED"]);
export const dispensingStatus = pgEnum("dispensing_status", ["COMPLETED", "VOIDED"]);

export const prescriptionNoSeq = pgSequence("prescription_no_seq");

export const prescriptions = pgTable(
  "prescriptions",
  {
    id: id(),
    prescriptionNo: text("prescription_no").notNull().unique(),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    doctorId: uuid("doctor_id").notNull().references(() => doctors.id),
    // Snapshot identitas untuk dokumen cetak.
    patientNameSnapshot: text("patient_name_snapshot").notNull(),
    medicalRecordNoSnapshot: text("medical_record_no_snapshot").notNull(),
    doctorNameSnapshot: text("doctor_name_snapshot").notNull(),
    doctorLicenseSnapshot: text("doctor_license_snapshot"),
    prescriptionDate: date("prescription_date").notNull(),
    /** Waktu server; trigger database menolak perubahan. */
    recordedAt: instant("recorded_at").notNull().defaultNow(),
    validUntil: date("valid_until"),
    repeatSchedule: repeatSchedule("repeat_schedule").notNull().default("ONCE"),
    periodStart: date("period_start"),
    periodEnd: date("period_end"),
    parentPrescriptionId: uuid("parent_prescription_id").references((): AnyPgColumn => prescriptions.id),
    consultationFeeSnapshot: rupiah("consultation_fee_snapshot").notNull().default(zero),
    consultationFeeStatus: consultationFeeStatus("consultation_fee_status").notNull().default("UNBILLED"),
    consultationFeeReason: text("consultation_fee_reason"),
    notes: text("notes"),
    status: prescriptionStatus("status").notNull().default("ACTIVE"),
    cancelReason: text("cancel_reason"),
    cancelledAt: instant("cancelled_at"),
    archivedAt: instant("archived_at"),
    version: integer("version").notNull().default(1),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: uuid("updated_by").references(() => users.id),
  },
  (t) => [
    index("prescriptions_patient_idx").on(t.patientId, t.prescriptionDate.desc()),
    index("prescriptions_doctor_idx").on(t.doctorId, t.prescriptionDate.desc()),
    index("prescriptions_date_idx").on(t.prescriptionDate.desc()),
    index("prescriptions_period_end_idx").on(t.periodEnd).where(sql`${t.repeatSchedule} = 'MONTHLY'`),
    index("prescriptions_parent_idx").on(t.parentPrescriptionId),
    check("prescriptions_fee_nonneg", sql`${t.consultationFeeSnapshot} >= 0`),
    check("prescriptions_validity", sql`${t.validUntil} >= ${t.prescriptionDate}`),
    check(
      "prescriptions_period",
      sql`case ${t.repeatSchedule}
        when 'MONTHLY' then ${t.periodStart} is not null and ${t.periodEnd} is not null
          and ${t.periodEnd} >= ${t.periodStart} and ${t.periodEnd} - ${t.periodStart} <= 30
        else ${t.periodStart} is null and ${t.periodEnd} is null
      end`,
    ),
    check("prescriptions_not_own_parent", sql`${t.parentPrescriptionId} <> ${t.id}`),
  ],
);

export const prescriptionItems = pgTable(
  "prescription_items",
  {
    id: id(),
    prescriptionId: uuid("prescription_id").notNull().references(() => prescriptions.id),
    /** Null = ditulis manual oleh dokter, belum dihubungkan ke master obat. */
    medicineId: uuid("medicine_id").references(() => medicines.id),
    medicineNameSnapshot: text("medicine_name_snapshot").notNull(),
    unitId: uuid("unit_id").references(() => units.id),
    unitLabelSnapshot: text("unit_label_snapshot").notNull(),
    dosageInstruction: text("dosage_instruction"),
    quantityPrescribed: qty("quantity_prescribed").notNull(),
    quantityDispensed: qty("quantity_dispensed").notNull().default(zero),
    quantityRemaining: qty("quantity_remaining")
      .notNull()
      .generatedAlwaysAs(sql`quantity_prescribed - quantity_dispensed`),
    notes: text("notes"),
    sortOrder: integer("sort_order").notNull(),
    /** Item yang dicabut saat revisi tetap disimpan sebagai jejak. */
    removedAt: instant("removed_at"),
  },
  (t) => [
    index("prescription_items_prescription_idx").on(t.prescriptionId),
    index("prescription_items_medicine_idx").on(t.medicineId),
    check(
      "prescription_items_quantity",
      sql`${t.quantityPrescribed} > 0 and ${t.quantityDispensed} >= 0 and ${t.quantityDispensed} <= ${t.quantityPrescribed}`,
    ),
    check("prescription_items_removed_unused", sql`${t.removedAt} is null or ${t.quantityDispensed} = 0`),
  ],
);

export const dosageInstructionHistory = pgTable(
  "dosage_instruction_history",
  {
    id: id(),
    doctorId: uuid("doctor_id").references(() => doctors.id),
    instructionText: text("instruction_text").notNull(),
    normalizedText: text("normalized_text").notNull(),
    useCount: integer("use_count").notNull().default(1),
    lastUsedAt: instant("last_used_at").notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("dosage_instruction_history_doctor_text_uq").on(t.doctorId, t.normalizedText).nullsNotDistinct(),
    index("dosage_instruction_history_text_trgm").using("gin", sql`${t.normalizedText} gin_trgm_ops`),
  ],
);

export const dispensingEvents = pgTable(
  "dispensing_events",
  {
    id: id(),
    prescriptionId: uuid("prescription_id").notNull().references(() => prescriptions.id),
    saleId: uuid("sale_id").notNull().unique().references(() => sales.id),
    /** Urutan penyerahan pada resep ini: 1, 2, 3, … */
    eventNo: integer("event_no").notNull(),
    dispensedAt: instant("dispensed_at").notNull(),
    dispensedBy: uuid("dispensed_by").notNull().references(() => users.id),
    dispensedByName: text("dispensed_by_name").notNull(),
    /** Penyerahan ini yang menagih biaya konsultasi. */
    consultationFeeBilled: boolean("consultation_fee_billed").notNull(),
    notes: text("notes"),
    status: dispensingStatus("status").notNull().default("COMPLETED"),
    voidReason: text("void_reason"),
    voidedAt: instant("voided_at"),
    voidedBy: uuid("voided_by").references(() => users.id),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("dispensing_events_no_uq").on(t.prescriptionId, t.eventNo),
    index("dispensing_events_date_idx").on(t.dispensedAt.desc()),
    // Jaminan database: hanya satu penyerahan sah yang menagih konsultasi per resep.
    uniqueIndex("dispensing_events_fee_once_uq")
      .on(t.prescriptionId)
      .where(sql`${t.consultationFeeBilled} and ${t.status} = 'COMPLETED'`),
  ],
);

export const dispensingEventItems = pgTable(
  "dispensing_event_items",
  {
    id: id(),
    dispensingEventId: uuid("dispensing_event_id").notNull().references(() => dispensingEvents.id),
    prescriptionItemId: uuid("prescription_item_id").notNull().references(() => prescriptionItems.id),
    medicineId: uuid("medicine_id").references(() => medicines.id),
    medicineNameSnapshot: text("medicine_name_snapshot").notNull(),
    unitLabelSnapshot: text("unit_label_snapshot").notNull(),
    qtyDispensed: qty("qty_dispensed").notNull(),
    remainingAfter: qty("remaining_after").notNull(),
  },
  (t) => [
    unique("dispensing_event_items_line_uq").on(t.dispensingEventId, t.prescriptionItemId),
    index("dispensing_event_items_rx_item_idx").on(t.prescriptionItemId),
    check("dispensing_event_items_positive", sql`${t.qtyDispensed} > 0 and ${t.remainingAfter} >= 0`),
  ],
);
