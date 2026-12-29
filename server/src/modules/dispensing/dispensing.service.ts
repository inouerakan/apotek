import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull, max } from "drizzle-orm";
import { audit } from "../../common/audit.js";
import { requirePermission, type Context } from "../../common/context.js";
import { moneyToNumber, qtyFromDb, qtyLabel, qtyToNumber } from "../../common/decimal.js";
import { AppError, notFound, versionConflict } from "../../common/errors.js";
import { runIdempotent, type IdempotencyInput } from "../../common/idempotency.js";
import type { Executor, Tx } from "../../db/client.js";
import {
  dispensingEventItems,
  dispensingEvents,
  prescriptionItems,
  prescriptions,
} from "../../db/schema/index.js";
import { pageOf } from "../../db/sql.js";
import { printCount } from "../documents/document-prints.js";
import { findMedicines } from "../medicines/medicines.repository.js";
import { activeSettings, profileDto } from "../pharmacy-settings/pharmacy-settings.service.js";
import { assertDispensable, effectiveStatus } from "../prescriptions/prescriptions.rules.js";
import { applyDispensed } from "../prescriptions/prescriptions.service.js";
import { consultationCharge, suggestedQty } from "../sales/sales.calc.js";
import { hasDiscount, quoteLines, readSale, recordSale, type SaleLine } from "../sales/sales.service.js";
import * as repository from "./dispensing.repository.js";
import type { DispenseInput, DispenseQuoteInput, ListEventsQuery } from "./dispensing.schemas.js";

type Prescription = typeof prescriptions.$inferSelect;
type Item = typeof prescriptionItems.$inferSelect;

const qty = (text: string) => qtyToNumber(qtyFromDb(text));

const itemsOf = (db: Executor, prescriptionId: string) =>
  db
    .select()
    .from(prescriptionItems)
    .where(and(eq(prescriptionItems.prescriptionId, prescriptionId), isNull(prescriptionItems.removedAt)))
    .orderBy(asc(prescriptionItems.sortOrder), asc(prescriptionItems.id));

/** Mencocokkan permintaan dengan item resep: harus terhubung ke master dan tidak melebihi sisa. */
function linesFor(items: readonly Item[], requested: DispenseInput["items"]): (SaleLine & { item: Item })[] {
  return requested.map(({ prescriptionItemId, quantity, discountAmount }) => {
    const item = items.find((row) => row.id === prescriptionItemId);
    if (!item) throw notFound("Obat pada resep ini");
    const name = item.medicineNameSnapshot;
    if (!item.medicineId) {
      throw new AppError("CONFLICT", `${name} ditulis manual dan belum dihubungkan ke master obat.`, { prescriptionItemId });
    }
    if (quantity > item.quantityRemaining) {
      const unit = item.unitLabelSnapshot;
      throw new AppError(
        "LIMIT_EXCEEDED",
        `Jumlah ${name} melebihi sisa resep. Sisa ${qtyLabel(item.quantityRemaining)} ${unit}, diminta ${qtyLabel(quantity)} ${unit}.`,
        { prescriptionItemId, remaining: qtyLabel(item.quantityRemaining), requested: qtyLabel(quantity) },
      );
    }
    return { medicineId: item.medicineId, quantity, discountAmount, prescriptionItemId, item };
  });
}

async function nextEventNo(tx: Tx, prescriptionId: string) {
  const [row] = await tx
    .select({ last: max(dispensingEvents.eventNo) })
    .from(dispensingEvents)
    .where(eq(dispensingEvents.prescriptionId, prescriptionId));
  return (row!.last ?? 0) + 1;
}

/** Penyerahan obat dan pembayarannya sebagai satu transaksi database (SDD §7.4). */
export function dispense(ctx: Context, prescriptionId: string, input: DispenseInput, idempotency: IdempotencyInput) {
  if (hasDiscount(input)) requirePermission(ctx, "sales.discount.apply");
  return runIdempotent(ctx, "prescription.dispense", idempotency, async (tx) => {
    const [prescription] = await tx.select().from(prescriptions).where(eq(prescriptions.id, prescriptionId)).for("update");
    if (!prescription) throw notFound("Resep");
    if (prescription.version !== input.expectedVersion) throw versionConflict();
    assertDispensable(effectiveStatus(prescription.status, prescription.validUntil, ctx.today));

    const lines = linesFor(await itemsOf(tx, prescriptionId).for("update"), input.items);
    const fee = consultationCharge(prescription.consultationFeeStatus, prescription.consultationFeeSnapshot);
    const sale = await recordSale(tx, ctx, {
      lines,
      discountAmount: input.discountAmount,
      payments: input.payments,
      expectedTotal: input.expectedTotal,
      notes: input.notes ?? null,
      patient: {
        id: prescription.patientId,
        name: prescription.patientNameSnapshot,
        medicalRecordNo: prescription.medicalRecordNoSnapshot,
      },
      prescription: { id: prescriptionId, consultationFee: fee.amount },
      idempotencyKey: idempotency.key,
    });

    const eventId = randomUUID();
    const eventNo = await nextEventNo(tx, prescriptionId);
    await tx.insert(dispensingEvents).values({
      id: eventId,
      prescriptionId,
      saleId: sale.id,
      eventNo,
      dispensedAt: ctx.now,
      dispensedBy: ctx.actor.userId,
      dispensedByName: ctx.actor.displayName,
      consultationFeeBilled: fee.isDue,
      notes: input.notes ?? null,
      idempotencyKey: idempotency.key,
      createdAt: ctx.now,
    });
    await tx.insert(dispensingEventItems).values(
      lines.map(({ item, quantity }) => ({
        dispensingEventId: eventId,
        prescriptionItemId: item.id,
        medicineId: item.medicineId,
        medicineNameSnapshot: item.medicineNameSnapshot,
        unitLabelSnapshot: item.unitLabelSnapshot,
        qtyDispensed: quantity,
        remainingAfter: item.quantityRemaining - quantity,
      })),
    );
    const updated = await applyDispensed(
      ctx,
      tx,
      prescription,
      new Map(lines.map((line) => [line.item.id, line.quantity])),
      fee.isDue ? { consultationFeeStatus: "BILLED" } : {},
    );

    const result = {
      sale: await readSale(ctx, tx, sale.id),
      dispensing_event_id: eventId,
      event_no: eventNo,
      prescription: {
        id: prescriptionId,
        status: updated.status,
        version: updated.version,
        items: updated.items.map((item) => ({ id: item.id, quantity_remaining: qtyToNumber(item.quantityRemaining) })),
      },
    };
    await audit(tx, ctx, {
      action: "prescription.dispense",
      entityType: "dispensing_event",
      entityId: eventId,
      before: { status: prescription.status, consultation_fee_status: prescription.consultationFeeStatus },
      after: result,
    });
    return result;
  });
}

async function findPrescription(db: Executor, id: string): Promise<Prescription> {
  const [prescription] = await db.select().from(prescriptions).where(eq(prescriptions.id, id));
  if (!prescription) throw notFound("Resep");
  return prescription;
}

/** Usulan dan pratinjau tagihan sebelum penyerahan. Tidak mengunci atau mengubah apa pun. */
export async function dispenseQuote(ctx: Context, prescriptionId: string, input: DispenseQuoteInput) {
  if (hasDiscount(input)) requirePermission(ctx, "sales.discount.apply");
  const prescription = await findPrescription(ctx.db, prescriptionId);
  assertDispensable(effectiveStatus(prescription.status, prescription.validUntil, ctx.today));
  const items = await itemsOf(ctx.db, prescriptionId);

  let lines: SaleLine[];
  if (input.items) {
    lines = linesFor(items, input.items);
  } else {
    const linked = items.flatMap((item) => (item.medicineId ? [item.medicineId] : []));
    const left = new Map(
      (await findMedicines(ctx.db, ctx.today, [...new Set(linked)])).map((row) => [row.id, qtyFromDb(row.available_qty)]),
    );
    lines = items.flatMap((item) => {
      if (!item.medicineId) return [];
      const available = left.get(item.medicineId)!;
      const quantity = suggestedQty(item.quantityRemaining, available);
      left.set(item.medicineId, available - quantity);
      return quantity > 0n ? [{ medicineId: item.medicineId, quantity, discountAmount: 0n, prescriptionItemId: item.id }] : [];
    });
  }
  const fee = consultationCharge(prescription.consultationFeeStatus, prescription.consultationFeeSnapshot);
  return { version: prescription.version, ...(await quoteLines(ctx, lines, input.discountAmount, fee.amount)) };
}

// ---------------------------------------------------------------------------------------------------------------------
// Riwayat dan salinan resep

export async function listEvents(ctx: Context, query: ListEventsQuery) {
  const rows = await repository.listEvents(ctx.db, query);
  const items = Map.groupBy(await repository.listEventItems(ctx.db, rows.map((row) => row.id)), (item) => item.dispensing_event_id);
  return pageOf(rows, query, ({ total: _total, ...row }) => ({
    ...row,
    grand_total: moneyToNumber(BigInt(row.grand_total)),
    items: (items.get(row.id) ?? []).map((item) => ({
      prescription_item_id: item.prescription_item_id,
      medicine_name: item.medicine_name,
      unit: item.unit,
      qty_dispensed: qty(item.qty_dispensed),
      remaining_after: qty(item.remaining_after),
    })),
  }));
}

/** Salinan resep (apograph) untuk satu penyerahan: jumlah yang diserahkan dan sisanya. */
export async function apographData(ctx: Context, eventId: string) {
  const event = await repository.findEvent(ctx.db, eventId);
  if (!event) throw notFound("Penyerahan obat");
  const prescription = await findPrescription(ctx.db, event.prescription_id);
  const items = await repository.apographItems(ctx.db, {
    id: eventId,
    prescriptionId: event.prescription_id,
    eventNo: event.event_no,
  });
  return {
    pharmacy: profileDto(await activeSettings(ctx.db)),
    doctor: { name: prescription.doctorNameSnapshot, license_no: prescription.doctorLicenseSnapshot },
    patient: { name: prescription.patientNameSnapshot, medical_record_no: prescription.medicalRecordNoSnapshot },
    prescription_no: event.prescription_no,
    prescription_date: prescription.prescriptionDate,
    repeat_schedule: prescription.repeatSchedule,
    period_start: prescription.periodStart,
    period_end: prescription.periodEnd,
    event_no: event.event_no,
    receipt_no: event.receipt_no,
    dispensed_at: event.dispensed_at,
    dispensed_by_name: event.dispensed_by_name,
    items: items.map((item) => ({
      medicine_name: item.medicine_name,
      unit: item.unit,
      dosage_instruction: item.dosage_instruction,
      quantity_prescribed: qty(item.quantity_prescribed),
      quantity_dispensed_now: qty(item.dispensed_now),
      quantity_dispensed_total: qty(item.dispensed_total),
      quantity_remaining: qtyToNumber(qtyFromDb(item.quantity_prescribed) - qtyFromDb(item.dispensed_total)),
    })),
    is_voided: event.status === "VOIDED",
    void_reason: event.void_reason,
    voided_at: event.voided_at,
    previous_prints: await printCount(ctx.db, "APOGRAPH", eventId),
    printed_at: ctx.now,
  };
}
