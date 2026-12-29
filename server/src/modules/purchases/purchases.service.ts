import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { audit } from "../../common/audit.js";
import { requirePermission, type Context } from "../../common/context.js";
import { divideRoundHalfUp, moneyToNumber, multiplyQtyPrice, QTY_ONE, qtyToNumber, sum } from "../../common/decimal.js";
import { AppError, invalid, notFound, versionConflict } from "../../common/errors.js";
import { runIdempotent, type IdempotencyInput } from "../../common/idempotency.js";
import { nextDocumentNo } from "../../common/numbering.js";
import { inTransaction, type Executor, type Tx } from "../../db/client.js";
import {
  inventoryBatches,
  medicineUnitConversions,
  purchaseInvoiceItems,
  purchaseInvoices,
  stockMovements,
  suppliers,
  units,
  users,
} from "../../db/schema/index.js";
import { contains, pageOf, totalRows } from "../../db/sql.js";
import { lockBatches, moveStock, receiveBatch } from "../inventory/stock.service.js";
import { assertActive, assertPrecision, lookupMedicines } from "../medicines/medicines.lookup.js";
import type { InvoiceFilter, InvoiceInput, ListInvoicesQuery, UpdateInvoiceInput } from "./purchases.schemas.js";

type Invoice = typeof purchaseInvoices.$inferSelect;
type Item = typeof purchaseInvoiceItems.$inferSelect;
type NewItem = Omit<typeof purchaseInvoiceItems.$inferInsert, "purchaseInvoiceId">;

/** Harga pokok per satuan dasar, setelah diskon baris (DECISIONS B4). */
export const baseUnitCost = (lineTotal: bigint, baseQty: bigint) => divideRoundHalfUp(lineTotal * QTY_ONE, baseQty);

/** Menghitung ulang seluruh baris di server; total kiriman client tidak pernah dipakai. */
async function prepareItems(tx: Tx, items: InvoiceInput["items"]): Promise<NewItem[]> {
  const medicines = await lookupMedicines(tx, items.map((item) => item.medicineId));
  const conversions = await tx
    .select({
      medicineId: medicineUnitConversions.medicineId,
      unitId: medicineUnitConversions.fromUnitId,
      factor: medicineUnitConversions.toBaseFactor,
      unit: units.code,
    })
    .from(medicineUnitConversions)
    .innerJoin(units, eq(units.id, medicineUnitConversions.fromUnitId))
    .where(
      and(inArray(medicineUnitConversions.medicineId, [...medicines.keys()]), eq(medicineUnitConversions.isActive, true)),
    );

  return items.map((item, index) => {
    const medicine = medicines.get(item.medicineId)!;
    assertActive(medicine);
    const isBaseUnit = !item.unitId || item.unitId === medicine.unitId;
    const conversion = isBaseUnit
      ? { factor: QTY_ONE, unit: medicine.unit, unitId: medicine.unitId }
      : conversions.find((row) => row.medicineId === medicine.id && row.unitId === item.unitId);
    if (!conversion) {
      throw invalid(`${medicine.label}: isi per satuan belum diatur. Lengkapi konversi satuan obat ini terlebih dahulu.`);
    }
    const scaled = item.quantity * conversion.factor;
    if (scaled % QTY_ONE !== 0n) throw invalid(`${medicine.label}: hasil konversi tidak genap dalam satuan dasar.`);
    const baseQty = scaled / QTY_ONE;
    assertPrecision(baseQty, medicine.unitPrecision, medicine.label, medicine.unit);

    const gross = multiplyQtyPrice(item.quantity, item.unitCost);
    if (item.lineDiscount > gross) throw invalid(`${medicine.label}: diskon melebihi nilai baris.`);
    return {
      medicineId: medicine.id,
      medicineNameSnapshot: medicine.label,
      unitId: conversion.unitId,
      unitLabelSnapshot: conversion.unit,
      qty: item.quantity,
      unitCost: item.unitCost,
      lineDiscount: item.lineDiscount,
      lineTotal: gross - item.lineDiscount,
      toBaseFactor: conversion.factor,
      baseQty,
      batchNo: item.batchNo ?? null,
      expiryDate: item.expiryDate ?? null,
      sortOrder: index,
    };
  });
}

function totals(items: readonly NewItem[], discountAmount: bigint) {
  const subtotalCost = sum(items.map((item) => item.lineTotal));
  if (discountAmount > subtotalCost) throw invalid("Diskon faktur melebihi subtotal.");
  return { subtotalCost, discountAmount, grandTotalCost: subtotalCost - discountAmount };
}

async function assertSupplier(tx: Tx, supplierId: string | null | undefined) {
  if (!supplierId) return;
  const [supplier] = await tx.select().from(suppliers).where(eq(suppliers.id, supplierId));
  if (!supplier) throw notFound("Supplier");
  if (!supplier.isActive) throw new AppError("CONFLICT", `Supplier ${supplier.name} sudah dinonaktifkan.`);
}

const itemsOf = (db: Executor, invoiceId: string) =>
  db
    .select()
    .from(purchaseInvoiceItems)
    .where(eq(purchaseInvoiceItems.purchaseInvoiceId, invoiceId))
    .orderBy(asc(purchaseInvoiceItems.sortOrder));

function invoiceDto(invoice: Invoice, supplierName: string | null, extra: Record<string, unknown> = {}) {
  return {
    id: invoice.id,
    invoice_no: invoice.invoiceNo,
    supplier_id: invoice.supplierId,
    supplier_name: supplierName,
    supplier_invoice_no: invoice.supplierInvoiceNo,
    purchase_date: invoice.purchaseDate,
    received_at: invoice.receivedAt,
    status: invoice.status,
    subtotal_cost: moneyToNumber(invoice.subtotalCost),
    discount_amount: moneyToNumber(invoice.discountAmount),
    grand_total_cost: moneyToNumber(invoice.grandTotalCost),
    notes: invoice.notes,
    version: invoice.version,
    posted_at: invoice.postedAt,
    void_reason: invoice.voidReason,
    voided_at: invoice.voidedAt,
    created_at: invoice.createdAt,
    updated_at: invoice.updatedAt,
    ...extra,
  };
}

const itemDto = (item: Item) => ({
  id: item.id,
  medicine_id: item.medicineId,
  medicine_name: item.medicineNameSnapshot,
  unit_id: item.unitId,
  unit: item.unitLabelSnapshot,
  qty: qtyToNumber(item.qty),
  unit_cost: moneyToNumber(item.unitCost),
  line_discount: moneyToNumber(item.lineDiscount),
  line_total: moneyToNumber(item.lineTotal),
  base_qty: qtyToNumber(item.baseQty),
  batch_no: item.batchNo,
  expiry_date: item.expiryDate,
});

const i = purchaseInvoices;
const matchesItem = (condition: SQL) =>
  sql`exists (select 1 from ${purchaseInvoiceItems} where ${purchaseInvoiceItems.purchaseInvoiceId} = ${i.id} and ${condition})`;

/** Dipakai daftar faktur dan ekspor pembelian; membutuhkan join ke `suppliers`. */
export function invoiceConditions(filter: InvoiceFilter) {
  const pattern = filter.search ? contains(filter.search) : null;
  return and(
    filter.status ? eq(i.status, filter.status) : undefined,
    filter.supplierId ? eq(i.supplierId, filter.supplierId) : undefined,
    filter.dateFrom ? sql`${i.purchaseDate} >= ${filter.dateFrom}` : undefined,
    filter.dateTo ? sql`${i.purchaseDate} <= ${filter.dateTo}` : undefined,
    filter.medicineId ? matchesItem(sql`${purchaseInvoiceItems.medicineId} = ${filter.medicineId}`) : undefined,
    pattern
      ? sql`(${i.invoiceNo} ilike ${pattern} or ${i.supplierInvoiceNo} ilike ${pattern} or ${suppliers.name} ilike ${pattern}
          or ${matchesItem(sql`${purchaseInvoiceItems.medicineNameSnapshot} ilike ${pattern}`)})`
      : undefined,
  );
}

export async function findInvoices(db: Executor, filter: InvoiceFilter, page: { page: number; pageSize: number }) {
  return db
    .select({
      invoice: i,
      supplierName: suppliers.name,
      createdByName: users.displayName,
      itemCount: sql<number>`(select count(*)::int from ${purchaseInvoiceItems} where ${purchaseInvoiceItems.purchaseInvoiceId} = ${i.id})`,
      total: totalRows,
    })
    .from(i)
    .leftJoin(suppliers, eq(suppliers.id, i.supplierId))
    .leftJoin(users, eq(users.id, i.createdBy))
    .where(invoiceConditions(filter))
    .orderBy(sql`${i.purchaseDate} desc`, sql`${i.createdAt} desc`, i.id)
    .limit(page.pageSize)
    .offset((page.page - 1) * page.pageSize);
}

export async function listInvoices(ctx: Context, query: ListInvoicesQuery) {
  const rows = await findInvoices(ctx.db, query, query);
  return pageOf(rows, query, (row) =>
    invoiceDto(row.invoice, row.supplierName, { item_count: row.itemCount, created_by_name: row.createdByName }),
  );
}

export async function readInvoice(db: Executor, id: string) {
  const [row] = await db
    .select({ invoice: purchaseInvoices, supplierName: suppliers.name })
    .from(purchaseInvoices)
    .leftJoin(suppliers, eq(suppliers.id, purchaseInvoices.supplierId))
    .where(eq(purchaseInvoices.id, id));
  if (!row) throw notFound("Faktur");
  return invoiceDto(row.invoice, row.supplierName, { items: (await itemsOf(db, id)).map(itemDto) });
}

export async function createInvoice(ctx: Context, input: InvoiceInput) {
  const { items: requested, discountAmount, ...header } = input;
  return inTransaction(ctx.db, async (tx) => {
    await assertSupplier(tx, header.supplierId);
    const items = await prepareItems(tx, requested);
    const [invoice] = await tx
      .insert(purchaseInvoices)
      .values({
        ...header,
        ...totals(items, discountAmount),
        invoiceNo: await nextDocumentNo(tx, "purchase_no_seq", "PB", ctx.today),
        createdBy: ctx.actor.userId,
        updatedBy: ctx.actor.userId,
      })
      .returning();
    const id = invoice!.id;
    await tx.insert(purchaseInvoiceItems).values(items.map((item) => ({ ...item, purchaseInvoiceId: id })));
    const created = await readInvoice(tx, id);
    await audit(tx, ctx, { action: "purchase.create", entityType: "purchase_invoice", entityId: id, after: created });
    return created;
  });
}

async function lockInvoice(tx: Tx, id: string): Promise<Invoice> {
  const [invoice] = await tx.select().from(purchaseInvoices).where(eq(purchaseInvoices.id, id)).for("update");
  if (!invoice) throw notFound("Faktur");
  return invoice;
}

const assertDraft = (invoice: Invoice) => {
  if (invoice.status === "DRAFT") return;
  throw new AppError("CONFLICT", `Faktur ${invoice.invoiceNo} sudah ${invoice.status === "POSTED" ? "diposting" : "dibatalkan"}.`);
};

export async function updateInvoice(ctx: Context, id: string, input: UpdateInvoiceInput) {
  const { items: requested, discountAmount, expectedVersion, ...header } = input;
  return inTransaction(ctx.db, async (tx) => {
    const invoice = await lockInvoice(tx, id);
    assertDraft(invoice);
    if (invoice.version !== expectedVersion) throw versionConflict();
    const before = await readInvoice(tx, id);
    await assertSupplier(tx, header.supplierId);
    const items = await prepareItems(tx, requested);
    await tx
      .update(purchaseInvoices)
      .set({
        ...header,
        ...totals(items, discountAmount),
        version: invoice.version + 1,
        updatedAt: ctx.now,
        updatedBy: ctx.actor.userId,
      })
      .where(eq(purchaseInvoices.id, id));
    await tx.delete(purchaseInvoiceItems).where(eq(purchaseInvoiceItems.purchaseInvoiceId, id));
    await tx.insert(purchaseInvoiceItems).values(items.map((item) => ({ ...item, purchaseInvoiceId: id })));
    const after = await readInvoice(tx, id);
    await audit(tx, ctx, { action: "purchase.update", entityType: "purchase_invoice", entityId: id, before, after });
    return after;
  });
}

/** Menerima semua baris sekaligus: batch dan mutasi PURCHASE_IN dibuat, atau tidak satu pun. */
export function postInvoice(ctx: Context, id: string, idempotency: IdempotencyInput) {
  return runIdempotent(ctx, "purchase.post", idempotency, async (tx) => {
    const invoice = await lockInvoice(tx, id);
    assertDraft(invoice);
    const items = await itemsOf(tx, id);
    const medicines = await lookupMedicines(tx, items.map((item) => item.medicineId));
    for (const item of items) {
      assertActive(medicines.get(item.medicineId)!);
      if (item.expiryDate && item.expiryDate < ctx.today) {
        throw new AppError("BATCH_EXPIRED", `${item.medicineNameSnapshot} pada faktur ini sudah kedaluwarsa (${item.expiryDate}).`);
      }
    }
    for (const item of items) {
      await receiveBatch(
        tx,
        ctx,
        {
          medicineId: item.medicineId,
          purchaseInvoiceItemId: item.id,
          source: "PURCHASE",
          batchNo: item.batchNo,
          expiryDate: item.expiryDate,
          receivedQty: item.baseQty,
          unitCost: baseUnitCost(item.lineTotal, item.baseQty),
        },
        "PURCHASE_IN",
        { type: "PURCHASE_INVOICE", id, lineId: item.id },
      );
    }
    await tx
      .update(purchaseInvoices)
      .set({
        status: "POSTED",
        receivedAt: ctx.now,
        postedAt: ctx.now,
        postedBy: ctx.actor.userId,
        version: invoice.version + 1,
        updatedAt: ctx.now,
      })
      .where(eq(purchaseInvoices.id, id));
    const posted = await readInvoice(tx, id);
    await audit(tx, ctx, { action: "purchase.post", entityType: "purchase_invoice", entityId: id, after: posted });
    return posted;
  });
}

/** Faktur terposting hanya bisa dibatalkan selama seluruh isinya masih utuh di rak. */
async function reverseReceipt(tx: Tx, ctx: Context, invoice: Invoice, reason: string) {
  const received = await tx
    .select({ movement: stockMovements })
    .from(stockMovements)
    .innerJoin(inventoryBatches, eq(inventoryBatches.id, stockMovements.batchId))
    .where(
      and(
        eq(stockMovements.referenceType, "PURCHASE_INVOICE"),
        eq(stockMovements.referenceId, invoice.id),
        eq(stockMovements.movementType, "PURCHASE_IN"),
      ),
    );
  const batches = await lockBatches(tx, received.map((row) => row.movement.batchId!));
  if ([...batches.values()].some((batch) => batch.remainingQty !== batch.receivedQty)) {
    throw new AppError("CONFLICT", "Stok dari faktur ini sudah terpakai. Gunakan penyesuaian stok untuk koreksi.");
  }
  for (const { movement } of received) {
    const batch = batches.get(movement.batchId!)!;
    const reference = { type: "PURCHASE_INVOICE", id: invoice.id, lineId: movement.referenceLineId, reason } as const;
    await moveStock(tx, ctx, batch, -movement.quantityDelta, "VOID_REVERSAL", reference, movement.id);
    await tx.update(inventoryBatches).set({ status: "VOIDED" }).where(eq(inventoryBatches.id, batch.id));
  }
}

export async function voidInvoice(ctx: Context, id: string, reason: string) {
  return inTransaction(ctx.db, async (tx) => {
    const invoice = await lockInvoice(tx, id);
    if (invoice.status === "VOIDED") throw new AppError("ALREADY_VOIDED", "Faktur ini sudah dibatalkan.");
    if (invoice.status === "POSTED") {
      requirePermission(ctx, "purchases.void");
      await reverseReceipt(tx, ctx, invoice, reason);
    }
    await tx
      .update(purchaseInvoices)
      .set({
        status: "VOIDED",
        voidReason: reason,
        voidedAt: ctx.now,
        voidedBy: ctx.actor.userId,
        version: invoice.version + 1,
        updatedAt: ctx.now,
      })
      .where(eq(purchaseInvoices.id, id));
    await audit(tx, ctx, {
      action: "purchase.void",
      entityType: "purchase_invoice",
      entityId: id,
      before: { status: invoice.status },
      after: { status: "VOIDED" },
      reason,
    });
    return readInvoice(tx, id);
  });
}
