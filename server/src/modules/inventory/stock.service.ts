import { and, asc, eq, gt, gte, inArray, isNull, or, sql } from "drizzle-orm";
import type { Context } from "../../common/context.js";
import { divideRoundHalfUp, multiplyQtyPrice, qtyLabel, sum } from "../../common/decimal.js";
import { AppError } from "../../common/errors.js";
import type { Tx } from "../../db/client.js";
import { inventoryBatches, stockMovements } from "../../db/schema/index.js";
import type { MedicineInfo } from "../medicines/medicines.lookup.js";
import { allocateFefo, type Allocation, type Shortage, type StockLine } from "./fefo.js";

type Batch = typeof inventoryBatches.$inferSelect;

/** Urutan kunci yang sama di semua transaksi mencegah deadlock (SDD §11.2). */
const LOCK_ORDER = [
  asc(inventoryBatches.medicineId),
  sql`${inventoryBatches.expiryDate} asc nulls last`,
  asc(inventoryBatches.id),
];

/** Mengunci batch menurut id, dalam urutan kunci yang disepakati. */
export async function lockBatches(tx: Tx, ids: readonly string[]): Promise<Map<string, Batch>> {
  if (ids.length === 0) return new Map();
  const rows = await tx
    .select()
    .from(inventoryBatches)
    .where(inArray(inventoryBatches.id, [...new Set(ids)]))
    .orderBy(...LOCK_ORDER)
    .for("update");
  return new Map(rows.map((batch) => [batch.id, batch]));
}

async function throwShortage(tx: Tx, today: string, medicines: Map<string, MedicineInfo>, shortages: Shortage[]) {
  const expired = await tx
    .select({ medicineId: inventoryBatches.medicineId })
    .from(inventoryBatches)
    .where(
      and(
        inArray(inventoryBatches.medicineId, shortages.map((shortage) => shortage.medicineId)),
        gt(inventoryBatches.remainingQty, 0n),
        eq(inventoryBatches.status, "ACTIVE"),
        sql`${inventoryBatches.expiryDate} < ${today}`,
      ),
    );
  const [first] = shortages;
  const medicine = medicines.get(first!.medicineId)!;
  const details = {
    items: shortages.map((shortage) => ({
      medicineId: shortage.medicineId,
      name: medicines.get(shortage.medicineId)!.label,
      requested: qtyLabel(shortage.requested),
      available: qtyLabel(shortage.available),
    })),
  };
  if (first!.available === 0n && expired.some((batch) => batch.medicineId === first!.medicineId)) {
    throw new AppError("BATCH_EXPIRED", `Stok ${medicine.label} yang tersisa sudah kedaluwarsa.`, details);
  }
  throw new AppError(
    "INSUFFICIENT_STOCK",
    `Stok ${medicine.label} tidak mencukupi. Tersedia ${qtyLabel(first!.available)}, diminta ${qtyLabel(first!.requested)}.`,
    details,
  );
}

/**
 * Mengunci semua batch yang bisa dipakai lalu membaginya secara FEFO. Belum mengubah apa pun.
 * Transaksi lain yang mengincar obat yang sama menunggu di sini sampai transaksi ini selesai.
 */
export async function reserveStock(
  tx: Tx,
  ctx: Context,
  lines: readonly StockLine[],
  medicines: Map<string, MedicineInfo>,
): Promise<Map<string, Allocation[]>> {
  const batches = await tx
    .select()
    .from(inventoryBatches)
    .where(
      and(
        inArray(inventoryBatches.medicineId, [...new Set(lines.map((line) => line.medicineId))]),
        gt(inventoryBatches.remainingQty, 0n),
        eq(inventoryBatches.status, "ACTIVE"),
        or(isNull(inventoryBatches.expiryDate), gte(inventoryBatches.expiryDate, ctx.today)),
      ),
    )
    .orderBy(...LOCK_ORDER)
    .for("update");
  const { allocations, shortages } = allocateFefo(
    lines,
    batches.map((batch) => ({
      id: batch.id,
      medicineId: batch.medicineId,
      remaining: batch.remainingQty,
      unitCost: batch.unitCost,
      expiryDate: batch.expiryDate,
    })),
  );
  if (shortages.length > 0) await throwShortage(tx, ctx.today, medicines, shortages);
  return Map.groupBy(allocations, (allocation) => allocation.lineId);
}

/** Harga pokok satu baris penjualan dari batch yang benar-benar dipakai. */
export function costOf(allocations: readonly Allocation[]) {
  const total = sum(allocations.map((allocation) => multiplyQtyPrice(allocation.qty, allocation.batch.unitCost)));
  const qty = sum(allocations.map((allocation) => allocation.qty));
  return { total, perUnit: divideRoundHalfUp(total * 1000n, qty) };
}

type MovementType = (typeof stockMovements.$inferInsert)["movementType"];

export interface MovementReference {
  type: (typeof stockMovements.$inferInsert)["referenceType"];
  id: string;
  lineId?: string | null;
  reason?: string | null;
}

/** Mengubah sisa batch dan menulis ledger sebagai satu kesatuan. Batch harus sudah dikunci. */
export async function moveStock(
  tx: Tx,
  ctx: Context,
  batch: { id: string; medicineId: string; unitCost: bigint },
  delta: bigint,
  movementType: MovementType,
  reference: MovementReference,
  reversalOfId: string | null = null,
) {
  await tx
    .update(inventoryBatches)
    .set({ remainingQty: sql`${inventoryBatches.remainingQty} + ${sql.param(delta, inventoryBatches.remainingQty)}`, updatedAt: ctx.now })
    .where(eq(inventoryBatches.id, batch.id));
  await tx.insert(stockMovements).values({
    medicineId: batch.medicineId,
    batchId: batch.id,
    movementType,
    quantityDelta: delta,
    unitCostSnapshot: batch.unitCost,
    referenceType: reference.type,
    referenceId: reference.id,
    referenceLineId: reference.lineId ?? null,
    reversalOfId,
    reason: reference.reason ?? null,
    actorUserId: ctx.actor.userId,
    createdAt: ctx.now,
  });
}

/** Batch baru dimulai kosong, lalu diisi lewat ledger, sehingga saldo dan mutasi selalu sepadan. */
export async function receiveBatch(
  tx: Tx,
  ctx: Context,
  batch: Omit<typeof inventoryBatches.$inferInsert, "remainingQty" | "status">,
  movementType: MovementType,
  reference: MovementReference,
  reversalOfId: string | null = null,
): Promise<string> {
  const [created] = await tx
    .insert(inventoryBatches)
    .values({ ...batch, remainingQty: 0n, createdAt: ctx.now, updatedAt: ctx.now })
    .returning({ id: inventoryBatches.id });
  const id = created!.id;
  await moveStock(tx, ctx, { ...batch, id }, batch.receivedQty, movementType, reference, reversalOfId);
  return id;
}

/**
 * Membalik semua pengeluaran stok sebuah penjualan ke batch asalnya. Bila batch asal tidak bisa menampung lagi
 * (sudah dibatalkan, atau isinya sudah dikoreksi naik), stok masuk ke batch pengembalian terpisah.
 */
export async function reverseSaleMovements(tx: Tx, ctx: Context, saleId: string, reason: string) {
  const issued = await tx
    .select()
    .from(stockMovements)
    .where(
      and(
        eq(stockMovements.referenceType, "SALE"),
        eq(stockMovements.referenceId, saleId),
        inArray(stockMovements.movementType, ["SALE_OUT", "DISPENSE_OUT"]),
      ),
    )
    .orderBy(asc(stockMovements.id));
  const batches = await lockBatches(tx, issued.map((movement) => movement.batchId!));

  for (const movement of issued) {
    const batch = batches.get(movement.batchId!)!;
    const qty = -movement.quantityDelta;
    const reference = { type: "SALE", id: saleId, lineId: movement.referenceLineId, reason } as const;
    if (batch.status !== "VOIDED" && batch.remainingQty + qty <= batch.receivedQty) {
      await moveStock(tx, ctx, batch, qty, "VOID_REVERSAL", reference, movement.id);
      batch.remainingQty += qty;
      continue;
    }
    await receiveBatch(
      tx,
      ctx,
      {
        medicineId: batch.medicineId,
        source: "RETURN",
        sourceBatchId: batch.id,
        batchNo: batch.batchNo,
        expiryDate: batch.expiryDate,
        receivedQty: qty,
        unitCost: batch.unitCost,
      },
      "VOID_REVERSAL",
      reference,
      movement.id,
    );
  }
}
