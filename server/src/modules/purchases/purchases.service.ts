import { and, asc, eq, sql, type SQL } from "drizzle-orm";
import { audit } from "../../common/audit.js";
import { requirePermission, type Context } from "../../common/context.js";
import { divideRoundHalfUp, moneyToNumber, multiplyQtyPrice, QTY_ONE, qtyToNumber, sum } from "../../common/decimal.js";
import { AppError, invalid, notFound, versionConflict } from "../../common/errors.js";
import { runIdempotent, type IdempotencyInput } from "../../common/idempotency.js";
import { nextDocumentNo } from "../../common/numbering.js";
import { inTransaction, type Executor, type Tx } from "../../db/client.js";
import {
  inventoryBatches,
  purchaseInvoiceItems,
  purchaseInvoices,
  purchaseOrderItems,
  purchaseOrders,
  stockMovements,
  suppliers,
  users,
} from "../../db/schema/index.js";
import { contains, pageOf, totalRows } from "../../db/sql.js";
import { lockBatches, moveStock, receiveBatch } from "../inventory/stock.service.js";
import { assertActive, convertToBase, lookupMedicines } from "../medicines/medicines.lookup.js";
import { applyReceipt, assertReceivable, lockOrders, type ReceiptLine } from "../purchase-orders/purchase-orders.receipts.js";
import { activeSupplier } from "../suppliers/suppliers.lookup.js";
import type {
  InvoiceFilter,
  InvoiceInput,
  ListInvoicesQuery,
  OrderLinksInput,
  UpdateInvoiceInput,
} from "./purchases.schemas.js";

type Invoice = typeof purchaseInvoices.$inferSelect;
type Item = typeof purchaseInvoiceItems.$inferSelect;
type NewItem = Omit<typeof purchaseInvoiceItems.$inferInsert, "purchaseInvoiceId">;

/** Harga pokok per satuan dasar, setelah diskon baris (DECISIONS B4). */
export const baseUnitCost = (lineTotal: bigint, baseQty: bigint) => divideRoundHalfUp(lineTotal * QTY_ONE, baseQty);

/** Menghitung ulang seluruh baris di server; total kiriman client tidak pernah dipakai. */
async function prepareItems(tx: Tx, items: InvoiceInput["items"]): Promise<NewItem[]> {
  const medicines = await lookupMedicines(tx, items.map((item) => item.medicineId));
  medicines.forEach(assertActive);
  const converted = await convertToBase(tx, items, medicines);

  return items.map((item, index) => {
    const medicine = medicines.get(item.medicineId)!;
    const { unitId, unit, factor, baseQty } = converted[index]!;
    const gross = multiplyQtyPrice(item.quantity, item.unitCost);
    if (item.lineDiscount > gross) throw invalid(`${medicine.label}: diskon melebihi nilai baris.`);
    return {
      medicineId: medicine.id,
      medicineNameSnapshot: medicine.label,
      unitId,
      unitLabelSnapshot: unit,
      qty: item.quantity,
      unitCost: item.unitCost,
      lineDiscount: item.lineDiscount,
      lineTotal: gross - item.lineDiscount,
      toBaseFactor: factor,
      baseQty,
      batchNo: item.batchNo ?? null,
      expiryDate: item.expiryDate ?? null,
      purchaseOrderItemId: item.purchaseOrderItemId ?? null,
      sortOrder: index,
    };
  });
}

function totals(items: readonly NewItem[], discountAmount: bigint) {
  const subtotalCost = sum(items.map((item) => item.lineTotal));
  if (discountAmount > subtotalCost) throw invalid("Diskon faktur melebihi subtotal.");
  return { subtotalCost, discountAmount, grandTotalCost: subtotalCost - discountAmount };
}

const orderItemIds = (lines: readonly ReceiptLine[]) => lines.map((line) => line.purchaseOrderItemId);

/** Tautan pada faktur draf hanya diperiksa. Jumlah diterima di surat pesanan baru berubah saat posting. */
async function assertDraftLinks(tx: Tx, supplierId: string | null | undefined, lines: readonly ReceiptLine[]) {
  if (lines.some((line) => !line.purchaseOrderItemId)) {
    throw invalid("Setiap obat pada faktur wajib berasal dari surat pesanan.");
  }
  const locked = await lockOrders(tx, orderItemIds(lines), "share");
  const orderIds = new Set(lines.map((line) => locked.items.get(line.purchaseOrderItemId!)?.purchaseOrderId).filter(Boolean));
  if (orderIds.size > 1) {
    throw invalid("Satu faktur hanya boleh merujuk ke satu surat pesanan.");
  }
  assertReceivable(locked, supplierId, lines);
}

const itemsOf = (db: Executor, invoiceId: string) =>
  db
    .select()
    .from(purchaseInvoiceItems)
    .where(eq(purchaseInvoiceItems.purchaseInvoiceId, invoiceId))
    .orderBy(asc(purchaseInvoiceItems.sortOrder));

function invoiceDto<Extra extends object>(invoice: Invoice, supplierName: string | null, extra: Extra) {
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

const itemDto = ({ item, order }: { item: Item; order: { id: string; orderNo: string } | null }) => ({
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
  purchase_order_item_id: item.purchaseOrderItemId,
  purchase_order_id: order?.id ?? null,
  purchase_order_no: order?.orderNo ?? null,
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
  const items = await db
    .select({ item: purchaseInvoiceItems, order: { id: purchaseOrders.id, orderNo: purchaseOrders.orderNo } })
    .from(purchaseInvoiceItems)
    .leftJoin(purchaseOrderItems, eq(purchaseOrderItems.id, purchaseInvoiceItems.purchaseOrderItemId))
    .leftJoin(purchaseOrders, eq(purchaseOrders.id, purchaseOrderItems.purchaseOrderId))
    .where(eq(purchaseInvoiceItems.purchaseInvoiceId, id))
    .orderBy(asc(purchaseInvoiceItems.sortOrder));
  return invoiceDto(row.invoice, row.supplierName, { items: items.map(itemDto) });
}

export async function createInvoice(ctx: Context, input: InvoiceInput) {
  const { items: requested, discountAmount, ...header } = input;
  return inTransaction(ctx.db, async (tx) => {
    if (header.supplierId) await activeSupplier(tx, header.supplierId);
    const items = await prepareItems(tx, requested);
    await assertDraftLinks(tx, header.supplierId, items);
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
    if (header.supplierId) await activeSupplier(tx, header.supplierId);
    const items = await prepareItems(tx, requested);
    // Supplier yang tidak dikirim berarti tidak berubah.
    await assertDraftLinks(tx, header.supplierId === undefined ? invoice.supplierId : header.supplierId, items);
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
    const locked = await lockOrders(tx, orderItemIds(items), "update");
    assertReceivable(locked, invoice.supplierId, items);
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
    await applyReceipt(tx, ctx, locked, items, 1n, invoice.invoiceNo);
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
      const items = await itemsOf(tx, id);
      const locked = await lockOrders(tx, orderItemIds(items), "update");
      await reverseReceipt(tx, ctx, invoice, reason);
      await applyReceipt(tx, ctx, locked, items, -1n, invoice.invoiceNo);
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

/**
 * Menautkan faktur yang sudah ada ke surat pesanan. Untuk faktur terposting, yang berubah hanya tautan dan jumlah
 * diterima di surat; batch dan mutasi stok tidak disentuh, jadi barangnya tidak mungkin masuk dua kali.
 */
export async function linkOrders(ctx: Context, id: string, { expectedVersion, links }: OrderLinksInput) {
  return inTransaction(ctx.db, async (tx) => {
    const invoice = await lockInvoice(tx, id);
    if (invoice.status === "VOIDED") throw new AppError("ALREADY_VOIDED", "Faktur ini sudah dibatalkan.");
    if (invoice.version !== expectedVersion) throw versionConflict();
    const before = await itemsOf(tx, id);
    const requested = new Map(links.map((link) => [link.invoiceItemId, link.purchaseOrderItemId]));
    if ([...requested.keys()].some((itemId) => !before.some((item) => item.id === itemId))) throw notFound("Baris faktur");
    const after = before.map((item) => ({
      ...item,
      purchaseOrderItemId: requested.has(item.id) ? requested.get(item.id)! : item.purchaseOrderItemId,
    }));
    const isChanged = (_: Item, index: number) => before[index]!.purchaseOrderItemId !== after[index]!.purchaseOrderItemId;
    const [removed, added] = [before.filter(isChanged), after.filter(isChanged)];
    const previous = await readInvoice(tx, id);
    if (removed.length === 0) return previous;

    if (invoice.status === "POSTED") {
      const ids = orderItemIds([...removed, ...added]);
      await applyReceipt(tx, ctx, await lockOrders(tx, ids, "update"), removed, -1n, invoice.invoiceNo);
      const released = await lockOrders(tx, ids, "update");
      assertReceivable(released, invoice.supplierId, added);
      await applyReceipt(tx, ctx, released, added, 1n, invoice.invoiceNo);
    } else {
      await assertDraftLinks(tx, invoice.supplierId, after);
    }
    for (const item of added) {
      await tx
        .update(purchaseInvoiceItems)
        .set({ purchaseOrderItemId: item.purchaseOrderItemId })
        .where(eq(purchaseInvoiceItems.id, item.id));
    }
    await tx
      .update(purchaseInvoices)
      .set({ version: invoice.version + 1, updatedAt: ctx.now, updatedBy: ctx.actor.userId })
      .where(eq(purchaseInvoices.id, id));
    const current = await readInvoice(tx, id);
    const linksOf = ({ items }: typeof current) =>
      items.map(({ medicine_name, purchase_order_no, purchase_order_item_id }) => ({ medicine_name, purchase_order_no, purchase_order_item_id }));
    await audit(tx, ctx, {
      action: "purchase.link",
      entityType: "purchase_invoice",
      entityId: id,
      before: { links: linksOf(previous) },
      after: { links: linksOf(current) },
    });
    return current;
  });
}
