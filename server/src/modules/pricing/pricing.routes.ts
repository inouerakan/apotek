import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit } from "../../common/audit.js";
import { can, type Context } from "../../common/context.js";
import { moneyToNumber, parseScaled, RATE_SCALE } from "../../common/decimal.js";
import { AppError, notFound } from "../../common/errors.js";
import { defineRoutes } from "../../common/route.js";
import { idParams, pagination, rupiah } from "../../common/validation.js";
import { inTransaction } from "../../db/client.js";
import { medicinePrices, medicines, users } from "../../db/schema/index.js";
import { pageOf, totalRows } from "../../db/sql.js";
import { pricePreview, sellingPrice } from "./pricing.calc.js";

const MAX_PERCENT = 99_999_999n; // 9999,9999%

const pricingBody = z
  .strictObject({
    purchaseCost: rupiah("Harga pokok"),
    markupMode: z.enum(["PERCENT", "NOMINAL"], "Pilih markup persen atau nominal."),
    /** Persen dengan maksimal 4 desimal, atau rupiah bulat. */
    markupValue: z.union([z.number(), z.string().trim()]).transform((value, issues) => {
      const parsed = parseScaled(String(value), RATE_SCALE);
      if (parsed !== null && parsed >= 0n) return parsed;
      issues.addIssue({ code: "custom", message: "Markup harus angka nol atau lebih, maksimal 4 desimal." });
      return z.NEVER;
    }),
  })
  .superRefine((input, issues) => {
    const fail = (message: string) => issues.addIssue({ code: "custom", path: ["markupValue"], message });
    if (input.markupMode === "PERCENT" && input.markupValue > MAX_PERCENT) fail("Markup maksimal 9999,9999%.");
    if (input.markupMode === "NOMINAL" && input.markupValue % 10_000n !== 0n) fail("Markup nominal harus rupiah bulat.");
    if (input.markupMode === "NOMINAL" && input.markupValue > 10_000n * 1_000_000_000_000n) fail("Markup melebihi batas.");
  });

type PricingInput = z.output<typeof pricingBody>;
type PriceRow = typeof medicinePrices.$inferSelect;

function priceDto(ctx: Context, price: PriceRow, createdByName: string | null) {
  const { profit_per_unit, gross_margin_percent, ...shown } = pricePreview(
    price.purchaseCost,
    price.markupMode,
    price.markupValue,
  );
  return {
    id: price.id,
    ...shown,
    selling_price: moneyToNumber(price.sellingPrice),
    ...(can(ctx, "pricing.profit.read") ? { profit_per_unit, gross_margin_percent } : {}),
    effective_from: price.effectiveFrom,
    effective_to: price.effectiveTo,
    created_by_name: createdByName,
  };
}

async function getPricing(ctx: Context, medicineId: string) {
  const [medicine] = await ctx.db.select({ id: medicines.id }).from(medicines).where(eq(medicines.id, medicineId));
  if (!medicine) throw notFound("Obat");
  const [current] = await ctx.db
    .select({ price: medicinePrices, createdByName: users.displayName })
    .from(medicinePrices)
    .leftJoin(users, eq(users.id, medicinePrices.createdBy))
    .where(and(eq(medicinePrices.medicineId, medicineId), isNull(medicinePrices.effectiveTo)));
  // Acuan bagi apoteker; posting faktur tidak pernah mengubah harga jual (DECISIONS B5).
  const lastPurchase = await ctx.db.execute<{ unit_cost: string; purchase_date: string }>(sql`
    select b.unit_cost, i.purchase_date::text as purchase_date
    from inventory_batches b
    join purchase_invoice_items pi on pi.id = b.purchase_invoice_item_id
    join purchase_invoices i on i.id = pi.purchase_invoice_id
    where b.medicine_id = ${medicineId} and i.status = 'POSTED'
    order by i.purchase_date desc, i.posted_at desc limit 1
  `);
  const last = lastPurchase.rows[0];
  return {
    medicine_id: medicineId,
    current: current ? priceDto(ctx, current.price, current.createdByName) : null,
    last_purchase: last ? { unit_cost: moneyToNumber(BigInt(last.unit_cost)), purchase_date: last.purchase_date } : null,
  };
}

async function setPricing(ctx: Context, medicineId: string, input: PricingInput) {
  await inTransaction(ctx.db, async (tx) => {
    // Mengunci obat membuat dua perubahan harga bersamaan berjalan bergantian.
    const [medicine] = await tx.select().from(medicines).where(eq(medicines.id, medicineId)).for("update");
    if (!medicine) throw notFound("Obat");
    if (!medicine.isActive) throw new AppError("CONFLICT", "Obat ini sudah diarsipkan.");

    const current = and(eq(medicinePrices.medicineId, medicineId), isNull(medicinePrices.effectiveTo));
    const [before] = await tx.select().from(medicinePrices).where(current);
    const effectiveFrom = new Date(Math.max(ctx.now.getTime(), (before?.effectiveFrom.getTime() ?? 0) + 1));
    if (before) await tx.update(medicinePrices).set({ effectiveTo: effectiveFrom }).where(current);
    const [after] = await tx
      .insert(medicinePrices)
      .values({
        medicineId,
        ...input,
        sellingPrice: sellingPrice(input.purchaseCost, input.markupMode, input.markupValue),
        effectiveFrom,
        createdBy: ctx.actor.userId,
      })
      .returning();
    await audit(tx, ctx, {
      action: "medicine_price.change",
      entityType: "medicine_price",
      entityId: medicineId,
      before,
      after,
    });
  });
  return getPricing(ctx, medicineId);
}

async function priceHistory(ctx: Context, medicineId: string, query: { page: number; pageSize: number }) {
  const rows = await ctx.db
    .select({ price: medicinePrices, createdByName: users.displayName, total: totalRows })
    .from(medicinePrices)
    .leftJoin(users, eq(users.id, medicinePrices.createdBy))
    .where(eq(medicinePrices.medicineId, medicineId))
    .orderBy(desc(medicinePrices.effectiveFrom))
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);
  return pageOf(rows, query, (row) => priceDto(ctx, row.price, row.createdByName));
}

export function pricingRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Harga");
  route({
    method: "GET",
    url: "/medicines/:id/pricing",
    access: "pricing.read",
    summary: "Harga aktif dan harga beli terakhir",
    params: idParams,
    handler: ({ ctx, params }) => getPricing(ctx, params.id),
  });
  route({
    method: "PATCH",
    url: "/medicines/:id/pricing",
    access: "pricing.manage",
    summary: "Membuat versi harga baru",
    params: idParams,
    body: pricingBody,
    handler: ({ ctx, params, body }) => setPricing(ctx, params.id, body),
  });
  route({
    method: "GET",
    url: "/medicines/:id/price-history",
    access: "pricing.read",
    summary: "Riwayat harga",
    params: idParams,
    query: z.strictObject(pagination),
    handler: ({ ctx, params, query }) => priceHistory(ctx, params.id, query),
  });
  route({
    method: "POST",
    url: "/pricing/preview",
    access: "pricing.profit.read",
    summary: "Menghitung harga jual, laba, dan margin tanpa menyimpan",
    body: pricingBody,
    handler: ({ body }) => pricePreview(body.purchaseCost, body.markupMode, body.markupValue),
  });
}
