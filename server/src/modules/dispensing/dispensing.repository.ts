import { sql, type SQL } from "drizzle-orm";
import { withinWibDates } from "../../common/dates.js";
import type { Executor } from "../../db/client.js";
import { contains, countOf, inIds, iso, limitOffset, where } from "../../db/sql.js";
import type { ListEventsQuery } from "./dispensing.schemas.js";

export interface EventRow extends Record<string, unknown> {
  id: string;
  event_no: number;
  prescription_id: string;
  prescription_no: string;
  sale_id: string;
  receipt_no: string;
  patient_id: string;
  patient_name: string;
  medical_record_no: string;
  doctor_name: string;
  dispensed_at: string;
  dispensed_by_name: string;
  consultation_fee_billed: boolean;
  grand_total: string;
  notes: string | null;
  status: "COMPLETED" | "VOIDED";
  void_reason: string | null;
  voided_at: string | null;
  voided_by_name: string | null;
  total: number;
}

export interface EventItemRow extends Record<string, unknown> {
  dispensing_event_id: string;
  prescription_item_id: string;
  medicine_name: string;
  unit: string;
  qty_dispensed: string;
  remaining_after: string;
}

const source = sql`dispensing_events de
  left join prescriptions p on p.id = de.prescription_id
  left join sales s on s.id = de.sale_id
  left join users v on v.id = de.voided_by`;

const select = (total: SQL) => sql`
  select de.id, de.event_no, de.prescription_id, p.prescription_no, de.sale_id, s.receipt_no, p.patient_id,
    s.patient_name_snapshot as patient_name, s.medical_record_no_snapshot as medical_record_no,
    p.doctor_name_snapshot as doctor_name, ${iso(sql`de.dispensed_at`)} as dispensed_at, de.dispensed_by_name,
    de.consultation_fee_billed, s.grand_total, de.notes, de.status, de.void_reason,
    ${iso(sql`de.voided_at`)} as voided_at, v.display_name as voided_by_name, ${total} as total
  from ${source}
`;

export async function listEvents(db: Executor, query: ListEventsQuery) {
  const pattern = query.search ? contains(query.search) : null;
  const filter = where([
    query.prescriptionId ? sql`de.prescription_id = ${query.prescriptionId}` : undefined,
    query.patientId ? sql`p.patient_id = ${query.patientId}` : undefined,
    query.status ? sql`de.status = ${query.status}` : undefined,
    pattern
      ? sql`(s.receipt_no ilike ${pattern} or p.prescription_no ilike ${pattern} or s.patient_name_snapshot ilike ${pattern}
          or s.medical_record_no_snapshot ilike ${pattern} or exists (
            select 1 from dispensing_event_items i
            where i.dispensing_event_id = de.id and i.medicine_name_snapshot ilike ${pattern}))`
      : undefined,
    ...withinWibDates(sql`de.dispensed_at`, query.dateFrom, query.dateTo),
  ]);
  const result = await db.execute<EventRow>(sql`
    ${select(countOf(source, filter))} ${filter}
    order by de.dispensed_at desc, de.id
    ${limitOffset(query)}
  `);
  return result.rows;
}

export async function findEvent(db: Executor, id: string) {
  const result = await db.execute<EventRow>(sql`${select(sql`1`)} where de.id = ${id}`);
  return result.rows[0];
}

export async function listEventItems(db: Executor, eventIds: readonly string[]) {
  if (eventIds.length === 0) return [];
  const result = await db.execute<EventItemRow>(sql`
    select i.dispensing_event_id, i.prescription_item_id, i.medicine_name_snapshot as medicine_name,
      i.unit_label_snapshot as unit, i.qty_dispensed, i.remaining_after
    from dispensing_event_items i
    join prescription_items pi on pi.id = i.prescription_item_id
    where ${inIds(sql`i.dispensing_event_id`, eventIds)}
    order by pi.sort_order, i.id
  `);
  return result.rows;
}

export interface ApographItemRow extends Record<string, unknown> {
  medicine_name: string;
  unit: string;
  dosage_instruction: string | null;
  quantity_prescribed: string;
  dispensed_now: string;
  dispensed_total: string;
}

/**
 * Keadaan setiap item resep sesaat setelah penyerahan tertentu, sehingga salinan yang dicetak ulang tidak berubah
 * oleh penyerahan berikutnya. Penyerahan yang di-void tidak dihitung, kecuali penyerahan yang sedang dicetak.
 */
export async function apographItems(db: Executor, event: { id: string; prescriptionId: string; eventNo: number }) {
  const result = await db.execute<ApographItemRow>(sql`
    select pi.medicine_name_snapshot as medicine_name, pi.unit_label_snapshot as unit, pi.dosage_instruction,
      pi.quantity_prescribed,
      coalesce(sum(i.qty_dispensed) filter (where de.id = ${event.id}), 0) as dispensed_now,
      coalesce(sum(i.qty_dispensed) filter (where de.id = ${event.id} or de.status = 'COMPLETED'), 0) as dispensed_total
    from prescription_items pi
    left join dispensing_event_items i on i.prescription_item_id = pi.id
    left join dispensing_events de on de.id = i.dispensing_event_id and de.event_no <= ${event.eventNo}
    where pi.prescription_id = ${event.prescriptionId} and pi.removed_at is null
    group by pi.id
    order by pi.sort_order, pi.id
  `);
  return result.rows;
}
