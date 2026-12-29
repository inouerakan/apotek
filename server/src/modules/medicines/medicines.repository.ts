import { sql, type SQL } from "drizzle-orm";
import { qtyFromDb, qtyToNumber } from "../../common/decimal.js";
import type { Executor } from "../../db/client.js";
import { contains, inIds, iso, limitOffset, totalRows, where } from "../../db/sql.js";
import type { OrderType } from "./medicines.lookup.js";
import type { ListMedicinesQuery } from "./medicines.schemas.js";

export interface MedicineRow extends Record<string, unknown> {
  id: string;
  sku: string | null;
  name: string;
  generic_name: string | null;
  brand_name: string | null;
  category_id: string | null;
  category_name: string | null;
  dosage_form: string | null;
  strength: string | null;
  unit_id: string;
  unit: string;
  unit_precision: number;
  barcode: string | null;
  min_stock: string;
  purchase_order_type: OrderType | null;
  is_active: boolean;
  updated_at: string;
  available_qty: string;
  expired_qty: string;
  quarantined_qty: string;
  nearest_expiry: string | null;
  price_id: string | null;
  selling_price: string | null;
  purchase_cost: string | null;
  markup_mode: "PERCENT" | "NOMINAL" | null;
  markup_value: string | null;
  total: number;
}

/**
 * Satu definisi "stok tersedia" untuk seluruh sistem: batch aktif yang belum lewat tanggal kedaluwarsa.
 * Batch masih boleh keluar pada tanggal kedaluwarsanya (DECISIONS B2).
 */
export const isSellable = (today: string) => sql`(b.status = 'ACTIVE' and (b.expiry_date is null or b.expiry_date >= ${today}))`;

export const stockSummary = (today: string, medicineId: SQL) => sql`
  select
    coalesce(sum(b.remaining_qty) filter (where ${isSellable(today)}), 0) as available_qty,
    coalesce(sum(b.remaining_qty) filter (where b.expiry_date < ${today}), 0) as expired_qty,
    coalesce(sum(b.remaining_qty) filter (where b.status = 'QUARANTINED'), 0) as quarantined_qty,
    min(b.expiry_date) filter (where ${isSellable(today)}) as nearest_expiry
  from inventory_batches b
  where b.medicine_id = ${medicineId} and b.remaining_qty > 0 and b.status <> 'VOIDED'
`;

const select = (today: string) => sql`
  select m.id, m.sku, m.name, m.generic_name, m.brand_name, m.category_id, c.name as category_name, m.dosage_form,
    m.strength, m.base_unit_id as unit_id, u.code as unit, u.precision_scale as unit_precision, m.barcode, m.min_stock,
    m.purchase_order_type, m.is_active, ${iso(sql`m.updated_at`)} as updated_at,
    s.available_qty, s.expired_qty, s.quarantined_qty, s.nearest_expiry::text as nearest_expiry,
    p.id as price_id, p.selling_price, p.purchase_cost, p.markup_mode, p.markup_value, ${totalRows} as total
  from medicines m
  join units u on u.id = m.base_unit_id
  left join medicine_categories c on c.id = m.category_id
  left join medicine_prices p on p.medicine_id = m.id and p.effective_to is null
  cross join lateral (${stockSummary(today, sql`m.id`)}) s
`;

export const orderTypeIs = (value: ListMedicinesQuery["orderType"]) =>
  value && (value === "NONE" ? sql`m.purchase_order_type is null` : sql`m.purchase_order_type = ${value}`);

const AVAILABILITY_FILTER: Record<ListMedicinesQuery["availability"], SQL | undefined> = {
  ALL: undefined,
  AVAILABLE: sql`s.available_qty > 0`,
  OUT_OF_STOCK: sql`s.available_qty = 0`,
  LOW_STOCK: sql`s.available_qty > 0 and s.available_qty <= m.min_stock`,
  EXPIRED: sql`s.expired_qty > 0`,
};

export async function listMedicines(db: Executor, today: string, query: ListMedicinesQuery) {
  const pattern = query.search ? contains(query.search) : null;
  const result = await db.execute<MedicineRow>(sql`
    ${select(today)}
    ${where([
      sql`m.is_active = ${!query.archived}`,
      query.categoryId ? sql`m.category_id = ${query.categoryId}` : undefined,
      orderTypeIs(query.orderType),
      pattern
        ? sql`(m.name ilike ${pattern} or m.generic_name ilike ${pattern} or m.brand_name ilike ${pattern}
            or m.sku ilike ${pattern} or m.barcode = ${query.search})`
        : undefined,
      AVAILABILITY_FILTER[query.availability],
    ])}
    order by (m.barcode is not distinct from ${query.search ?? ""}) desc, lower(m.name),
      lower(coalesce(m.strength, '')), m.id
    ${limitOffset(query)}
  `);
  return result.rows;
}

export async function findMedicines(db: Executor, today: string, ids: readonly string[]) {
  if (ids.length === 0) return [];
  const result = await db.execute<MedicineRow>(sql`${select(today)} where ${inIds(sql`m.id`, ids)}`);
  return result.rows;
}

export interface StockCounts extends Record<string, unknown> {
  total: number;
  available: number;
  out_of_stock: number;
  low_stock: number;
  expiring: number;
  expired: number;
}

/** Jumlah obat aktif menurut keadaan stoknya; syaratnya sama dengan saringan daftar obat. */
export async function stockCounts(db: Executor, today: string, expiringUntil: string) {
  const result = await db.execute<StockCounts>(sql`
    select count(*)::int as total,
      count(*) filter (where ${AVAILABILITY_FILTER.AVAILABLE})::int as available,
      count(*) filter (where ${AVAILABILITY_FILTER.OUT_OF_STOCK})::int as out_of_stock,
      count(*) filter (where ${AVAILABILITY_FILTER.LOW_STOCK})::int as low_stock,
      count(*) filter (where s.nearest_expiry <= ${expiringUntil})::int as expiring,
      count(*) filter (where ${AVAILABILITY_FILTER.EXPIRED})::int as expired
    from medicines m cross join lateral (${stockSummary(today, sql`m.id`)}) s
    where m.is_active
  `);
  return result.rows[0]!;
}

export interface ConversionRow extends Record<string, unknown> {
  unit_id: string;
  unit: string;
  unit_name: string;
  to_base_factor: string;
}

export async function listConversions(db: Executor, medicineId: string) {
  const result = await db.execute<ConversionRow>(sql`
    select mc.from_unit_id as unit_id, u.code as unit, u.name as unit_name, mc.to_base_factor
    from medicine_unit_conversions mc join units u on u.id = mc.from_unit_id
    where mc.medicine_id = ${medicineId} and mc.is_active order by mc.to_base_factor
  `);
  return result.rows.map((row) => ({ ...row, to_base_factor: qtyToNumber(qtyFromDb(row.to_base_factor)) }));
}

/** Obat yang sudah dipakai transaksi tidak boleh berganti satuan dasar. */
export async function isReferenced(db: Executor, medicineId: string): Promise<boolean> {
  const result = await db.execute<{ used: boolean }>(sql`
    select exists (select 1 from stock_movements where medicine_id = ${medicineId})
        or exists (select 1 from purchase_invoice_items where medicine_id = ${medicineId})
        or exists (select 1 from purchase_order_items where medicine_id = ${medicineId})
        or exists (select 1 from prescription_items where medicine_id = ${medicineId})
        or exists (select 1 from medicine_prices where medicine_id = ${medicineId}) as used
  `);
  return result.rows[0]!.used;
}
