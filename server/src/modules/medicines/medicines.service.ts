import { and, eq, sql } from "drizzle-orm";
import { audit } from "../../common/audit.js";
import { can, type Context } from "../../common/context.js";
import { moneyToNumber, qtyFromDb, qtyLabel, qtyToNumber, rateFromDb, rateToNumber } from "../../common/decimal.js";
import { AppError, invalid, notFound } from "../../common/errors.js";
import { inTransaction } from "../../db/client.js";
import { medicineCategories, medicines, medicineUnitConversions, units } from "../../db/schema/index.js";
import { pageOf } from "../../db/sql.js";
import { grossMarginPercent } from "../pricing/pricing.calc.js";
import * as repository from "./medicines.repository.js";
import type { CreateMedicineInput, ListMedicinesQuery, UpdateMedicineInput } from "./medicines.schemas.js";

/** Field harga dan stok rinci hanya ditambahkan bila pengguna berhak; dokter tidak menerima harga apa pun. */
export function medicineDto(ctx: Context, row: repository.MedicineRow) {
  const available = qtyFromDb(row.available_qty);
  const minStock = qtyFromDb(row.min_stock);
  const sellingPrice = row.selling_price === null ? null : BigInt(row.selling_price);
  const cost = row.purchase_cost === null ? null : BigInt(row.purchase_cost);
  const priced = sellingPrice !== null && cost !== null;
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    generic_name: row.generic_name,
    brand_name: row.brand_name,
    category_id: row.category_id,
    category_name: row.category_name,
    dosage_form: row.dosage_form,
    strength: row.strength,
    unit_id: row.unit_id,
    unit: row.unit,
    unit_precision: row.unit_precision,
    barcode: row.barcode,
    min_stock: qtyToNumber(minStock),
    purchase_order_type: row.purchase_order_type,
    stock_qty: qtyToNumber(available),
    availability: available > 0n ? "AVAILABLE" : "OUT_OF_STOCK",
    is_low_stock: available > 0n && available <= minStock,
    is_active: row.is_active,
    updated_at: row.updated_at,
    ...(can(ctx, "sales.create") || can(ctx, "pricing.read")
      ? { selling_price: priced ? moneyToNumber(sellingPrice) : null }
      : {}),
    ...(can(ctx, "pricing.read")
      ? {
          purchase_cost: priced ? moneyToNumber(cost) : null,
          markup_mode: row.markup_mode,
          markup_value: row.markup_value === null ? null : rateToNumber(rateFromDb(row.markup_value)),
        }
      : {}),
    ...(can(ctx, "pricing.profit.read")
      ? {
          profit_per_unit: priced ? moneyToNumber(sellingPrice - cost) : null,
          gross_margin_percent: priced ? grossMarginPercent(sellingPrice, cost) : null,
        }
      : {}),
    ...(can(ctx, "inventory.expired.read")
      ? {
          expired_qty: qtyToNumber(qtyFromDb(row.expired_qty)),
          quarantined_qty: qtyToNumber(qtyFromDb(row.quarantined_qty)),
          nearest_expiry: row.nearest_expiry,
        }
      : {}),
  };
}

export async function listMedicines(ctx: Context, query: ListMedicinesQuery) {
  if (query.availability === "EXPIRED" && !can(ctx, "inventory.expired.read")) {
    throw new AppError("FORBIDDEN", "Anda tidak memiliki izin melihat stok kedaluwarsa.");
  }
  const rows = await repository.listMedicines(ctx.db, ctx.today, query);
  return pageOf(rows, query, (row) => medicineDto(ctx, row));
}

export async function getMedicine(ctx: Context, id: string) {
  const [row] = await repository.findMedicines(ctx.db, ctx.today, [id]);
  if (!row) throw notFound("Obat");
  return { ...medicineDto(ctx, row), conversions: await repository.listConversions(ctx.db, id) };
}

export async function getMedicineStock(ctx: Context, id: string) {
  const [row] = await repository.findMedicines(ctx.db, ctx.today, [id]);
  if (!row) throw notFound("Obat");
  const dto = medicineDto(ctx, row);
  return {
    medicine_id: row.id,
    unit: row.unit,
    stock_qty: dto.stock_qty,
    availability: dto.availability,
    ...(can(ctx, "inventory.expired.read")
      ? { expired_qty: dto.expired_qty, quarantined_qty: dto.quarantined_qty, nearest_expiry: dto.nearest_expiry }
      : {}),
  };
}

export async function createMedicine(ctx: Context, input: CreateMedicineInput) {
  const id = await inTransaction(ctx.db, async (tx) => {
    const [created] = await tx.insert(medicines).values(input).returning();
    await audit(tx, ctx, { action: "medicine.create", entityType: "medicine", entityId: created!.id, after: created });
    return created!.id;
  });
  return getMedicine(ctx, id);
}

export async function updateMedicine(ctx: Context, id: string, input: UpdateMedicineInput) {
  await inTransaction(ctx.db, async (tx) => {
    const [before] = await tx.select().from(medicines).where(eq(medicines.id, id)).for("update");
    if (!before) throw notFound("Obat");
    if (input.baseUnitId && input.baseUnitId !== before.baseUnitId && (await repository.isReferenced(tx, id))) {
      throw new AppError("CONFLICT", "Satuan dasar tidak bisa diganti karena obat ini sudah dipakai di transaksi.");
    }
    const [after] = await tx
      .update(medicines)
      .set({ ...input, updatedAt: ctx.now })
      .where(eq(medicines.id, id))
      .returning();
    await audit(tx, ctx, { action: "medicine.update", entityType: "medicine", entityId: id, before, after });
  });
  return getMedicine(ctx, id);
}

export async function archiveMedicine(ctx: Context, id: string) {
  await inTransaction(ctx.db, async (tx) => {
    const [medicine] = await tx.select().from(medicines).where(eq(medicines.id, id)).for("update");
    if (!medicine) throw notFound("Obat");
    const remaining = await tx.execute<{ qty: string }>(
      sql`select coalesce(sum(remaining_qty), 0)::numeric(18, 3) as qty from inventory_batches where medicine_id = ${id}`,
    );
    const qty = qtyFromDb(remaining.rows[0]!.qty);
    if (qty > 0n) {
      throw new AppError("CONFLICT", `Masih ada stok ${qtyLabel(qty)}. Habiskan atau sesuaikan stok sebelum mengarsipkan.`);
    }
    await tx.update(medicines).set({ isActive: false, updatedAt: ctx.now }).where(eq(medicines.id, id));
    await audit(tx, ctx, { action: "medicine.archive", entityType: "medicine", entityId: id });
  });
  return getMedicine(ctx, id);
}

export async function restoreMedicine(ctx: Context, id: string) {
  await inTransaction(ctx.db, async (tx) => {
    const restored = await tx
      .update(medicines)
      .set({ isActive: true, updatedAt: ctx.now })
      .where(eq(medicines.id, id))
      .returning({ id: medicines.id });
    if (restored.length === 0) throw notFound("Obat");
    await audit(tx, ctx, { action: "medicine.restore", entityType: "medicine", entityId: id });
  });
  return getMedicine(ctx, id);
}

/** Konversi lama dinonaktifkan, bukan diubah, supaya faktur lama tetap bisa ditelusuri. */
export async function setConversions(ctx: Context, id: string, conversions: { unitId: string; toBaseFactor: bigint }[]) {
  await inTransaction(ctx.db, async (tx) => {
    const [medicine] = await tx.select().from(medicines).where(eq(medicines.id, id)).for("update");
    if (!medicine) throw notFound("Obat");
    if (conversions.some((conversion) => conversion.unitId === medicine.baseUnitId)) {
      throw invalid("Satuan dasar tidak memerlukan konversi.");
    }
    const before = await repository.listConversions(tx, id);
    await tx
      .update(medicineUnitConversions)
      .set({ isActive: false })
      .where(and(eq(medicineUnitConversions.medicineId, id), eq(medicineUnitConversions.isActive, true)));
    if (conversions.length > 0) {
      await tx.insert(medicineUnitConversions).values(
        conversions.map(({ unitId, toBaseFactor }) => ({ medicineId: id, fromUnitId: unitId, toBaseFactor })),
      );
    }
    await audit(tx, ctx, {
      action: "medicine.conversions_changed",
      entityType: "medicine",
      entityId: id,
      before,
      after: conversions,
    });
  });
  return getMedicine(ctx, id);
}

const categoryDto = (row: typeof medicineCategories.$inferSelect) => ({
  id: row.id,
  name: row.name,
  is_active: row.isActive,
});

export async function listCategories(ctx: Context) {
  const rows = await ctx.db.select().from(medicineCategories).orderBy(sql`lower(${medicineCategories.name})`);
  return rows.map(categoryDto);
}

export async function createCategory(ctx: Context, input: { name: string }) {
  const [created] = await ctx.db.insert(medicineCategories).values(input).returning();
  return categoryDto(created!);
}

export async function updateCategory(ctx: Context, id: string, input: { name?: string | undefined; isActive?: boolean | undefined }) {
  if (Object.keys(input).length === 0) throw invalid("Tidak ada perubahan.");
  const [updated] = await ctx.db
    .update(medicineCategories)
    .set(input)
    .where(eq(medicineCategories.id, id))
    .returning();
  if (!updated) throw notFound("Kategori");
  return categoryDto(updated);
}

const unitDto = (row: typeof units.$inferSelect) => ({
  id: row.id,
  code: row.code,
  name: row.name,
  precision_scale: row.precisionScale,
});

export async function listUnits(ctx: Context) {
  const rows = await ctx.db.select().from(units).orderBy(sql`lower(${units.name})`);
  return rows.map(unitDto);
}

export async function createUnit(ctx: Context, input: { code: string; name: string; precisionScale: number }) {
  const [created] = await ctx.db.insert(units).values(input).returning();
  return unitDto(created!);
}

export async function updateUnit(
  ctx: Context,
  id: string,
  input: { name?: string | undefined; precisionScale?: number | undefined },
) {
  if (Object.keys(input).length === 0) throw invalid("Tidak ada perubahan.");
  return inTransaction(ctx.db, async (tx) => {
    const [before] = await tx.select().from(units).where(eq(units.id, id)).for("update");
    if (!before) throw notFound("Satuan");
    const [after] = await tx.update(units).set(input).where(eq(units.id, id)).returning();
    await audit(tx, ctx, { action: "unit.update", entityType: "unit", entityId: id, before, after });
    return unitDto(after!);
  });
}
