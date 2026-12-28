import { eq } from "drizzle-orm";
import { audit } from "../../common/audit.js";
import { requirePermission, type Context } from "../../common/context.js";
import { AppError, notFound } from "../../common/errors.js";
import { runIdempotent, type IdempotencyInput } from "../../common/idempotency.js";
import type { Tx } from "../../db/client.js";
import {
  dispensingEventItems,
  dispensingEvents,
  prescriptions,
  sales,
  saleVoids,
} from "../../db/schema/index.js";
import { reverseSaleMovements } from "../inventory/stock.service.js";
import { applyDispensed } from "../prescriptions/prescriptions.service.js";
import { readSale } from "./sales.service.js";

/** Mengembalikan kuota resep dan status biaya konsultasi yang ditagih penyerahan ini. */
async function reverseDispensing(tx: Tx, ctx: Context, saleId: string, prescriptionId: string, reason: string) {
  const [prescription] = await tx.select().from(prescriptions).where(eq(prescriptions.id, prescriptionId)).for("update");
  const [event] = await tx.select().from(dispensingEvents).where(eq(dispensingEvents.saleId, saleId)).for("update");
  const items = await tx.select().from(dispensingEventItems).where(eq(dispensingEventItems.dispensingEventId, event!.id));
  await tx
    .update(dispensingEvents)
    .set({ status: "VOIDED", voidReason: reason, voidedAt: ctx.now, voidedBy: ctx.actor.userId })
    .where(eq(dispensingEvents.id, event!.id));
  await applyDispensed(
    ctx,
    tx,
    prescription!,
    new Map(items.map((item) => [item.prescriptionItemId, -item.qtyDispensed])),
    event!.consultationFeeBilled ? { consultationFeeStatus: "REVERSED" } : {},
  );
}

/**
 * Membatalkan satu transaksi seutuhnya: uang, stok, kuota resep, dan biaya konsultasi (SDD §7.7).
 * Catatan asli tidak dihapus; pembaliknya ditambahkan. Urutan kunci: penjualan → resep → batch.
 */
export function voidSale(ctx: Context, id: string, reason: string, idempotency: IdempotencyInput) {
  return runIdempotent(ctx, "sale.void", idempotency, async (tx) => {
    const [sale] = await tx.select().from(sales).where(eq(sales.id, id)).for("update");
    if (!sale) throw notFound("Transaksi");
    if (sale.status === "VOIDED") throw new AppError("ALREADY_VOIDED", `Transaksi ${sale.receiptNo} sudah di-void.`);
    if (sale.prescriptionId) requirePermission(ctx, "dispensing.void");

    const before = await readSale(ctx, tx, id);
    await tx.insert(saleVoids).values({
      saleId: id,
      reason,
      reversedAmount: sale.grandTotal,
      createdBy: ctx.actor.userId,
      createdAt: ctx.now,
    });
    await tx
      .update(sales)
      .set({
        status: "VOIDED",
        paymentStatus: "REVERSED",
        voidReason: reason,
        voidedAt: ctx.now,
        voidedBy: ctx.actor.userId,
        updatedAt: ctx.now,
      })
      .where(eq(sales.id, id));
    if (sale.prescriptionId) await reverseDispensing(tx, ctx, id, sale.prescriptionId, reason);
    await reverseSaleMovements(tx, ctx, id, reason);

    const after = await readSale(ctx, tx, id);
    await audit(tx, ctx, { action: "sale.void", entityType: "sale", entityId: id, before, after, reason });
    return after;
  });
}
