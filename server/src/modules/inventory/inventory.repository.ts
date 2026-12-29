import { sql } from "drizzle-orm";
import { addDays, withinWibDates } from "../../common/dates.js";
import type { Executor } from "../../db/client.js";
import { contains, countOf, iso, limitOffset, totalRows, where } from "../../db/sql.js";
import { isSellable, orderTypeIs } from "../medicines/medicines.repository.js";
import type { BatchesQuery, ListAdjustmentsQuery, MovementsQuery, StockQuery } from "./inventory.schemas.js";

const onDate = (date: string) => sql`${date}::date`;

export interface StockRow extends Record<string, unknown> {
  medicine_id: string;
  sku: string | null;
  name: string;
  strength: string | null;
  category_name: string | null;
  unit: string;
  min_stock: string;
  available_qty: string;
  expiring_qty: string;
  expired_qty: string;
  quarantined_qty: string;
  nearest_expiry: string | null;
  batch_count: number;
  stock_value: string;
  expired_value: string;
  total: number;
}

export async function listStock(db: Executor, today: string, query: StockQuery) {
  const pattern = query.search ? contains(query.search) : null;
  const soon = onDate(addDays(today, query.withinDays));
  const sellable = isSellable(today);
  const expired = sql`b.expiry_date < ${today}`;
  const result = await db.execute<StockRow>(sql`
    select m.id as medicine_id, m.sku, m.name, m.strength, c.name as category_name, u.code as unit, m.min_stock,
      s.available_qty, s.expiring_qty, s.expired_qty, s.quarantined_qty, s.nearest_expiry::text as nearest_expiry,
      s.batch_count, s.stock_value, s.expired_value, ${totalRows} as total
    from medicines m
    join units u on u.id = m.base_unit_id
    left join medicine_categories c on c.id = m.category_id
    cross join lateral (
      select
        coalesce(sum(b.remaining_qty) filter (where ${sellable}), 0) as available_qty,
        coalesce(sum(b.remaining_qty) filter (where ${sellable} and b.expiry_date <= ${soon}), 0) as expiring_qty,
        coalesce(sum(b.remaining_qty) filter (where ${expired}), 0) as expired_qty,
        coalesce(sum(b.remaining_qty) filter (where b.status = 'QUARANTINED'), 0) as quarantined_qty,
        min(b.expiry_date) filter (where ${sellable}) as nearest_expiry,
        count(*)::int as batch_count,
        coalesce(round(sum(b.remaining_qty * b.unit_cost) filter (where ${sellable})), 0) as stock_value,
        coalesce(round(sum(b.remaining_qty * b.unit_cost) filter (where ${expired})), 0) as expired_value
      from inventory_batches b
      where b.medicine_id = m.id and b.remaining_qty > 0 and b.status <> 'VOIDED'
    ) s
    ${where([
      sql`m.is_active`,
      query.categoryId ? sql`m.category_id = ${query.categoryId}` : undefined,
      orderTypeIs(query.orderType),
      pattern ? sql`(m.name ilike ${pattern} or m.generic_name ilike ${pattern} or m.sku ilike ${pattern})` : undefined,
      query.availability === "AVAILABLE" && sql`s.available_qty > 0`,
      query.availability === "OUT_OF_STOCK" && sql`s.available_qty = 0`,
      query.availability === "LOW_STOCK" && sql`s.available_qty > 0 and s.available_qty <= m.min_stock`,
      (query.availability === "EXPIRED" || query.expiry === "EXPIRED") && sql`s.expired_qty > 0`,
      query.expiry === "SOON" && sql`s.expiring_qty > 0`,
    ])}
    order by ${query.expiry === "ALL" ? sql`` : sql`s.nearest_expiry nulls last,`} lower(m.name), m.id
    ${limitOffset(query)}
  `);
  return result.rows;
}

const effectiveStatus = (today: string) => sql`case
  when b.status <> 'ACTIVE' then b.status::text
  when b.remaining_qty = 0 then 'DEPLETED'
  when b.expiry_date < ${today} then 'EXPIRED'
  else 'ACTIVE' end`;

export interface BatchRow extends Record<string, unknown> {
  id: string;
  medicine_id: string;
  medicine_name: string;
  strength: string | null;
  unit: string;
  batch_no: string | null;
  expiry_date: string | null;
  received_qty: string;
  remaining_qty: string;
  unit_cost: string;
  status: string;
  source: string;
  purchase_invoice_id: string | null;
  purchase_invoice_no: string | null;
  supplier_name: string | null;
  created_at: string;
  total: number;
}

const batchSelect = (today: string) => sql`
  select b.id, b.medicine_id, m.name as medicine_name, m.strength, u.code as unit, b.batch_no,
    b.expiry_date::text as expiry_date, b.received_qty, b.remaining_qty, b.unit_cost, ${effectiveStatus(today)} as status,
    b.source, pi.id as purchase_invoice_id, pi.invoice_no as purchase_invoice_no, s.name as supplier_name,
    ${iso(sql`b.created_at`)} as created_at, ${totalRows} as total
  from inventory_batches b
  join medicines m on m.id = b.medicine_id
  join units u on u.id = m.base_unit_id
  left join purchase_invoice_items pii on pii.id = b.purchase_invoice_item_id
  left join purchase_invoices pi on pi.id = pii.purchase_invoice_id
  left join suppliers s on s.id = pi.supplier_id
`;

export async function listBatches(db: Executor, today: string, query: BatchesQuery, includeExpired: boolean) {
  const pattern = query.search ? contains(query.search) : null;
  const status = effectiveStatus(today);
  const result = await db.execute<BatchRow>(sql`
    ${batchSelect(today)}
    ${where([
      query.medicineId ? sql`b.medicine_id = ${query.medicineId}` : undefined,
      query.expiryFrom ? sql`b.expiry_date >= ${query.expiryFrom}` : undefined,
      query.expiryTo ? sql`b.expiry_date <= ${query.expiryTo}` : undefined,
      query.status === "IN_STOCK" && sql`b.remaining_qty > 0 and b.status <> 'VOIDED'`,
      query.status && query.status !== "IN_STOCK" ? sql`${status} = ${query.status}` : undefined,
      !includeExpired && sql`${status} <> 'EXPIRED'`,
      pattern ? sql`(m.name ilike ${pattern} or b.batch_no ilike ${pattern})` : undefined,
    ])}
    order by b.expiry_date nulls last, lower(m.name), b.id
    ${limitOffset(query)}
  `);
  return result.rows;
}

export async function findBatch(db: Executor, today: string, id: string) {
  const result = await db.execute<BatchRow>(sql`${batchSelect(today)} where b.id = ${id}`);
  return result.rows[0];
}

export interface MovementRow extends Record<string, unknown> {
  id: string;
  created_at: string;
  medicine_id: string;
  medicine_name: string;
  strength: string | null;
  unit: string;
  batch_id: string | null;
  batch_no: string | null;
  expiry_date: string | null;
  movement_type: string;
  quantity_delta: string;
  unit_cost_snapshot: string;
  reference_type: string;
  reference_id: string;
  reference_no: string | null;
  reversal_of_id: string | null;
  reason: string | null;
  actor_name: string;
  total: number;
}

export async function listMovements(db: Executor, query: MovementsQuery) {
  const filter = where([
    query.medicineId ? sql`sm.medicine_id = ${query.medicineId}` : undefined,
    query.batchId ? sql`sm.batch_id = ${query.batchId}` : undefined,
    query.movementType ? sql`sm.movement_type = ${query.movementType}` : undefined,
    ...withinWibDates(sql`sm.created_at`, query.dateFrom, query.dateTo),
  ]);
  const result = await db.execute<MovementRow>(sql`
    select sm.id, ${iso(sql`sm.created_at`)} as created_at, sm.medicine_id, m.name as medicine_name, m.strength,
      u.code as unit, sm.batch_id, b.batch_no, b.expiry_date::text as expiry_date, sm.movement_type, sm.quantity_delta,
      sm.unit_cost_snapshot, sm.reference_type, sm.reference_id,
      coalesce(pi.invoice_no, sl.receipt_no, ia.adjustment_no) as reference_no, sm.reversal_of_id, sm.reason,
      a.display_name as actor_name, ${countOf(sql`stock_movements sm`, filter)} as total
    from stock_movements sm
    join medicines m on m.id = sm.medicine_id
    join units u on u.id = m.base_unit_id
    join users a on a.id = sm.actor_user_id
    left join inventory_batches b on b.id = sm.batch_id
    left join purchase_invoices pi on sm.reference_type = 'PURCHASE_INVOICE' and pi.id = sm.reference_id
    left join sales sl on sm.reference_type = 'SALE' and sl.id = sm.reference_id
    left join inventory_adjustments ia on sm.reference_type = 'ADJUSTMENT' and ia.id = sm.reference_id
    ${filter}
    order by sm.created_at desc, sm.id
    ${limitOffset(query)}
  `);
  return result.rows;
}

export interface AdjustmentRow extends Record<string, unknown> {
  id: string;
  adjustment_no: string;
  adjustment_type: string;
  status: "DRAFT" | "POSTED" | "CANCELLED";
  reason: string;
  created_by_name: string;
  posted_by_name: string | null;
  created_at: string;
  posted_at: string | null;
  item_count: number;
  total: number;
}

const adjustmentSelect = sql`
  select ia.id, ia.adjustment_no, ia.adjustment_type, ia.status, ia.reason, c.display_name as created_by_name,
    p.display_name as posted_by_name, ${iso(sql`ia.created_at`)} as created_at, ${iso(sql`ia.posted_at`)} as posted_at,
    (select count(*)::int from inventory_adjustment_items i where i.adjustment_id = ia.id) as item_count,
    ${totalRows} as total
  from inventory_adjustments ia
  join users c on c.id = ia.created_by
  left join users p on p.id = ia.posted_by
`;

export async function listAdjustments(db: Executor, query: ListAdjustmentsQuery) {
  const pattern = query.search ? contains(query.search) : null;
  const result = await db.execute<AdjustmentRow>(sql`
    ${adjustmentSelect}
    ${where([
      query.status ? sql`ia.status = ${query.status}` : undefined,
      pattern
        ? sql`(ia.adjustment_no ilike ${pattern} or ia.reason ilike ${pattern} or exists (
            select 1 from inventory_adjustment_items i join medicines m on m.id = i.medicine_id
            where i.adjustment_id = ia.id and m.name ilike ${pattern}))`
        : undefined,
      ...withinWibDates(sql`ia.created_at`, query.dateFrom, query.dateTo),
    ])}
    order by ia.created_at desc, ia.id
    ${limitOffset(query)}
  `);
  return result.rows;
}

export async function findAdjustment(db: Executor, id: string) {
  const result = await db.execute<AdjustmentRow>(sql`${adjustmentSelect} where ia.id = ${id}`);
  return result.rows[0];
}

export interface AdjustmentItemRow extends Record<string, unknown> {
  id: string;
  medicine_id: string;
  medicine_name: string;
  strength: string | null;
  unit: string;
  batch_id: string | null;
  batch_no: string | null;
  expiry_date: string | null;
  unit_cost: string;
  system_qty: string;
  counted_qty: string;
  delta_qty: string;
}

export async function listAdjustmentItems(db: Executor, adjustmentId: string) {
  const result = await db.execute<AdjustmentItemRow>(sql`
    select i.id, i.medicine_id, m.name as medicine_name, m.strength, u.code as unit, i.batch_id,
      coalesce(b.batch_no, i.new_batch_no) as batch_no, coalesce(b.expiry_date, i.new_expiry_date)::text as expiry_date,
      coalesce(b.unit_cost, i.new_unit_cost) as unit_cost, i.system_qty, i.counted_qty, i.delta_qty
    from inventory_adjustment_items i
    join medicines m on m.id = i.medicine_id
    join units u on u.id = m.base_unit_id
    left join inventory_batches b on b.id = i.batch_id
    where i.adjustment_id = ${adjustmentId}
    order by lower(m.name), expiry_date nulls last, i.id
  `);
  return result.rows;
}

export interface MismatchRow extends Record<string, unknown> {
  batch_id: string;
  medicine_id: string;
  medicine_name: string;
  batch_no: string | null;
  remaining_qty: string;
  ledger_qty: string;
}

/** Sisa setiap batch harus sama persis dengan jumlah mutasinya di ledger. */
export async function reconcile(db: Executor) {
  const mismatches = await db.execute<MismatchRow>(sql`
    select b.id as batch_id, b.medicine_id, m.name as medicine_name, b.batch_no, b.remaining_qty,
      coalesce(l.qty, 0) as ledger_qty
    from inventory_batches b
    join medicines m on m.id = b.medicine_id
    left join (select batch_id, sum(quantity_delta) as qty from stock_movements group by batch_id) l on l.batch_id = b.id
    where b.remaining_qty <> coalesce(l.qty, 0)
    order by lower(m.name), b.id
  `);
  const counts = await db.execute<{ batches: number; movements: number; orphans: number }>(sql`
    select (select count(*)::int from inventory_batches) as batches, (select count(*)::int from stock_movements) as movements,
      (select count(*)::int from stock_movements where batch_id is null) as orphans
  `);
  return { mismatches: mismatches.rows, ...counts.rows[0]! };
}
