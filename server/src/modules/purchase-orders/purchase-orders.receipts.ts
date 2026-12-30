import { asc, eq, inArray, sql } from "drizzle-orm";
import { audit } from "../../common/audit.js";
import type { Context } from "../../common/context.js";
import { qtyLabel } from "../../common/decimal.js";
import { AppError, invalid, notFound } from "../../common/errors.js";
import type { Tx } from "../../db/client.js";
import { purchaseOrderItems, purchaseOrders } from "../../db/schema/index.js";
import { label, ORDER_STATUS } from "../exports/labels.js";

type Order = typeof purchaseOrders.$inferSelect;
type OrderItem = typeof purchaseOrderItems.$inferSelect;

/** Baris faktur; tanpa `purchaseOrderItemId` berarti tidak ditautkan ke surat mana pun. */
export interface ReceiptLine {
  purchaseOrderItemId?: string | null | undefined;
  medicineId: string;
  medicineNameSnapshot: string;
  baseQty: bigint;
}

export interface LockedOrders {
  orders: Map<string, Order>;
  items: Map<string, OrderItem>;
}

/**
 * Mengunci surat pesanan yang dirujuk baris faktur. "share" cukup selama faktur masih draf: surat tidak bisa dibatalkan
 * atau direvisi di tengah penautan. "update" dipakai saat jumlah diterima akan berubah.
 * Urutan kunci di semua transaksi: faktur, surat menurut id, lalu batch.
 */
export async function lockOrders(
  tx: Tx,
  itemIds: readonly (string | null | undefined)[],
  mode: "share" | "update",
): Promise<LockedOrders> {
  const ids = [...new Set(itemIds.filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return { orders: new Map(), items: new Map() };
  const parents = tx
    .select({ id: purchaseOrderItems.purchaseOrderId })
    .from(purchaseOrderItems)
    .where(inArray(purchaseOrderItems.id, ids));
  const orders = await tx
    .select()
    .from(purchaseOrders)
    .where(inArray(purchaseOrders.id, parents))
    .orderBy(asc(purchaseOrders.id))
    .for(mode);
  const items = await tx.select().from(purchaseOrderItems).where(inArray(purchaseOrderItems.id, ids));
  return { orders: new Map(orders.map((order) => [order.id, order])), items: new Map(items.map((item) => [item.id, item])) };
}

const linkedQty = (lines: readonly ReceiptLine[]) => {
  const totals = new Map<string, bigint>();
  for (const { purchaseOrderItemId: id, baseQty } of lines) if (id) totals.set(id, (totals.get(id) ?? 0n) + baseQty);
  return totals;
};

/** PBF dan obatnya harus sama, suratnya masih menunggu barang, dan jumlahnya tidak melebihi sisa pesanan. */
export function assertReceivable({ orders, items }: LockedOrders, supplierId: string | null | undefined, lines: readonly ReceiptLine[]) {
  const orderOf = (item: OrderItem) => orders.get(item.purchaseOrderId)!;
  for (const line of lines) {
    if (!line.purchaseOrderItemId) continue;
    const item = items.get(line.purchaseOrderItemId);
    if (!item) throw notFound("Baris surat pesanan");
    const { orderNo, status, supplierId: orderedFrom } = orderOf(item);
    if (orderedFrom !== supplierId) throw invalid(`Surat ${orderNo} ditujukan ke PBF lain. Samakan supplier di faktur ini.`);
    if (item.medicineId !== line.medicineId) {
      throw invalid(`${line.medicineNameSnapshot} tidak sama dengan ${item.medicineNameSnapshot} di surat ${orderNo}.`);
    }
    if (status !== "ORDERED" && status !== "PARTIALLY_RECEIVED") {
      const state = label(ORDER_STATUS, status).toLowerCase();
      throw new AppError("CONFLICT", `Surat ${orderNo} berstatus ${state}, jadi tidak sedang menunggu barang.`);
    }
  }
  for (const [id, qty] of linkedQty(lines)) {
    const item = items.get(id)!;
    const remaining = item.baseQty - item.receivedBaseQty;
    if (qty <= remaining) continue;
    const unit = item.baseUnitLabelSnapshot;
    throw new AppError(
      "CONFLICT",
      `${item.medicineNameSnapshot}: sisa pesanan di surat ${orderOf(item).orderNo} tinggal ${qtyLabel(remaining)} ${unit}, faktur ini memuat ${qtyLabel(qty)} ${unit}. Catat kelebihannya di baris terpisah tanpa tautan.`,
    );
  }
}

/**
 * Menambah (1n) atau mengembalikan (-1n) jumlah diterima, lalu menghitung ulang status suratnya.
 * Dipanggil di transaksi yang sama dengan posting atau pembatalan faktur; stok tidak disentuh di sini.
 */
export async function applyReceipt(
  tx: Tx,
  ctx: Context,
  { orders, items }: LockedOrders,
  lines: readonly ReceiptLine[],
  direction: 1n | -1n,
  invoiceNo: string,
) {
  const totals = linkedQty(lines);
  const changed = new Set<string>();
  for (const [id, qty] of totals) {
    const { receivedBaseQty } = purchaseOrderItems;
    await tx
      .update(purchaseOrderItems)
      .set({ receivedBaseQty: sql`${receivedBaseQty} + ${sql.param(direction * qty, receivedBaseQty)}` })
      .where(eq(purchaseOrderItems.id, id));
    changed.add(items.get(id)!.purchaseOrderId);
  }
  for (const orderId of changed) {
    const order = orders.get(orderId)!;
    const rows = await tx.select().from(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, orderId));
    const isComplete = rows.every((row) => row.receivedBaseQty === row.baseQty);
    const isUntouched = rows.every((row) => row.receivedBaseQty === 0n);
    const status = isComplete ? "RECEIVED" : isUntouched ? "ORDERED" : "PARTIALLY_RECEIVED";
    await tx
      .update(purchaseOrders)
      .set({ status, version: order.version + 1, updatedAt: ctx.now, updatedBy: ctx.actor.userId })
      .where(eq(purchaseOrders.id, orderId));
    await audit(tx, ctx, {
      action: direction === 1n ? "purchase_order.receive" : "purchase_order.unreceive",
      entityType: "purchase_order",
      entityId: orderId,
      before: { status: order.status },
      after: { status, invoice_no: invoiceNo },
    });
  }
}
