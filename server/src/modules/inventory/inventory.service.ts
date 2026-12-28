import { eq } from "drizzle-orm";
import { audit } from "../../common/audit.js";
import { can, type Context } from "../../common/context.js";
import { daysBetween } from "../../common/dates.js";
import { moneyToNumber, qtyFromDb, qtyLabel, qtyToNumber } from "../../common/decimal.js";
import { AppError, notFound } from "../../common/errors.js";
import { runIdempotent, type IdempotencyInput } from "../../common/idempotency.js";
import { nextDocumentNo } from "../../common/numbering.js";
import { inTransaction, type Executor, type Tx } from "../../db/client.js";
import { inventoryAdjustmentItems, inventoryAdjustments, inventoryBatches } from "../../db/schema/index.js";
import { pageOf } from "../../db/sql.js";
import { assertActive, assertPrecision, lookupMedicines, medicineLabel } from "../medicines/medicines.lookup.js";
import * as repository from "./inventory.repository.js";
import type {
  BatchesQuery,
  CreateAdjustmentInput,
  ListAdjustmentsQuery,
  MovementsQuery,
  StockQuery,
  UpdateBatchInput,
} from "./inventory.schemas.js";
import { lockBatches, moveStock, receiveBatch } from "./stock.service.js";

const qty = (text: string) => qtyToNumber(qtyFromDb(text));
const money = (text: string) => moneyToNumber(BigInt(text));
const canSeeCost = (ctx: Context) => can(ctx, "purchases.read") || can(ctx, "pricing.read");
const canSeeExpired = (ctx: Context) => can(ctx, "inventory.expired.read");

function assertExpiredAllowed(ctx: Context, requested: boolean) {
  if (requested && !canSeeExpired(ctx)) {
    throw new AppError("FORBIDDEN", "Anda tidak memiliki izin melihat stok kedaluwarsa.");
  }
}

export async function listStock(ctx: Context, query: StockQuery) {
  assertExpiredAllowed(ctx, query.availability === "EXPIRED" || query.expiry === "EXPIRED");
  const rows = await repository.listStock(ctx.db, ctx.today, query);
  return pageOf(rows, query, (row) => ({
    medicine_id: row.medicine_id,
    sku: row.sku,
    medicine_name: medicineLabel(row.name, row.strength),
    category_name: row.category_name,
    unit: row.unit,
    min_stock: qty(row.min_stock),
    stock_qty: qty(row.available_qty),
    expiring_qty: qty(row.expiring_qty),
    quarantined_qty: qty(row.quarantined_qty),
    nearest_expiry: row.nearest_expiry,
    batch_count: row.batch_count,
    ...(canSeeExpired(ctx) ? { expired_qty: qty(row.expired_qty) } : {}),
    ...(canSeeCost(ctx) ? { stock_value: money(row.stock_value), expired_value: money(row.expired_value) } : {}),
  }));
}

const batchDto = (ctx: Context, row: repository.BatchRow) => ({
  id: row.id,
  medicine_id: row.medicine_id,
  medicine_name: medicineLabel(row.medicine_name, row.strength),
  unit: row.unit,
  batch_no: row.batch_no,
  expiry_date: row.expiry_date,
  days_to_expiry: row.expiry_date === null ? null : daysBetween(ctx.today, row.expiry_date),
  received_qty: qty(row.received_qty),
  remaining_qty: qty(row.remaining_qty),
  status: row.status,
  source: row.source,
  purchase_invoice_id: row.purchase_invoice_id,
  purchase_invoice_no: row.purchase_invoice_no,
  supplier_name: row.supplier_name,
  created_at: row.created_at,
  ...(canSeeCost(ctx) ? { unit_cost: money(row.unit_cost) } : {}),
});

export async function listBatches(ctx: Context, query: BatchesQuery) {
  assertExpiredAllowed(ctx, query.status === "EXPIRED");
  const rows = await repository.listBatches(ctx.db, ctx.today, query, canSeeExpired(ctx));
  return pageOf(rows, query, (row) => batchDto(ctx, row));
}

async function readBatch(ctx: Context, db: Executor, id: string) {
  const row = await repository.findBatch(db, ctx.today, id);
  if (!row) throw notFound("Batch");
  return batchDto(ctx, row);
}

/** Koreksi label batch atau karantina. Jumlah stok hanya bisa berubah lewat penyesuaian. */
export async function updateBatch(ctx: Context, id: string, input: UpdateBatchInput) {
  const { reason, ...changes } = input;
  return inTransaction(ctx.db, async (tx) => {
    const batch = (await lockBatches(tx, [id])).get(id);
    if (!batch) throw notFound("Batch");
    if (batch.status === "VOIDED") throw new AppError("CONFLICT", "Batch ini berasal dari faktur yang sudah dibatalkan.");
    const before = await readBatch(ctx, tx, id);
    await tx.update(inventoryBatches).set({ ...changes, updatedAt: ctx.now }).where(eq(inventoryBatches.id, id));
    const after = await readBatch(ctx, tx, id);
    await audit(tx, ctx, { action: "inventory.batch.update", entityType: "inventory_batch", entityId: id, before, after, reason });
    return after;
  });
}

export async function listMovements(ctx: Context, query: MovementsQuery) {
  const rows = await repository.listMovements(ctx.db, query);
  return pageOf(rows, query, (row) => ({
    id: row.id,
    created_at: row.created_at,
    medicine_id: row.medicine_id,
    medicine_name: medicineLabel(row.medicine_name, row.strength),
    unit: row.unit,
    batch_id: row.batch_id,
    batch_no: row.batch_no,
    expiry_date: row.expiry_date,
    movement_type: row.movement_type,
    quantity_delta: qty(row.quantity_delta),
    reference_type: row.reference_type,
    reference_id: row.reference_id,
    reference_no: row.reference_no,
    reversal_of_id: row.reversal_of_id,
    reason: row.reason,
    actor_name: row.actor_name,
    ...(canSeeCost(ctx) ? { unit_cost_snapshot: money(row.unit_cost_snapshot) } : {}),
  }));
}

export async function reconciliation(ctx: Context) {
  const { mismatches, batches, movements, orphans } = await repository.reconcile(ctx.db);
  return {
    is_balanced: mismatches.length === 0 && orphans === 0,
    checked_batches: batches,
    checked_movements: movements,
    movements_without_batch: orphans,
    mismatches: mismatches.map((row) => ({
      ...row,
      remaining_qty: qty(row.remaining_qty),
      ledger_qty: qty(row.ledger_qty),
    })),
  };
}

const adjustmentDto = (row: repository.AdjustmentRow) => ({
  id: row.id,
  adjustment_no: row.adjustment_no,
  type: row.adjustment_type,
  status: row.status,
  reason: row.reason,
  item_count: row.item_count,
  created_by_name: row.created_by_name,
  created_at: row.created_at,
  posted_by_name: row.posted_by_name,
  posted_at: row.posted_at,
});

export async function listAdjustments(ctx: Context, query: ListAdjustmentsQuery) {
  return pageOf(await repository.listAdjustments(ctx.db, query), query, adjustmentDto);
}

export async function readAdjustment(ctx: Context, db: Executor, id: string) {
  const row = await repository.findAdjustment(db, id);
  if (!row) throw notFound("Penyesuaian stok");
  const items = await repository.listAdjustmentItems(db, id);
  return {
    ...adjustmentDto(row),
    items: items.map((item) => ({
      id: item.id,
      medicine_id: item.medicine_id,
      medicine_name: medicineLabel(item.medicine_name, item.strength),
      unit: item.unit,
      batch_id: item.batch_id,
      batch_no: item.batch_no,
      expiry_date: item.expiry_date,
      system_qty: qty(item.system_qty),
      counted_qty: qty(item.counted_qty),
      delta_qty: qty(item.delta_qty),
      ...(canSeeCost(ctx) ? { unit_cost: money(item.unit_cost) } : {}),
    })),
  };
}

type AdjustmentItem = Omit<typeof inventoryAdjustmentItems.$inferInsert, "adjustmentId">;

/** Mencatat jumlah menurut sistem saat ini di samping hasil hitung fisik. */
async function prepareCount(tx: Tx, items: CreateAdjustmentInput["items"]): Promise<AdjustmentItem[]> {
  const batches = await lockBatches(tx, items.flatMap((item) => ("batchId" in item ? [item.batchId] : [])));
  const medicineOf = (item: (typeof items)[number]) => {
    if ("medicineId" in item) return item.medicineId;
    const batch = batches.get(item.batchId);
    if (!batch) throw notFound("Batch");
    if (batch.status === "VOIDED") throw new AppError("CONFLICT", "Batch dari faktur yang dibatalkan tidak bisa disesuaikan.");
    return batch.medicineId;
  };
  const medicines = await lookupMedicines(tx, items.map(medicineOf));

  return items.map((item) => {
    const medicine = medicines.get(medicineOf(item))!;
    assertPrecision(item.countedQty, medicine.unitPrecision, medicine.label, medicine.unit);
    if ("batchId" in item) {
      const systemQty = batches.get(item.batchId)!.remainingQty;
      return {
        medicineId: medicine.id,
        batchId: item.batchId,
        systemQty,
        countedQty: item.countedQty,
        deltaQty: item.countedQty - systemQty,
      };
    }
    assertActive(medicine);
    return {
      medicineId: medicine.id,
      systemQty: 0n,
      countedQty: item.countedQty,
      deltaQty: item.countedQty,
      newBatchNo: item.batchNo ?? null,
      newExpiryDate: item.expiryDate ?? null,
      newUnitCost: item.unitCost,
    };
  });
}

export async function createAdjustment(ctx: Context, input: CreateAdjustmentInput) {
  return inTransaction(ctx.db, async (tx) => {
    const items = await prepareCount(tx, input.items);
    const [adjustment] = await tx
      .insert(inventoryAdjustments)
      .values({
        adjustmentNo: await nextDocumentNo(tx, "adjustment_no_seq", "SO", ctx.today),
        adjustmentType: input.type,
        reason: input.reason,
        createdBy: ctx.actor.userId,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      })
      .returning({ id: inventoryAdjustments.id });
    const id = adjustment!.id;
    await tx.insert(inventoryAdjustmentItems).values(items.map((item) => ({ ...item, adjustmentId: id })));
    const created = await readAdjustment(ctx, tx, id);
    await audit(tx, ctx, {
      action: "inventory.adjustment.create",
      entityType: "inventory_adjustment",
      entityId: id,
      after: created,
      reason: input.reason,
    });
    return created;
  });
}

async function lockDraft(tx: Tx, id: string) {
  const [adjustment] = await tx.select().from(inventoryAdjustments).where(eq(inventoryAdjustments.id, id)).for("update");
  if (!adjustment) throw notFound("Penyesuaian stok");
  if (adjustment.status !== "DRAFT") {
    const state = adjustment.status === "POSTED" ? "diposting" : "dibatalkan";
    throw new AppError("CONFLICT", `Penyesuaian ${adjustment.adjustmentNo} sudah ${state}.`);
  }
  return adjustment;
}

export function postAdjustment(ctx: Context, id: string, idempotency: IdempotencyInput) {
  return runIdempotent(ctx, "adjustment.post", idempotency, async (tx) => {
    const adjustment = await lockDraft(tx, id);
    const items = await tx.select().from(inventoryAdjustmentItems).where(eq(inventoryAdjustmentItems.adjustmentId, id));
    const batches = await lockBatches(tx, items.flatMap((item) => (item.batchId ? [item.batchId] : [])));
    const isOpening = adjustment.adjustmentType === "OPENING_BALANCE";
    const source = isOpening ? "OPENING_BALANCE" : "ADJUSTMENT";
    const incoming = isOpening ? "OPENING_BALANCE" : "ADJUSTMENT_IN";

    for (const item of items) {
      const reference = { type: "ADJUSTMENT", id, lineId: item.id, reason: adjustment.reason } as const;
      if (!item.batchId) {
        const fresh = {
          medicineId: item.medicineId,
          source,
          batchNo: item.newBatchNo,
          expiryDate: item.newExpiryDate,
          receivedQty: item.countedQty,
          unitCost: item.newUnitCost!,
        } as const;
        await receiveBatch(tx, ctx, fresh, incoming, reference);
        continue;
      }
      const batch = batches.get(item.batchId)!;
      // Hasil hitung hanya sah terhadap saldo yang dilihat penghitung; penjualan di antaranya membuatnya usang.
      if (batch.status === "VOIDED" || batch.remainingQty !== item.systemQty) {
        throw new AppError(
          "CONFLICT",
          `Stok batch ${batch.batchNo ?? "tanpa nomor"} berubah sejak dihitung (dari ${qtyLabel(item.systemQty)} menjadi ${qtyLabel(batch.remainingQty)}). Hitung ulang lalu buat penyesuaian baru.`,
        );
      }
      if (item.deltaQty === 0n) continue;
      if (item.deltaQty < 0n) {
        await moveStock(tx, ctx, batch, item.deltaQty, "ADJUSTMENT_OUT", reference);
      } else if (batch.remainingQty + item.deltaQty <= batch.receivedQty) {
        await moveStock(tx, ctx, batch, item.deltaQty, "ADJUSTMENT_IN", reference);
      } else {
        // Sisa tidak boleh melebihi jumlah yang pernah diterima batch, jadi kelebihannya menjadi batch tersendiri.
        const surplus = {
          medicineId: batch.medicineId,
          source: "ADJUSTMENT",
          sourceBatchId: batch.id,
          batchNo: batch.batchNo,
          expiryDate: batch.expiryDate,
          receivedQty: item.deltaQty,
          unitCost: batch.unitCost,
        } as const;
        await receiveBatch(tx, ctx, surplus, "ADJUSTMENT_IN", reference);
      }
    }

    await tx
      .update(inventoryAdjustments)
      .set({ status: "POSTED", postedBy: ctx.actor.userId, postedAt: ctx.now, updatedAt: ctx.now })
      .where(eq(inventoryAdjustments.id, id));
    const posted = await readAdjustment(ctx, tx, id);
    await audit(tx, ctx, {
      action: "inventory.adjustment.post",
      entityType: "inventory_adjustment",
      entityId: id,
      after: posted,
      reason: adjustment.reason,
    });
    return posted;
  });
}

export async function cancelAdjustment(ctx: Context, id: string) {
  return inTransaction(ctx.db, async (tx) => {
    await lockDraft(tx, id);
    await tx
      .update(inventoryAdjustments)
      .set({ status: "CANCELLED", updatedAt: ctx.now })
      .where(eq(inventoryAdjustments.id, id));
    await audit(tx, ctx, { action: "inventory.adjustment.cancel", entityType: "inventory_adjustment", entityId: id });
    return readAdjustment(ctx, tx, id);
  });
}
