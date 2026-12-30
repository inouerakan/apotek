import { randomUUID } from "node:crypto";
import { audit } from "../../common/audit.js";
import { can, requirePermission, type Context } from "../../common/context.js";
import { moneyToNumber, qtyFromDb, qtyLabel, qtyToNumber } from "../../common/decimal.js";
import { AppError, notFound } from "../../common/errors.js";
import { runIdempotent, type IdempotencyInput } from "../../common/idempotency.js";
import { nextDocumentNo } from "../../common/numbering.js";
import type { Executor, Tx } from "../../db/client.js";
import { saleItems, salePayments, sales } from "../../db/schema/index.js";
import { pageOf } from "../../db/sql.js";
import { printCount } from "../documents/document-prints.js";
import { costOf, moveStock, reserveStock } from "../inventory/stock.service.js";
import { assertActive, assertPrecision, lookupMedicines, medicineLabel, type MedicineInfo } from "../medicines/medicines.lookup.js";
import { findMedicines } from "../medicines/medicines.repository.js";
import { findPatient } from "../patients/patients.service.js";
import { activeSettings, profileDto } from "../pharmacy-settings/pharmacy-settings.service.js";
import { assertExpectedTotal, calculateTotals, settlePayments } from "./sales.calc.js";
import * as repository from "./sales.repository.js";
import type { CreateSaleInput, ListSalesQuery, PaymentInput, QuoteInput, SaleFilter } from "./sales.schemas.js";

const money = (text: string) => moneyToNumber(BigInt(text));
const qty = (text: string) => qtyToNumber(qtyFromDb(text));

// ---------------------------------------------------------------------------------------------------------------------
// Pencatatan

export interface SaleLine {
  medicineId: string;
  quantity: bigint;
  discountAmount: bigint;
  prescriptionItemId?: string;
}

export interface SaleDraft {
  lines: readonly SaleLine[];
  discountAmount: bigint;
  payments: readonly PaymentInput[];
  expectedTotal: bigint | undefined;
  notes: string | null;
  patient: { id: string; name: string; medicalRecordNo: string } | null;
  /** Diisi untuk penyerahan resep. */
  prescription: { id: string; consultationFee: bigint } | null;
  idempotencyKey: string;
}

export const hasDiscount = (input: { discountAmount: bigint; items?: readonly { discountAmount: bigint }[] | undefined }) =>
  input.discountAmount > 0n || (input.items ?? []).some((item) => item.discountAmount > 0n);

function sellable(line: SaleLine, medicines: Map<string, MedicineInfo>) {
  const medicine = medicines.get(line.medicineId)!;
  assertActive(medicine);
  assertPrecision(line.quantity, medicine.unitPrecision, medicine.label, medicine.unit);
  if (medicine.sellingPrice === null) {
    throw new AppError("PRICE_NOT_SET", `Harga jual ${medicine.label} belum diatur.`, { medicineId: medicine.id });
  }
  return { ...line, id: randomUUID() as string, medicine, unitPrice: medicine.sellingPrice };
}

/**
 * Mencatat penjualan lunas: struk, baris, pembayaran, dan stok keluar menurut FEFO.
 * Harga dan total diambil dari database, bukan dari client. Semua baris diperiksa sebelum ada yang ditulis.
 */
export async function recordSale(tx: Tx, ctx: Context, draft: SaleDraft) {
  const medicines = await lookupMedicines(tx, draft.lines.map((line) => line.medicineId));
  const lines = draft.lines.map((line) => sellable(line, medicines));
  const totals = calculateTotals(
    lines.map((line) => ({ label: line.medicine.label, qty: line.quantity, unitPrice: line.unitPrice, discount: line.discountAmount })),
    draft.discountAmount,
    draft.prescription?.consultationFee ?? 0n,
  );
  assertExpectedTotal(totals.grandTotal, draft.expectedTotal);
  const settled = settlePayments(draft.payments, totals.grandTotal);
  const allocations = await reserveStock(
    tx,
    ctx,
    lines.map((line) => ({ lineId: line.id, medicineId: line.medicineId, qty: line.quantity })),
    medicines,
  );

  const id = randomUUID();
  const receiptNo = await nextDocumentNo(tx, "receipt_no_seq", "TRX", ctx.today);
  await tx.insert(sales).values({
    id,
    receiptNo,
    patientId: draft.patient?.id ?? null,
    patientNameSnapshot: draft.patient?.name ?? null,
    medicalRecordNoSnapshot: draft.patient?.medicalRecordNo ?? null,
    prescriptionId: draft.prescription?.id ?? null,
    saleType: draft.prescription ? "PRESCRIPTION" : "RETAIL",
    status: "PAID",
    paymentStatus: "PAID",
    soldAt: ctx.now,
    cashierUserId: ctx.actor.userId,
    cashierNameSnapshot: ctx.actor.displayName,
    subtotal: totals.subtotal,
    discountTotal: totals.discountTotal,
    consultationFee: totals.consultationFee,
    grandTotal: totals.grandTotal,
    ...settled,
    notes: draft.notes,
    idempotencyKey: draft.idempotencyKey,
    createdAt: ctx.now,
    updatedAt: ctx.now,
  });
  await tx.insert(saleItems).values(
    lines.map((line, sortOrder) => {
      const cost = costOf(allocations.get(line.id)!);
      return {
        id: line.id,
        saleId: id,
        medicineId: line.medicineId,
        medicineNameSnapshot: line.medicine.label,
        skuSnapshot: line.medicine.sku,
        unitLabelSnapshot: line.medicine.unit,
        qty: line.quantity,
        unitSellingPrice: line.unitPrice,
        unitCostSnapshot: cost.perUnit,
        costTotalSnapshot: cost.total,
        lineDiscount: line.discountAmount,
        lineTotal: totals.lineTotals[sortOrder]!,
        sourcePrescriptionItemId: line.prescriptionItemId ?? null,
        sortOrder,
      };
    }),
  );
  if (draft.payments.length > 0) {
    await tx.insert(salePayments).values(
      draft.payments.map((payment) => ({
        saleId: id,
        method: payment.method,
        amount: payment.amount,
        referenceNo: payment.referenceNo ?? null,
        paidAt: ctx.now,
        createdBy: ctx.actor.userId,
      })),
    );
  }
  const movementType = draft.prescription ? "DISPENSE_OUT" : "SALE_OUT";
  for (const line of lines) {
    for (const { batch, qty: taken } of allocations.get(line.id)!) {
      await moveStock(tx, ctx, batch, -taken, movementType, { type: "SALE", id, lineId: line.id });
    }
  }
  return { id, receiptNo };
}

export function checkout(ctx: Context, input: CreateSaleInput, idempotency: IdempotencyInput) {
  if (hasDiscount(input)) requirePermission(ctx, "sales.discount.apply");
  return runIdempotent(ctx, "sale.create", idempotency, async (tx) => {
    const patient = input.patientId ? await findPatient(tx, input.patientId) : null;
    if (patient?.isArchived) throw new AppError("CONFLICT", "Pasien ini sudah diarsipkan.");
    const { id } = await recordSale(tx, ctx, {
      lines: input.items,
      discountAmount: input.discountAmount,
      payments: input.payments,
      expectedTotal: input.expectedTotal,
      notes: input.notes ?? null,
      patient,
      prescription: null,
      idempotencyKey: idempotency.key,
    });
    const sale = await readSale(ctx, tx, id);
    await audit(tx, ctx, { action: "sale.create", entityType: "sale", entityId: id, after: sale });
    return sale;
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Pratinjau harga

type Issue = "INACTIVE" | "PRICE_NOT_SET" | "BATCH_EXPIRED" | "INSUFFICIENT_STOCK";

/**
 * Pratinjau untuk layar kasir: masalah dilaporkan per baris, tidak menggagalkan seluruh permintaan.
 * Bersifat saran; `recordSale` memeriksa dan menghitung ulang semuanya di dalam transaksi.
 */
export async function quoteLines(ctx: Context, lines: readonly SaleLine[], discountAmount: bigint, consultationFee: bigint) {
  const rows = new Map(
    (await findMedicines(ctx.db, ctx.today, [...new Set(lines.map((line) => line.medicineId))])).map((row) => [row.id, row]),
  );
  const requested = new Map<string, bigint>();
  for (const line of lines) {
    if (!rows.has(line.medicineId)) throw notFound("Obat");
    requested.set(line.medicineId, (requested.get(line.medicineId) ?? 0n) + line.quantity);
  }

  const priced = lines.map((line) => {
    const row = rows.get(line.medicineId)!;
    const label = medicineLabel(row.name, row.strength);
    assertPrecision(line.quantity, row.unit_precision, label, row.unit);
    const available = qtyFromDb(row.available_qty);
    const unitPrice = row.selling_price === null ? null : BigInt(row.selling_price);
    let issue: Issue | null = null;
    if (!row.is_active) issue = "INACTIVE";
    else if (unitPrice === null) issue = "PRICE_NOT_SET";
    else if (requested.get(line.medicineId)! > available) {
      issue = available === 0n && qtyFromDb(row.expired_qty) > 0n ? "BATCH_EXPIRED" : "INSUFFICIENT_STOCK";
    }
    return { line, row, label, available, unitPrice, issue };
  });
  const totals = calculateTotals(
    priced.map(({ line, label, unitPrice }) => ({ label, qty: line.quantity, unitPrice: unitPrice ?? 0n, discount: line.discountAmount })),
    discountAmount,
    consultationFee,
  );
  return {
    items: priced.map(({ line, row, label, available, unitPrice, issue }, index) => ({
      medicine_id: row.id,
      ...(line.prescriptionItemId ? { prescription_item_id: line.prescriptionItemId } : {}),
      medicine_name: label,
      unit: row.unit,
      qty: qtyToNumber(line.quantity),
      unit_selling_price: unitPrice === null ? null : moneyToNumber(unitPrice),
      line_discount: moneyToNumber(line.discountAmount),
      line_total: moneyToNumber(totals.lineTotals[index]!),
      stock_qty: qtyToNumber(available),
      issue,
      message: issue && messageFor(issue, label, available),
    })),
    subtotal: moneyToNumber(totals.subtotal),
    discount_total: moneyToNumber(totals.discountTotal),
    consultation_fee: moneyToNumber(totals.consultationFee),
    grand_total: moneyToNumber(totals.grandTotal),
    can_checkout: priced.length > 0 && priced.every(({ issue }) => issue === null),
  };
}

function messageFor(issue: Issue, label: string, available: bigint): string {
  switch (issue) {
    case "INACTIVE":
      return `${label} sudah diarsipkan.`;
    case "PRICE_NOT_SET":
      return `Harga jual ${label} belum diatur.`;
    case "BATCH_EXPIRED":
      return `Stok ${label} yang tersisa sudah kedaluwarsa.`;
    case "INSUFFICIENT_STOCK":
      return `Stok ${label} tersisa ${qtyLabel(available)}.`;
  }
}

export function quoteSale(ctx: Context, input: QuoteInput) {
  if (hasDiscount(input)) requirePermission(ctx, "sales.discount.apply");
  return quoteLines(ctx, input.items, input.discountAmount, 0n);
}

// ---------------------------------------------------------------------------------------------------------------------
// Pembacaan

const receiptItem = (item: repository.SaleItemRow) => ({
  medicine_name: item.medicine_name,
  unit: item.unit,
  qty: qty(item.qty),
  unit_selling_price: money(item.unit_selling_price),
  line_discount: money(item.line_discount),
  line_total: money(item.line_total),
});

const amounts = (row: repository.SaleRow) => ({
  subtotal: money(row.subtotal),
  discount_total: money(row.discount_total),
  consultation_fee: money(row.consultation_fee),
  grand_total: money(row.grand_total),
  amount_paid: money(row.amount_paid),
  change_amount: money(row.change_amount),
});

async function withLines(ctx: Context, db: Executor, rows: readonly repository.SaleRow[]) {
  const lines = await repository.listLines(db, rows.map((row) => row.id));
  const items = Map.groupBy(lines.items, (item) => item.sale_id);
  const payments = Map.groupBy(lines.payments, (payment) => payment.sale_id);
  const showCost = can(ctx, "pricing.read");
  return (row: repository.SaleRow) => ({
    id: row.id,
    receipt_no: row.receipt_no,
    sale_type: row.sale_type,
    status: row.status,
    payment_status: row.payment_status,
    sold_at: row.sold_at,
    cashier_id: row.cashier_id,
    cashier_name: row.cashier_name,
    patient_id: row.patient_id,
    patient_name: row.patient_name,
    medical_record_no: row.medical_record_no,
    prescription_id: row.prescription_id,
    prescription_no: row.prescription_no,
    dispensing_event_id: row.dispensing_event_id,
    dispensing_event_no: row.dispensing_event_no,
    ...amounts(row),
    notes: row.notes,
    void_reason: row.void_reason,
    voided_at: row.voided_at,
    voided_by_name: row.voided_by_name,
    items: (items.get(row.id) ?? []).map((item) => ({
      id: item.id,
      medicine_id: item.medicine_id,
      sku: item.sku,
      prescription_item_id: item.prescription_item_id,
      ...receiptItem(item),
      ...(showCost
        ? { unit_cost_snapshot: money(item.unit_cost_snapshot), cost_total_snapshot: money(item.cost_total_snapshot) }
        : {}),
    })),
    payments: (payments.get(row.id) ?? []).map((payment) => ({
      method: payment.method,
      amount: money(payment.amount),
      reference_no: payment.reference_no,
    })),
  });
}

export async function listSales(ctx: Context, query: ListSalesQuery) {
  const rows = await repository.listSales(ctx.db, query);
  return pageOf(rows, query, await withLines(ctx, ctx.db, rows));
}

/** Transaksi terakhir untuk ringkasan, tanpa rincian baris. */
export async function recentSales(ctx: Context, filter: SaleFilter, limit: number) {
  const rows = await repository.listSales(ctx.db, { ...filter, page: 1, pageSize: limit });
  return rows.map((row) => ({
    id: row.id,
    receipt_no: row.receipt_no,
    sale_type: row.sale_type,
    status: row.status,
    sold_at: row.sold_at,
    cashier_name: row.cashier_name,
    patient_name: row.patient_name,
    prescription_no: row.prescription_no,
    grand_total: money(row.grand_total),
  }));
}

export async function readSale(ctx: Context, db: Executor, id: string) {
  const row = await repository.findSale(db, id);
  if (!row) throw notFound("Transaksi");
  return (await withLines(ctx, db, [row]))(row);
}

/** Struk pembelian. Disusun dari daftar field yang disebut satu per satu, tanpa harga pokok untuk role apa pun. */
export async function receiptData(ctx: Context, id: string) {
  const row = await repository.findSale(ctx.db, id);
  if (!row) throw notFound("Transaksi");
  const { items, payments } = await repository.listLines(ctx.db, [id]);
  return {
    pharmacy: profileDto(await activeSettings(ctx.db)),
    receipt_no: row.receipt_no,
    sale_type: row.sale_type,
    sold_at: row.sold_at,
    cashier_name: row.cashier_name,
    patient_name: row.patient_name,
    medical_record_no: row.medical_record_no,
    prescription_no: row.prescription_no,
    items: items.map(receiptItem),
    ...amounts(row),
    payments: payments.map((payment) => ({
      method: payment.method,
      amount: money(payment.amount),
      reference_no: payment.reference_no,
    })),
    is_voided: row.status === "VOIDED",
    void_reason: row.void_reason,
    voided_at: row.voided_at,
    previous_prints: await printCount(ctx.db, "RECEIPT", id),
    printed_at: ctx.now,
  };
}
