import { sql, type SQL } from "drizzle-orm";
import { startOfWibDay, addDays, wibDateOf } from "../../common/dates.js";
import type { Executor } from "../../db/client.js";
import { where } from "../../db/sql.js";
import type { DateRange } from "./report-range.js";

/** Semua laporan penjualan membaca dari sini dengan syarat dari `saleConditions`. */
const fromSales = sql`from sales s left join prescriptions p on p.id = s.prescription_id`;
const day = wibDateOf(sql`s.sold_at`);
const paid = sql`s.status = 'PAID'`;
const voided = sql`s.status = 'VOIDED'`;

export interface SalesTotalsRow extends Record<string, unknown> {
  transaction_count: number;
  subtotal: string;
  discount_total: string;
  consultation_fee: string;
  grand_total: string;
  voided_count: number;
  voided_total: string;
}

const totals = sql`
  count(*) filter (where ${paid})::int as transaction_count,
  coalesce(sum(s.subtotal) filter (where ${paid}), 0) as subtotal,
  coalesce(sum(s.discount_total) filter (where ${paid}), 0) as discount_total,
  coalesce(sum(s.consultation_fee) filter (where ${paid}), 0) as consultation_fee,
  coalesce(sum(s.grand_total) filter (where ${paid}), 0) as grand_total,
  count(*) filter (where ${voided})::int as voided_count,
  coalesce(sum(s.grand_total) filter (where ${voided}), 0) as voided_total
`;

type Conditions = (SQL | undefined)[];

export async function salesTotals(db: Executor, conditions: Conditions) {
  const result = await db.execute<SalesTotalsRow>(sql`select ${totals} ${fromSales} ${where(conditions)}`);
  return result.rows[0]!;
}

export async function salesByDay(db: Executor, conditions: Conditions) {
  const result = await db.execute<SalesTotalsRow & { date: string }>(sql`
    select ${day} as date, ${totals} ${fromSales} ${where(conditions)} group by 1 order by 1
  `);
  return result.rows;
}

export async function salesByCashier(db: Executor, conditions: Conditions) {
  const result = await db.execute<SalesTotalsRow & { cashier_id: string; cashier_name: string }>(sql`
    select s.cashier_user_id as cashier_id, u.display_name as cashier_name, ${totals}
    ${fromSales} join users u on u.id = s.cashier_user_id
    ${where(conditions)} group by s.cashier_user_id, u.display_name order by u.display_name
  `);
  return result.rows;
}

/** Uang yang benar-benar masuk per metode: kembalian dikurangkan dari tunai, sehingga jumlahnya = grand total. */
export async function paymentTotals(db: Executor, conditions: Conditions) {
  const paidSales = sql`select s.id, s.change_amount ${fromSales} ${where([...conditions, paid])}`;
  const result = await db.execute<{ method: string; amount: string }>(sql`
    with paid_sales as (${paidSales})
    select method, sum(amount) as amount from (
      select sp.method::text as method, sp.amount from sale_payments sp join paid_sales ps on ps.id = sp.sale_id
      union all
      select 'CASH', -change_amount from paid_sales where change_amount > 0
    ) flows group by method order by method
  `);
  return result.rows;
}

export interface MedicineSalesRow extends Record<string, unknown> {
  medicine_id: string;
  name: string;
  strength: string | null;
  unit: string;
  transaction_count: number;
  qty: string;
  line_discount: string;
  revenue: string;
  cost: string;
}

export async function salesByMedicine(db: Executor, conditions: Conditions, medicineId?: string) {
  const result = await db.execute<MedicineSalesRow>(sql`
    select m.id as medicine_id, m.name, m.strength, u.code as unit, count(distinct s.id)::int as transaction_count,
      sum(si.qty) as qty, sum(si.line_discount) as line_discount, sum(si.line_total) as revenue,
      sum(si.cost_total_snapshot) as cost
    ${fromSales}
    join sale_items si on si.sale_id = s.id
    join medicines m on m.id = si.medicine_id
    join units u on u.id = m.base_unit_id
    ${where([...conditions, paid, medicineId ? sql`m.id = ${medicineId}` : undefined])}
    group by m.id, u.code order by revenue desc, lower(m.name), m.id
  `);
  return result.rows;
}

export interface ProfitRow extends Record<string, unknown> {
  drug_revenue: string;
  cost: string;
  consultation_fee: string;
  transaction_discount: string;
}

const profit = sql`
  coalesce(sum(s.subtotal - s.discount_total), 0) as drug_revenue, coalesce(sum(c.cost), 0) as cost,
  coalesce(sum(s.consultation_fee), 0) as consultation_fee, coalesce(sum(s.discount_total), 0) as transaction_discount
`;
const costPerSale = sql`cross join lateral (
  select coalesce(sum(si.cost_total_snapshot), 0) as cost from sale_items si where si.sale_id = s.id
) c`;

export async function profitTotals(db: Executor, conditions: Conditions) {
  const result = await db.execute<ProfitRow>(
    sql`select ${profit} ${fromSales} ${costPerSale} ${where([...conditions, paid])}`,
  );
  return result.rows[0]!;
}

export async function profitByDay(db: Executor, conditions: Conditions) {
  const result = await db.execute<ProfitRow & { date: string }>(sql`
    select ${day} as date, ${profit} ${fromSales} ${costPerSale} ${where([...conditions, paid])} group by 1 order by 1
  `);
  return result.rows;
}

/** Jumlah unit terjual per obat per hari. */
export async function unitsByMedicineAndDay(db: Executor, conditions: Conditions, medicineId?: string) {
  const result = await db.execute<{ medicine_id: string; name: string; strength: string | null; unit: string; date: string; qty: string }>(sql`
    select m.id as medicine_id, m.name, m.strength, u.code as unit, ${day} as date, sum(si.qty) as qty
    ${fromSales}
    join sale_items si on si.sale_id = s.id
    join medicines m on m.id = si.medicine_id
    join units u on u.id = m.base_unit_id
    ${where([...conditions, paid, medicineId ? sql`m.id = ${medicineId}` : undefined])}
    group by m.id, u.code, 5 order by lower(m.name), m.id
  `);
  return result.rows;
}

/** Unit keluar dan jumlah penyerahan resep per hari, untuk grafik ringkasan. */
export async function activityByDay(db: Executor, conditions: Conditions) {
  const result = await db.execute<{ date: string; units: string; dispensing_count: number }>(sql`
    select ${day} as date, coalesce(sum(q.units), 0) as units,
      count(*) filter (where s.sale_type <> 'RETAIL')::int as dispensing_count
    ${fromSales}
    cross join lateral (select sum(si.qty) as units from sale_items si where si.sale_id = s.id) q
    ${where([...conditions, paid])} group by 1 order by 1
  `);
  return result.rows;
}

export interface MovementSummaryRow extends Record<string, unknown> {
  medicine_id: string;
  name: string;
  strength: string | null;
  unit: string;
  opening_qty: string;
  received_qty: string;
  sold_qty: string;
  dispensed_qty: string;
  adjusted_qty: string;
  reversed_qty: string;
  closing_qty: string;
}

/** Saldo awal + semua mutasi = saldo akhir, langsung dari ledger. */
export async function movementSummary(db: Executor, range: DateRange, medicineId?: string) {
  const from = startOfWibDay(range.dateFrom);
  const until = startOfWibDay(addDays(range.dateTo, 1));
  const during = (types: SQL) =>
    sql`coalesce(sum(sm.quantity_delta) filter (where sm.created_at >= ${from} and sm.movement_type in (${types})), 0)`;
  const result = await db.execute<MovementSummaryRow>(sql`
    select m.id as medicine_id, m.name, m.strength, u.code as unit,
      coalesce(sum(sm.quantity_delta) filter (where sm.created_at < ${from}), 0) as opening_qty,
      ${during(sql`'PURCHASE_IN', 'OPENING_BALANCE', 'RETURN_IN'`)} as received_qty,
      ${during(sql`'SALE_OUT'`)} as sold_qty,
      ${during(sql`'DISPENSE_OUT'`)} as dispensed_qty,
      ${during(sql`'ADJUSTMENT_IN', 'ADJUSTMENT_OUT'`)} as adjusted_qty,
      ${during(sql`'VOID_REVERSAL'`)} as reversed_qty,
      sum(sm.quantity_delta) as closing_qty
    from stock_movements sm
    join medicines m on m.id = sm.medicine_id
    join units u on u.id = m.base_unit_id
    ${where([sql`sm.created_at < ${until}`, medicineId ? sql`m.id = ${medicineId}` : undefined])}
    group by m.id, u.code order by lower(m.name), m.id
  `);
  return result.rows;
}

export async function stockValuation(db: Executor, today: string, medicineId?: string) {
  const result = await db.execute<{ sellable_value: string; expired_value: string; quarantined_value: string }>(sql`
    select
      coalesce(round(sum(v) filter (where status = 'ACTIVE' and (expiry_date is null or expiry_date >= ${today}))), 0) as sellable_value,
      coalesce(round(sum(v) filter (where status = 'ACTIVE' and expiry_date < ${today})), 0) as expired_value,
      coalesce(round(sum(v) filter (where status = 'QUARANTINED')), 0) as quarantined_value
    from (select b.*, b.remaining_qty * b.unit_cost as v from inventory_batches b) b
    ${where([sql`remaining_qty > 0`, medicineId ? sql`medicine_id = ${medicineId}` : undefined])}
  `);
  return result.rows[0]!;
}

export interface PrescriptionStatusRow extends Record<string, unknown> {
  doctor_id: string;
  doctor_name: string;
  status: string;
  total: number;
}

/** `visible` membatasi pada resep yang boleh dilihat pengguna; `status` adalah status efektif. */
export async function prescriptionsByStatus(db: Executor, status: SQL, conditions: Conditions) {
  const result = await db.execute<PrescriptionStatusRow>(sql`
    select p.doctor_id, d.name as doctor_name, ${status} as status, count(*)::int as total
    from prescriptions p join doctors d on d.id = p.doctor_id
    ${where(conditions)} group by p.doctor_id, d.name, 3 order by d.name
  `);
  return result.rows;
}
