import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { audit } from "../../common/audit.js";
import { requirePermission, type Context } from "../../common/context.js";
import { qtyToNumber } from "../../common/decimal.js";
import { AppError, invalid, notFound, versionConflict } from "../../common/errors.js";
import { runIdempotent, type IdempotencyInput } from "../../common/idempotency.js";
import { nextDocumentNo } from "../../common/numbering.js";
import { inTransaction, type Executor, type Tx } from "../../db/client.js";
import {
  auditLogs,
  purchaseInvoiceItems,
  purchaseInvoices,
  purchaseOrderAttachments,
  purchaseOrderDocuments,
  purchaseOrderItems,
  purchaseOrders,
  suppliers,
  users,
} from "../../db/schema/index.js";
import { contains, iso, pageOf, totalRows } from "../../db/sql.js";
import { label, ORDER_STATUS, ORDER_TYPE } from "../exports/labels.js";
import {
  assertActive,
  convertToBase,
  lookupMedicines,
  type MedicineInfo,
  type OrderType,
} from "../medicines/medicines.lookup.js";
import { activeSettings } from "../pharmacy-settings/pharmacy-settings.service.js";
import { activeSupplier } from "../suppliers/suppliers.lookup.js";
import { buildLetter, letterContent, type LetterContent } from "./order-letter.js";
import type { CreateOrderInput, ListOrdersQuery, UpdateOrderInput } from "./purchase-orders.schemas.js";

export type Order = typeof purchaseOrders.$inferSelect;
type Status = Order["status"];
type NewItem = Omit<typeof purchaseOrderItems.$inferInsert, "purchaseOrderId">;

const NUMBERS = {
  REGULAR: ["order_regular_no_seq", "SP-REG"],
  PSYCHOTROPIC: ["order_psychotropic_no_seq", "SP-PSI"],
  OOT: ["order_oot_no_seq", "SP-OOT"],
  PRECURSOR: ["order_precursor_no_seq", "SP-PRE"],
} as const satisfies Record<OrderType, readonly [string, string]>;

const EDITABLE: readonly Status[] = ["DRAFT", "RECORDED"];
const AWAITING_APPROVAL: readonly Status[] = ["DRAFT", "IN_REVIEW", "RECORDED"];
const ISSUED: readonly Status[] = ["APPROVED", "VERIFIED", "ORDERED"];

export async function lockOrder(tx: Tx, id: string): Promise<Order> {
  const [order] = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, id)).for("update");
  if (!order) throw notFound("Surat pesanan");
  return order;
}

function assertStatus(order: Order, allowed: readonly Status[], action: string) {
  if (allowed.includes(order.status)) return;
  const status = label(ORDER_STATUS, order.status).toLowerCase();
  throw new AppError("CONFLICT", `Surat ${order.orderNo} berstatus ${status}, jadi tidak bisa ${action}.`);
}

/** Golongan ditetapkan apoteker di data obat; tidak pernah ditebak dari namanya. */
function assertOrderType(medicine: MedicineInfo, type: OrderType) {
  if (medicine.orderType === type) return;
  const details = { medicineId: medicine.id };
  if (!medicine.orderType) {
    throw new AppError("CONFLICT", `${medicine.label} belum punya golongan surat pesanan. Tetapkan dulu di data obat.`, details);
  }
  throw new AppError(
    "CONFLICT",
    `${medicine.label} bergolongan ${label(ORDER_TYPE, medicine.orderType)}, jadi tidak bisa masuk surat ${label(ORDER_TYPE, type)}.`,
    details,
  );
}

async function prepareItems(tx: Tx, type: OrderType, items: CreateOrderInput["items"]): Promise<NewItem[]> {
  const medicines = await lookupMedicines(tx, items.map((item) => item.medicineId));
  for (const medicine of medicines.values()) {
    assertActive(medicine);
    assertOrderType(medicine, type);
  }
  const converted = await convertToBase(tx, items, medicines);
  return items.map((item, index) => {
    const medicine = medicines.get(item.medicineId)!;
    const { unitId, unit, factor, baseQty } = converted[index]!;
    return {
      medicineId: medicine.id,
      medicineNameSnapshot: medicine.label,
      activeSubstanceSnapshot: medicine.genericName,
      dosageFormSnapshot: medicine.dosageForm,
      strengthSnapshot: medicine.strength,
      unitId,
      unitLabelSnapshot: unit,
      baseUnitLabelSnapshot: medicine.unit,
      qty: item.quantity,
      toBaseFactor: factor,
      baseQty,
      notes: item.notes ?? null,
      sortOrder: index,
    };
  });
}

const itemsOf = (db: Executor, orderId: string) =>
  db
    .select()
    .from(purchaseOrderItems)
    .where(eq(purchaseOrderItems.purchaseOrderId, orderId))
    .orderBy(asc(purchaseOrderItems.sortOrder));

async function replaceItems(tx: Tx, orderId: string, items: readonly NewItem[]) {
  await tx.delete(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, orderId));
  await tx.insert(purchaseOrderItems).values(items.map((item) => ({ ...item, purchaseOrderId: orderId })));
}

/** Nama, zat aktif, dan isi kemasan disalin ulang dari data obat sesaat sebelum surat dikunci. */
async function refreshItems(tx: Tx, order: Order) {
  const saved = await itemsOf(tx, order.id);
  const items = saved.map((item) => ({ medicineId: item.medicineId, unitId: item.unitId, quantity: item.qty, notes: item.notes }));
  await replaceItems(tx, order.id, await prepareItems(tx, order.orderType, items));
  return itemsOf(tx, order.id);
}

const nameOf = (column: PgColumn) => sql<string | null>`(select display_name from ${users} where ${users.id} = ${column})`;
const o = purchaseOrders;

function orderDto(order: Order, supplierName: string, extra: Record<string, unknown> = {}) {
  return {
    id: order.id,
    order_no: order.orderNo,
    order_type: order.orderType,
    source: order.source,
    status: order.status,
    supplier_id: order.supplierId,
    supplier_name: supplierName,
    order_date: order.orderDate,
    notes: order.notes,
    revision: order.revision,
    version: order.version,
    approved_at: order.approvedAt,
    ordered_at: order.orderedAt,
    cancel_reason: order.cancelReason,
    cancelled_at: order.cancelledAt,
    created_at: order.createdAt,
    updated_at: order.updatedAt,
    ...extra,
  };
}

const itemDto = (item: typeof purchaseOrderItems.$inferSelect) => ({
  id: item.id,
  medicine_id: item.medicineId,
  medicine_name: item.medicineNameSnapshot,
  active_substance: item.activeSubstanceSnapshot,
  dosage_form: item.dosageFormSnapshot,
  strength: item.strengthSnapshot,
  unit_id: item.unitId,
  unit: item.unitLabelSnapshot,
  qty: qtyToNumber(item.qty),
  to_base_factor: qtyToNumber(item.toBaseFactor),
  base_unit: item.baseUnitLabelSnapshot,
  base_qty: qtyToNumber(item.baseQty),
  received_base_qty: qtyToNumber(item.receivedBaseQty),
  remaining_base_qty: qtyToNumber(item.baseQty - item.receivedBaseQty),
  notes: item.notes,
});

export async function listOrders(ctx: Context, query: ListOrdersQuery) {
  const pattern = query.search ? contains(query.search) : null;
  const rows = await ctx.db
    .select({
      order: o,
      supplierName: suppliers.name,
      createdByName: nameOf(o.createdBy),
      itemCount: sql<number>`(select count(*)::int from ${purchaseOrderItems} where ${purchaseOrderItems.purchaseOrderId} = ${o.id})`,
      total: totalRows,
    })
    .from(o)
    .innerJoin(suppliers, eq(suppliers.id, o.supplierId))
    .where(
      and(
        query.type ? eq(o.orderType, query.type) : undefined,
        query.source ? eq(o.source, query.source) : undefined,
        query.status ? eq(o.status, query.status) : undefined,
        query.receivable ? inArray(o.status, ["ORDERED", "PARTIALLY_RECEIVED"]) : undefined,
        query.supplierId ? eq(o.supplierId, query.supplierId) : undefined,
        query.dateFrom ? sql`${o.orderDate} >= ${query.dateFrom}` : undefined,
        query.dateTo ? sql`${o.orderDate} <= ${query.dateTo}` : undefined,
        pattern
          ? sql`(${o.orderNo} ilike ${pattern} or ${suppliers.name} ilike ${pattern} or exists (
              select 1 from ${purchaseOrderItems} where ${purchaseOrderItems.purchaseOrderId} = ${o.id}
                and ${purchaseOrderItems.medicineNameSnapshot} ilike ${pattern}))`
          : undefined,
      ),
    )
    .orderBy(sql`${o.orderDate} desc`, sql`${o.createdAt} desc`, o.id)
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);
  return pageOf(rows, query, (row) =>
    orderDto(row.order, row.supplierName, { item_count: row.itemCount, created_by_name: row.createdByName }),
  );
}

export async function readOrder(db: Executor, id: string) {
  const [row] = await db
    .select({
      order: o,
      supplierName: suppliers.name,
      created_by_name: nameOf(o.createdBy),
      approved_by_name: nameOf(o.approvedBy),
      ordered_by_name: nameOf(o.orderedBy),
      cancelled_by_name: nameOf(o.cancelledBy),
    })
    .from(o)
    .innerJoin(suppliers, eq(suppliers.id, o.supplierId))
    .where(eq(o.id, id));
  if (!row) throw notFound("Surat pesanan");
  const { order, supplierName, ...names } = row;

  const a = purchaseOrderAttachments;
  const attachments = await db
    .select({
      id: a.id,
      file_name: a.fileName,
      mime_type: a.mimeType,
      size_bytes: a.sizeBytes,
      sha256: a.sha256,
      description: a.description,
      uploaded_at: a.uploadedAt,
      uploaded_by_name: users.displayName,
    })
    .from(a)
    .innerJoin(users, eq(users.id, a.uploadedBy))
    .where(and(eq(a.purchaseOrderId, id), isNull(a.removedAt)))
    .orderBy(asc(a.uploadedAt), asc(a.id));

  const d = purchaseOrderDocuments;
  const revisions = await db
    .select({ revision: d.revision, is_sample: d.isSample, approved_at: d.approvedAt, approved_by_name: users.displayName })
    .from(d)
    .innerJoin(users, eq(users.id, d.approvedBy))
    .where(eq(d.purchaseOrderId, id))
    .orderBy(asc(d.revision));

  const receipts = await db
    .select({ line: purchaseInvoiceItems, invoice: purchaseInvoices })
    .from(purchaseInvoiceItems)
    .innerJoin(purchaseInvoices, eq(purchaseInvoices.id, purchaseInvoiceItems.purchaseInvoiceId))
    .innerJoin(purchaseOrderItems, eq(purchaseOrderItems.id, purchaseInvoiceItems.purchaseOrderItemId))
    .where(eq(purchaseOrderItems.purchaseOrderId, id))
    .orderBy(asc(purchaseInvoices.createdAt), asc(purchaseInvoices.id), asc(purchaseInvoiceItems.sortOrder));

  return orderDto(order, supplierName, {
    ...names,
    items: (await itemsOf(db, id)).map(itemDto),
    attachments,
    revisions,
    receipts: receipts.map(({ line, invoice }) => ({
      invoice_id: invoice.id,
      invoice_no: invoice.invoiceNo,
      supplier_invoice_no: invoice.supplierInvoiceNo,
      purchase_date: invoice.purchaseDate,
      invoice_status: invoice.status,
      order_item_id: line.purchaseOrderItemId,
      medicine_name: line.medicineNameSnapshot,
      qty: qtyToNumber(line.qty),
      unit: line.unitLabelSnapshot,
      base_qty: qtyToNumber(line.baseQty),
    })),
  });
}

function manualNumber(orderNo: string | null | undefined) {
  if (orderNo) return orderNo;
  const message = "Nomor surat wajib diisi sesuai surat aslinya.";
  throw invalid(message, { orderNo: message });
}

function assertHeader(ctx: Context, source: Order["source"], input: Pick<CreateOrderInput, "orderNo" | "orderDate">) {
  if (source === "DIGITAL" && input.orderNo) throw invalid("Nomor surat digital dibuat otomatis oleh server.");
  if (input.orderDate <= ctx.today) return;
  const message = "Tanggal surat tidak boleh di masa depan.";
  throw invalid(message, { orderDate: message });
}

/** Membuat draf digital, atau mencatat surat manual. Keduanya belum disahkan dan tidak menyentuh stok. */
export function createOrder(ctx: Context, input: CreateOrderInput, idempotency: IdempotencyInput) {
  const { source, orderType, orderNo, supplierId, orderDate, notes, items: requested } = input;
  assertHeader(ctx, source, input);
  return runIdempotent(ctx, "purchase_order.create", idempotency, async (tx) => {
    await activeSupplier(tx, supplierId);
    const items = await prepareItems(tx, orderType, requested);
    const [sequence, prefix] = NUMBERS[orderType];
    const [order] = await tx
      .insert(purchaseOrders)
      .values({
        orderNo: source === "DIGITAL" ? await nextDocumentNo(tx, sequence, prefix, ctx.today) : manualNumber(orderNo),
        orderType,
        source,
        status: source === "DIGITAL" ? "DRAFT" : "RECORDED",
        supplierId,
        orderDate,
        notes: notes ?? null,
        createdAt: ctx.now,
        createdBy: ctx.actor.userId,
        updatedAt: ctx.now,
        updatedBy: ctx.actor.userId,
      })
      .returning({ id: purchaseOrders.id });
    const id = order!.id;
    await replaceItems(tx, id, items);
    const created = await readOrder(tx, id);
    await audit(tx, ctx, { action: "purchase_order.create", entityType: "purchase_order", entityId: id, after: created });
    return created;
  });
}

export async function updateOrder(ctx: Context, id: string, input: UpdateOrderInput) {
  const { expectedVersion, orderNo, supplierId, orderDate, notes, items: requested } = input;
  return inTransaction(ctx.db, async (tx) => {
    const order = await lockOrder(tx, id);
    assertStatus(order, EDITABLE, "diubah");
    if (order.version !== expectedVersion) throw versionConflict();
    assertHeader(ctx, order.source, input);
    await activeSupplier(tx, supplierId);
    const before = await readOrder(tx, id);
    const items = await prepareItems(tx, order.orderType, requested);
    await tx
      .update(purchaseOrders)
      .set({
        ...(order.source === "MANUAL" ? { orderNo: manualNumber(orderNo) } : {}),
        supplierId,
        orderDate,
        notes: notes ?? null,
        version: order.version + 1,
        updatedAt: ctx.now,
        updatedBy: ctx.actor.userId,
      })
      .where(eq(purchaseOrders.id, id));
    await replaceItems(tx, id, items);
    const after = await readOrder(tx, id);
    await audit(tx, ctx, { action: "purchase_order.update", entityType: "purchase_order", entityId: id, before, after });
    return after;
  });
}

const stateOf = (order: Pick<Order, "status" | "revision">) => ({ status: order.status, revision: order.revision });

interface Transition {
  action: string;
  expectedVersion: number;
  reason?: string;
  work: (tx: Tx, order: Order) => Promise<Partial<Order>> | Partial<Order>;
}

/** Satu jalur untuk semua perubahan status: baris dikunci, versinya dicocokkan, dan jejaknya dicatat. */
function transition(ctx: Context, id: string, { action, expectedVersion, reason, work }: Transition) {
  return inTransaction(ctx.db, async (tx) => {
    const order = await lockOrder(tx, id);
    if (order.version !== expectedVersion) throw versionConflict();
    const changes = await work(tx, order);
    await tx
      .update(purchaseOrders)
      .set({ ...changes, version: order.version + 1, updatedAt: ctx.now, updatedBy: ctx.actor.userId })
      .where(eq(purchaseOrders.id, id));
    await audit(tx, ctx, {
      action: `purchase_order.${action}`,
      entityType: "purchase_order",
      entityId: id,
      before: stateOf(order),
      after: stateOf({ ...order, ...changes }),
      reason: reason ?? null,
    });
    return readOrder(tx, id);
  });
}

/** Surat psikotropika, OOT, dan prekursor wajib memiliki alamat PBF. */
function assertComplete(content: LetterContent) {
  if (content.order.order_type === "REGULAR") return;
  if (!content.supplier.address) throw new AppError("CONFLICT", `Lengkapi alamat ${content.supplier.name} di data supplier dulu.`);
}

async function currentContent(tx: Executor, order: Order) {
  const [supplier] = await tx.select().from(suppliers).where(eq(suppliers.id, order.supplierId));
  const settings = await activeSettings(tx);
  return { settings, content: letterContent({ settings, supplier: supplier!, order, items: await itemsOf(tx, order.id) }) };
}

export const submitOrder = (ctx: Context, id: string, expectedVersion: number) =>
  transition(ctx, id, {
    action: "submit",
    expectedVersion,
    work: async (tx, order) => {
      assertStatus(order, ["DRAFT"], "diajukan");
      await activeSupplier(tx, order.supplierId);
      await refreshItems(tx, order);
      assertComplete((await currentContent(tx, order)).content);
      return { status: "IN_REVIEW" };
    },
  });

export const returnOrder = (ctx: Context, id: string, expectedVersion: number, reason: string) =>
  transition(ctx, id, {
    action: "return",
    expectedVersion,
    reason,
    work: (_tx, order) => {
      assertStatus(order, ["IN_REVIEW"], "dikembalikan ke draf");
      return { status: "DRAFT" };
    },
  });

/** Pengesahan surat digital, atau verifikasi catatan terhadap foto atau PDF surat manual. */
export const approveOrder = (ctx: Context, id: string, expectedVersion: number) =>
  transition(ctx, id, {
    action: "approve",
    expectedVersion,
    work: async (tx, order) => {
      const isManual = order.source === "MANUAL";
      assertStatus(order, [isManual ? "RECORDED" : "IN_REVIEW"], isManual ? "diverifikasi" : "disahkan");
      await activeSupplier(tx, order.supplierId);
      if (isManual) {
        const a = purchaseOrderAttachments;
        const original = await tx.$count(a, and(eq(a.purchaseOrderId, id), isNull(a.removedAt)));
        if (original === 0) throw new AppError("CONFLICT", "Unggah foto atau PDF surat aslinya sebelum memverifikasi.");
        await refreshItems(tx, order);
      } else {
        const medicines = await lookupMedicines(tx, (await itemsOf(tx, id)).map((item) => item.medicineId));
        for (const medicine of medicines.values()) {
          assertActive(medicine);
          assertOrderType(medicine, order.orderType);
        }
      }
      const { settings, content } = await currentContent(tx, order);
      if (!isManual) assertComplete(content);
      await tx.insert(purchaseOrderDocuments).values({
        purchaseOrderId: id,
        revision: order.revision,
        contentJson: content,
        isSample: !isManual && !settings.orderLettersVerifiedAt,
        approvedAt: ctx.now,
        approvedBy: ctx.actor.userId,
      });
      return { status: isManual ? "VERIFIED" : "APPROVED", approvedAt: ctx.now, approvedBy: ctx.actor.userId };
    },
  });

export const markOrdered = (ctx: Context, id: string, expectedVersion: number) =>
  transition(ctx, id, {
    action: "order",
    expectedVersion,
    work: async (tx, order) => {
      assertStatus(order, ["DRAFT", "RECORDED", "APPROVED", "VERIFIED"], "ditandai sudah dipesan");
      if (order.status === "DRAFT" || order.status === "RECORDED") {
        const isManual = order.source === "MANUAL";
        await activeSupplier(tx, order.supplierId);
        if (isManual) {
          await refreshItems(tx, order);
        } else {
          await refreshItems(tx, order);
          const medicines = await lookupMedicines(tx, (await itemsOf(tx, id)).map((item) => item.medicineId));
          for (const medicine of medicines.values()) {
            assertActive(medicine);
            assertOrderType(medicine, order.orderType);
          }
        }
        const { settings, content } = await currentContent(tx, order);
        if (!isManual) assertComplete(content);
        await tx.insert(purchaseOrderDocuments).values({
          purchaseOrderId: id,
          revision: order.revision,
          contentJson: content,
          isSample: !isManual && !settings.orderLettersVerifiedAt,
          approvedAt: ctx.now,
          approvedBy: ctx.actor.userId,
        });
        return {
          status: "ORDERED",
          approvedAt: ctx.now,
          approvedBy: ctx.actor.userId,
          orderedAt: ctx.now,
          orderedBy: ctx.actor.userId,
        };
      }
      return { status: "ORDERED", orderedAt: ctx.now, orderedBy: ctx.actor.userId };
    },
  });

/** Faktur yang barisnya ditautkan ke surat ini. Kunci pada surat mencegah tautan baru selama pemeriksaan. */
async function linkedInvoice(tx: Tx, orderId: string, options: { includeVoided: boolean }) {
  const [invoice] = await tx
    .select({ no: purchaseInvoices.invoiceNo })
    .from(purchaseInvoiceItems)
    .innerJoin(purchaseInvoices, eq(purchaseInvoices.id, purchaseInvoiceItems.purchaseInvoiceId))
    .innerJoin(purchaseOrderItems, eq(purchaseOrderItems.id, purchaseInvoiceItems.purchaseOrderItemId))
    .where(
      and(
        eq(purchaseOrderItems.purchaseOrderId, orderId),
        options.includeVoided ? undefined : ne(purchaseInvoices.status, "VOIDED"),
      ),
    )
    .limit(1);
  return invoice?.no;
}

/** Membuka lagi surat yang sudah disahkan. Isi revisi sebelumnya tetap tersimpan di purchase_order_documents. */
export const reviseOrder = (ctx: Context, id: string, expectedVersion: number, reason: string) =>
  transition(ctx, id, {
    action: "revise",
    expectedVersion,
    reason,
    work: async (tx, order) => {
      assertStatus(order, ISSUED, "direvisi");
      const invoiceNo = await linkedInvoice(tx, id, { includeVoided: true });
      if (invoiceNo) {
        throw new AppError("CONFLICT", `Surat ini sudah ditautkan ke faktur ${invoiceNo}, jadi tidak bisa direvisi. Buat surat baru.`);
      }
      return {
        status: order.source === "DIGITAL" ? "DRAFT" : "RECORDED",
        revision: order.revision + 1,
        approvedAt: null,
        approvedBy: null,
        orderedAt: null,
        orderedBy: null,
      };
    },
  });

export const cancelOrder = (ctx: Context, id: string, expectedVersion: number, reason: string) =>
  transition(ctx, id, {
    action: "cancel",
    expectedVersion,
    reason,
    work: async (tx, order) => {
      assertStatus(order, [...AWAITING_APPROVAL, ...ISSUED], "dibatalkan");
      if (order.revision > 0 || !AWAITING_APPROVAL.includes(order.status)) requirePermission(ctx, "purchase_orders.approve");
      const invoiceNo = await linkedInvoice(tx, id, { includeVoided: false });
      if (invoiceNo) {
        throw new AppError("CONFLICT", `Surat ini ditautkan ke faktur ${invoiceNo}. Lepaskan tautannya atau batalkan fakturnya dulu.`);
      }
      return { status: "CANCELLED", cancelReason: reason, cancelledAt: ctx.now, cancelledBy: ctx.actor.userId };
    },
  });

/** Jejak satu surat untuk pembacanya; isi lengkap perubahan tetap hanya di jejak audit. */
export async function orderHistory(ctx: Context, id: string) {
  const detail = (key: string) => sql<string | null>`${auditLogs.afterJson} ->> ${key}`;
  const rows = await ctx.db
    .select({
      id: auditLogs.id,
      created_at: iso(auditLogs.createdAt),
      action: auditLogs.action,
      actor_name: users.displayName,
      reason: auditLogs.reason,
      status: detail("status"),
      revision: detail("revision"),
      invoice_no: detail("invoice_no"),
      file_name: detail("file_name"),
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorUserId))
    .where(and(eq(auditLogs.entityType, "purchase_order"), eq(auditLogs.entityId, id)))
    .orderBy(asc(auditLogs.createdAt), asc(auditLogs.id));
  if (rows.length === 0) throw notFound("Surat pesanan");
  return rows.map((row) => ({ ...row, revision: row.revision === null ? null : Number(row.revision) }));
}

/** Surat digital siap cetak: isi tersimpan bila sudah disahkan, atau isi saat ini bertanda DRAFT. */
export async function orderLetter(ctx: Context, id: string, revision?: number) {
  const [order] = await ctx.db.select().from(purchaseOrders).where(eq(purchaseOrders.id, id));
  if (!order) throw notFound("Surat pesanan");
  if (order.source === "MANUAL") throw new AppError("CONFLICT", "Surat manual tidak dicetak dari aplikasi. Buka lampirannya.");

  const wanted = revision ?? order.revision;
  const d = purchaseOrderDocuments;
  const [document] = await ctx.db.select().from(d).where(and(eq(d.purchaseOrderId, id), eq(d.revision, wanted)));
  const isCancelled = order.status === "CANCELLED";
  if (document) {
    const state = wanted < order.revision ? "SUPERSEDED" : isCancelled ? "CANCELLED" : document.isSample ? "SAMPLE" : "FINAL";
    return buildLetter(document.contentJson as LetterContent, state);
  }
  if (wanted !== order.revision) throw notFound(`Revisi ${wanted}`);
  return buildLetter((await currentContent(ctx.db, order)).content, isCancelled ? "CANCELLED" : "DRAFT");
}
