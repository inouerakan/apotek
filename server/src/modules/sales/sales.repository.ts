import { sql, type SQL } from "drizzle-orm";
import { withinWibDates } from "../../common/dates.js";
import type { Executor } from "../../db/client.js";
import { contains, countOf, inIds, iso, limitOffset, where } from "../../db/sql.js";
import type { ListSalesQuery, SaleFilter } from "./sales.schemas.js";

export interface SaleRow extends Record<string, unknown> {
  id: string;
  receipt_no: string;
  sale_type: string;
  status: string;
  payment_status: string;
  sold_at: string;
  cashier_id: string;
  cashier_name: string;
  patient_id: string | null;
  patient_name: string | null;
  medical_record_no: string | null;
  prescription_id: string | null;
  prescription_no: string | null;
  dispensing_event_id: string | null;
  dispensing_event_no: number | null;
  subtotal: string;
  discount_total: string;
  consultation_fee: string;
  grand_total: string;
  amount_paid: string;
  change_amount: string;
  notes: string | null;
  void_reason: string | null;
  voided_at: string | null;
  voided_by_name: string | null;
  total: number;
}

export interface SaleItemRow extends Record<string, unknown> {
  id: string;
  sale_id: string;
  medicine_id: string;
  medicine_name: string;
  sku: string | null;
  unit: string;
  qty: string;
  unit_selling_price: string;
  unit_cost_snapshot: string;
  cost_total_snapshot: string;
  line_discount: string;
  line_total: string;
  prescription_item_id: string | null;
}

export interface SalePaymentRow extends Record<string, unknown> {
  sale_id: string;
  method: string;
  amount: string;
  reference_no: string | null;
}

const source = sql`sales s
  left join prescriptions p on p.id = s.prescription_id
  left join dispensing_events de on de.sale_id = s.id
  left join users v on v.id = s.voided_by`;

const select = (total: SQL) => sql`
  select s.id, s.receipt_no, s.sale_type, s.status, s.payment_status, ${iso(sql`s.sold_at`)} as sold_at,
    s.cashier_user_id as cashier_id, s.cashier_name_snapshot as cashier_name, s.patient_id,
    s.patient_name_snapshot as patient_name, s.medical_record_no_snapshot as medical_record_no, s.prescription_id,
    p.prescription_no, de.id as dispensing_event_id, de.event_no as dispensing_event_no, s.subtotal, s.discount_total,
    s.consultation_fee, s.grand_total, s.amount_paid, s.change_amount, s.notes, s.void_reason,
    ${iso(sql`s.voided_at`)} as voided_at, v.display_name as voided_by_name, ${total} as total
  from ${source}
`;

/** Syarat SQL atas `sales s left join prescriptions p`; dipakai daftar, laporan, dan ekspor. */
export function saleConditions(filter: SaleFilter): (SQL | undefined)[] {
  const pattern = filter.search ? contains(filter.search) : null;
  return [
    filter.status ? sql`s.status = ${filter.status}` : undefined,
    filter.receiptNo ? sql`s.receipt_no = ${filter.receiptNo.toUpperCase()}` : undefined,
    filter.saleType ? sql`s.sale_type = ${filter.saleType}` : undefined,
    filter.patientId ? sql`s.patient_id = ${filter.patientId}` : undefined,
    filter.prescriptionId ? sql`s.prescription_id = ${filter.prescriptionId}` : undefined,
    filter.doctorId ? sql`p.doctor_id = ${filter.doctorId}` : undefined,
    filter.cashierId ? sql`s.cashier_user_id = ${filter.cashierId}` : undefined,
    filter.medicineId
      ? sql`exists (select 1 from sale_items si where si.sale_id = s.id and si.medicine_id = ${filter.medicineId})`
      : undefined,
    filter.paymentMethod
      ? sql`exists (select 1 from sale_payments sp where sp.sale_id = s.id and sp.method = ${filter.paymentMethod})`
      : undefined,
    pattern
      ? sql`(s.receipt_no ilike ${pattern} or s.patient_name_snapshot ilike ${pattern}
          or s.medical_record_no_snapshot ilike ${pattern} or p.prescription_no ilike ${pattern}
          or exists (select 1 from sale_items si where si.sale_id = s.id and si.medicine_name_snapshot ilike ${pattern}))`
      : undefined,
    ...withinWibDates(sql`s.sold_at`, filter.dateFrom, filter.dateTo),
  ];
}

export async function listSales(db: Executor, query: ListSalesQuery) {
  const filter = where(saleConditions(query));
  const result = await db.execute<SaleRow>(sql`
    ${select(countOf(source, filter))} ${filter}
    order by s.sold_at desc, s.receipt_no desc
    ${limitOffset(query)}
  `);
  return result.rows;
}

export async function findSale(db: Executor, id: string) {
  const result = await db.execute<SaleRow>(sql`${select(sql`1`)} where s.id = ${id}`);
  return result.rows[0];
}

export async function listLines(db: Executor, saleIds: readonly string[]) {
  if (saleIds.length === 0) return { items: [], payments: [] };
  const items = await db.execute<SaleItemRow>(sql`
    select id, sale_id, medicine_id, medicine_name_snapshot as medicine_name, sku_snapshot as sku,
      unit_label_snapshot as unit, qty, unit_selling_price, unit_cost_snapshot, cost_total_snapshot, line_discount,
      line_total, source_prescription_item_id as prescription_item_id
    from sale_items where ${inIds(sql`sale_id`, saleIds)} order by sort_order
  `);
  const payments = await db.execute<SalePaymentRow>(sql`
    select sale_id, method, amount, reference_no from sale_payments
    where ${inIds(sql`sale_id`, saleIds)} order by paid_at, id
  `);
  return { items: items.rows, payments: payments.rows };
}
