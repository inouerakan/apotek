import { sql, type SQL } from "drizzle-orm";
import { can, type Context } from "../../common/context.js";
import { AppError } from "../../common/errors.js";
import type { Executor } from "../../db/client.js";
import { contains, countOf, inIds, iso, limitOffset, totalRows, where } from "../../db/sql.js";
import type { PrescriptionStatus } from "./prescriptions.rules.js";
import type { ListPrescriptionsQuery } from "./prescriptions.schemas.js";

export interface PrescriptionRow extends Record<string, unknown> {
  id: string;
  prescription_no: string;
  patient_id: string;
  patient_name: string;
  medical_record_no: string;
  doctor_id: string;
  doctor_name: string;
  prescription_date: string;
  recorded_at: string;
  valid_until: string | null;
  repeat_schedule: "ONCE" | "MONTHLY";
  period_start: string | null;
  period_end: string | null;
  parent_prescription_id: string | null;
  parent_prescription_no: string | null;
  has_continuation: boolean;
  consultation_fee_snapshot: string;
  consultation_fee_status: string;
  notes: string | null;
  status: PrescriptionStatus;
  cancel_reason: string | null;
  version: number;
  created_by_name: string;
  updated_at: string;
  total: number;
}

export interface PrescriptionItemRow extends Record<string, unknown> {
  id: string;
  prescription_id: string;
  medicine_id: string | null;
  medicine_name_snapshot: string;
  catalog_name: string | null;
  catalog_strength: string | null;
  unit_label_snapshot: string;
  unit_precision: number | null;
  dosage_instruction: string | null;
  quantity_prescribed: string;
  quantity_dispensed: string;
  quantity_remaining: string;
  notes: string | null;
}

/** Padanan SQL dari `effectiveStatus`. */
export const statusSql = (today: string) => sql`case
  when p.status in ('ACTIVE', 'PARTIALLY_DISPENSED') and p.valid_until < ${today} then 'EXPIRED'
  else p.status::text end`;

const isOpen = (today: string) => sql`${statusSql(today)} in ('ACTIVE', 'PARTIALLY_DISPENSED')`;

/**
 * Resep yang boleh dilihat pengguna: semua, milik sendiri, atau yang siap diserahkan (kasir).
 * Dipakai di setiap query, sehingga mengganti UUID di URL tidak membuka resep dokter lain.
 */
export function visibleTo(ctx: Context): SQL {
  if (can(ctx, "prescriptions.read.all")) return sql`true`;
  const rules: SQL[] = [];
  if (can(ctx, "prescriptions.read.own")) {
    if (!ctx.actor.doctorId) throw unlinkedDoctor();
    rules.push(sql`p.doctor_id = ${ctx.actor.doctorId}`);
  }
  if (can(ctx, "dispensing.create")) rules.push(isOpen(ctx.today));
  return rules.length > 0 ? sql`(${sql.join(rules, sql` or `)})` : sql`false`;
}

export const unlinkedDoctor = () =>
  new AppError("CONFLICT", "Akun Anda belum terhubung ke profil dokter. Hubungi admin.");

const source = sql`prescriptions p
  left join patients pt on pt.id = p.patient_id
  left join doctors d on d.id = p.doctor_id
  left join users u on u.id = p.created_by
  left join prescriptions parent on parent.id = p.parent_prescription_id`;

const select = (today: string, total: SQL) => sql`
  select p.id, p.prescription_no, p.patient_id, pt.name as patient_name, pt.medical_record_no, p.doctor_id,
    d.name as doctor_name, p.prescription_date::text as prescription_date, ${iso(sql`p.recorded_at`)} as recorded_at,
    p.valid_until::text as valid_until, p.repeat_schedule, p.period_start::text as period_start,
    p.period_end::text as period_end, p.parent_prescription_id, parent.prescription_no as parent_prescription_no,
    exists (select 1 from prescriptions c where c.parent_prescription_id = p.id and c.status <> 'CANCELLED')
      as has_continuation,
    p.consultation_fee_snapshot, p.consultation_fee_status, p.notes, ${statusSql(today)} as status, p.cancel_reason,
    p.version, u.display_name as created_by_name, ${iso(sql`p.updated_at`)} as updated_at, ${total} as total
  from ${source}
`;

export async function listPrescriptions(ctx: Context, query: ListPrescriptionsQuery) {
  const pattern = query.search ? contains(query.search) : null;
  const { today } = ctx;
  const filter = where([
    visibleTo(ctx),
    query.status === "OPEN" && isOpen(today),
    query.status && query.status !== "OPEN" ? sql`${statusSql(today)} = ${query.status}` : undefined,
    query.patientId ? sql`p.patient_id = ${query.patientId}` : undefined,
    query.doctorId ? sql`p.doctor_id = ${query.doctorId}` : undefined,
    query.dateFrom ? sql`p.prescription_date >= ${query.dateFrom}` : undefined,
    query.dateTo ? sql`p.prescription_date <= ${query.dateTo}` : undefined,
    query.repeatSchedule ? sql`p.repeat_schedule = ${query.repeatSchedule}` : undefined,
    query.periodEndFrom ? sql`p.period_end >= ${query.periodEndFrom}` : undefined,
    query.periodEndTo ? sql`p.period_end <= ${query.periodEndTo}` : undefined,
    query.needsContinuation && needsContinuation,
    pattern
      ? sql`(p.prescription_no ilike ${pattern} or pt.name ilike ${pattern} or pt.medical_record_no ilike ${pattern}
          or d.name ilike ${pattern} or exists (
            select 1 from prescription_items i
            where i.prescription_id = p.id and i.removed_at is null and i.medicine_name_snapshot ilike ${pattern}))`
      : undefined,
  ]);
  const result = await ctx.db.execute<PrescriptionRow>(sql`
    ${select(today, countOf(source, filter))} ${filter}
    order by p.prescription_date desc, p.recorded_at desc, p.id
    ${limitOffset(query)}
  `);
  return result.rows;
}

export async function findPrescription(ctx: Context, db: Executor, id: string) {
  const result = await db.execute<PrescriptionRow>(sql`${select(ctx.today, sql`1`)} where p.id = ${id} and ${visibleTo(ctx)}`);
  return result.rows[0];
}

export interface AttentionRow extends Record<string, unknown> {
  id: string;
  prescription_no: string;
  patient_name: string;
  medical_record_no: string;
  doctor_name: string;
  status: PrescriptionStatus;
  period_end: string | null;
  valid_until: string | null;
  total: number;
}

const needsContinuation = sql`p.repeat_schedule = 'MONTHLY' and p.status not in ('DRAFT', 'CANCELLED', 'ARCHIVED')
  and not exists (select 1 from prescriptions c where c.parent_prescription_id = p.id and c.status <> 'CANCELLED')`;

/** Resep bulanan yang periodenya berakhir tanpa lanjutan, dan resep terbuka yang segera lewat masa berlakunya. */
export async function listAttention(ctx: Context, from: string, until: string, limit: number) {
  const periodEnding = sql`(${needsContinuation} and p.period_end between ${from} and ${until})`;
  const validityEnding = sql`(${isOpen(ctx.today)} and p.valid_until between ${ctx.today} and ${until})`;
  const result = await ctx.db.execute<AttentionRow>(sql`
    select p.id, p.prescription_no, pt.name as patient_name, pt.medical_record_no, d.name as doctor_name,
      ${statusSql(ctx.today)} as status, case when ${periodEnding} then p.period_end::text end as period_end,
      case when ${validityEnding} then p.valid_until::text end as valid_until, ${totalRows} as total
    from prescriptions p
    join patients pt on pt.id = p.patient_id
    join doctors d on d.id = p.doctor_id
    ${where([visibleTo(ctx), sql`(${periodEnding} or ${validityEnding})`])}
    order by least(case when ${periodEnding} then p.period_end end, case when ${validityEnding} then p.valid_until end), p.id
    limit ${limit}
  `);
  return result.rows;
}

/** Jumlah resep yang dibuat per tanggal resep. */
export async function countByDay(ctx: Context, from: string, until: string) {
  const result = await ctx.db.execute<{ date: string; total: number }>(sql`
    select p.prescription_date::text as date, count(*)::int as total from prescriptions p
    ${where([visibleTo(ctx), sql`p.status not in ('DRAFT', 'CANCELLED')`, sql`p.prescription_date between ${from} and ${until}`])}
    group by p.prescription_date
  `);
  return result.rows;
}

/** Resep bulanan pasien yang sama sampai periode tertentu, terbaru lebih dulu. */
export async function monthlyHistory(ctx: Context, patientId: string, untilPeriodStart: string) {
  const result = await ctx.db.execute<PrescriptionRow>(sql`
    ${select(ctx.today, sql`1`)}
    ${where([
      visibleTo(ctx),
      sql`p.patient_id = ${patientId}`,
      sql`p.repeat_schedule = 'MONTHLY'`,
      sql`p.status not in ('DRAFT', 'CANCELLED')`,
      sql`p.period_start <= ${untilPeriodStart}`,
    ])}
    order by p.period_start desc, p.recorded_at desc
    limit 12
  `);
  return result.rows;
}

export async function listItems(db: Executor, prescriptionIds: readonly string[]) {
  if (prescriptionIds.length === 0) return [];
  const result = await db.execute<PrescriptionItemRow>(sql`
    select i.id, i.prescription_id, i.medicine_id, i.medicine_name_snapshot, m.name as catalog_name,
      m.strength as catalog_strength, i.unit_label_snapshot, u.precision_scale as unit_precision,
      i.dosage_instruction, i.quantity_prescribed,
      i.quantity_dispensed, i.quantity_remaining, i.notes
    from prescription_items i
    left join medicines m on m.id = i.medicine_id
    left join units u on u.id = i.unit_id
    where i.removed_at is null and ${inIds(sql`i.prescription_id`, prescriptionIds)}
    order by i.sort_order, i.id
  `);
  return result.rows;
}

/** Instruksi dokter ini dan daftar global lebih dulu, lalu yang paling sering dan paling baru dipakai. */
export async function suggestInstructions(db: Executor, doctorId: string | null, query: string) {
  const isOwn = sql`(doctor_id = ${doctorId}::uuid) is true`;
  const isGlobal = sql`doctor_id is null`;
  const result = await db.execute<{ instruction_text: string; is_own: boolean }>(sql`
    select instruction_text, is_own from (
      select distinct on (normalized_text) instruction_text, use_count, last_used_at, ${isOwn} as is_own, ${isGlobal} as is_global
      from dosage_instruction_history
      where normalized_text like ${contains(query)}
      order by normalized_text, ${isGlobal} desc, ${isOwn} desc, use_count desc
    ) suggestions
    order by is_global desc, is_own desc, last_used_at desc, use_count desc, instruction_text
    limit 20
  `);
  return result.rows;
}

export async function listGlobalInstructions(db: Executor, query: string) {
  const result = await db.execute<{ id: string; instruction_text: string; created_at: string }>(sql`
    select id, instruction_text, ${iso(sql`created_at`)} as created_at
    from dosage_instruction_history
    where doctor_id is null
      ${query ? sql`and normalized_text like ${contains(query)}` : sql``}
    order by lower(instruction_text), id
  `);
  return result.rows;
}

export async function createGlobalInstruction(db: Executor, text: string, normalized: string, now: Date) {
  const result = await db.execute<{ id: string; instruction_text: string; created_at: string }>(sql`
    insert into dosage_instruction_history (doctor_id, instruction_text, normalized_text, last_used_at, created_at)
    values (null, ${text}, ${normalized}, ${now}, ${now})
    on conflict (doctor_id, normalized_text) do update
    set instruction_text = excluded.instruction_text, last_used_at = excluded.last_used_at
    returning id, instruction_text, ${iso(sql`created_at`)} as created_at
  `);
  return result.rows[0]!;
}

export async function deleteGlobalInstruction(db: Executor, id: string) {
  const result = await db.execute<{ id: string; instruction_text: string }>(sql`
    delete from dosage_instruction_history where id = ${id} and doctor_id is null returning id, instruction_text
  `);
  return result.rows[0];
}

/** Hanya teks instruksinya yang disimpan; tidak ada kaitan ke pasien maupun resep. */
export async function rememberInstructions(
  db: Executor,
  doctorId: string,
  instructions: readonly { text: string; normalized: string }[],
  now: Date,
) {
  // Diurutkan supaya dua resep yang disimpan bersamaan mengunci baris dengan urutan yang sama.
  const unique = [...new Map(instructions.map((entry) => [entry.normalized, entry.text]))].toSorted(([a], [b]) =>
    a < b ? -1 : 1,
  );
  for (const [normalized, text] of unique) {
    await db.execute(sql`
      insert into dosage_instruction_history (doctor_id, instruction_text, normalized_text, last_used_at, created_at)
      values (${doctorId}, ${text}, ${normalized}, ${now}, ${now})
      on conflict (doctor_id, normalized_text) do update
      set use_count = dosage_instruction_history.use_count + 1, last_used_at = excluded.last_used_at,
        instruction_text = excluded.instruction_text
    `);
  }
}
