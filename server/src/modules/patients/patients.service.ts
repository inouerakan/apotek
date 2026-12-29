import { and, asc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { audit, maskNik } from "../../common/audit.js";
import { can, type Context } from "../../common/context.js";
import { invalid, notFound } from "../../common/errors.js";
import { inTransaction, type Executor, type Tx } from "../../db/client.js";
import { patients } from "../../db/schema/index.js";
import { contains, pageOf, totalRows } from "../../db/sql.js";
import type { CreatePatientInput, ListPatientsQuery, UpdatePatientInput } from "./patients.schemas.js";

export type Patient = typeof patients.$inferSelect;

/** NIK, alamat, dan catatan hanya untuk yang mengelola data pasien; selain itu NIK disamarkan. */
export function patientDto(ctx: Context, patient: Patient) {
  return {
    id: patient.id,
    medical_record_no: patient.medicalRecordNo,
    name: patient.name,
    nik_masked: maskNik(patient.nik),
    birth_date: patient.birthDate,
    gender: patient.gender,
    phone: patient.phone,
    is_archived: patient.isArchived,
    created_at: patient.createdAt,
    updated_at: patient.updatedAt,
    ...(can(ctx, "patients.update") ? { nik: patient.nik, address: patient.address, notes: patient.notes } : {}),
  };
}

/**
 * Jumlah resep yang boleh dilihat pengguna ini, atau null bila ia tidak boleh membaca resep: angka 0 akan terbaca
 * sebagai "belum punya resep". Nama tabel ditulis sendiri: untuk kueri satu tabel Drizzle hanya menulis "id", yang
 * di dalam subkueri ini berarti id resep, bukan id pasien.
 */
function prescriptionCount(ctx: Context): SQL<number | null> {
  const readsAll = can(ctx, "prescriptions.read.all");
  if (!readsAll && !can(ctx, "prescriptions.read.own")) return sql`null::int`;
  const visible = readsAll ? sql`true` : sql`rx.doctor_id = ${ctx.actor.doctorId}`;
  return sql<number>`(select count(*)::int from prescriptions rx where rx.patient_id = patients.id and ${visible})`;
}

export async function findPatient(db: Executor, id: string): Promise<Patient> {
  const [patient] = await db.select().from(patients).where(eq(patients.id, id));
  if (!patient) throw notFound("Pasien");
  return patient;
}

export async function listPatients(ctx: Context, query: ListPatientsQuery) {
  const { search } = query;
  const matches = search
    ? or(
        ilike(patients.medicalRecordNo, contains(search)),
        ilike(patients.name, contains(search)),
        ilike(patients.phone, contains(search)),
        can(ctx, "patients.update") ? eq(patients.nik, search) : undefined,
      )
    : undefined;
  const rows = await ctx.db
    .select({ patient: patients, prescriptionCount: prescriptionCount(ctx), total: totalRows })
    .from(patients)
    .where(and(eq(patients.isArchived, query.archived), matches))
    .orderBy(
      // No. RM yang persis sama selalu paling atas.
      sql`upper(${patients.medicalRecordNo}) = ${search?.toUpperCase() ?? ""} desc`,
      sql`lower(${patients.name})`,
      asc(patients.medicalRecordNo),
    )
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);
  return pageOf(rows, query, (row) => ({
    ...patientDto(ctx, row.patient),
    prescription_count: row.prescriptionCount,
  }));
}

export const getPatient = async (ctx: Context, id: string) => patientDto(ctx, await findPatient(ctx.db, id));

/** Nomor berikutnya dari sequence, melewati nomor yang pernah diketik manual. */
async function nextMedicalRecordNo(tx: Tx): Promise<string> {
  for (;;) {
    const result = await tx.execute<{ no: string; taken: boolean }>(sql`
      with next as (select 'RM-' || lpad(nextval('medical_record_no_seq')::text, 6, '0') as no)
      select no, exists (select 1 from patients where upper(medical_record_no) = no) as taken from next
    `);
    const next = result.rows[0]!;
    if (!next.taken) return next.no;
  }
}

const rejectFutureBirth = (ctx: Context, birthDate: string | null | undefined) => {
  if (birthDate && birthDate > ctx.today) {
    throw invalid("Tanggal lahir tidak boleh di masa depan.", { birthDate: "Tidak boleh di masa depan." });
  }
};

export async function createPatient(ctx: Context, input: CreatePatientInput) {
  rejectFutureBirth(ctx, input.birthDate);
  return inTransaction(ctx.db, async (tx) => {
    const [created] = await tx
      .insert(patients)
      .values({
        ...input,
        medicalRecordNo: input.medicalRecordNo ?? (await nextMedicalRecordNo(tx)),
        createdBy: ctx.actor.userId,
        updatedBy: ctx.actor.userId,
      })
      .returning();
    await audit(tx, ctx, { action: "patient.create", entityType: "patient", entityId: created!.id, after: created });
    return patientDto(ctx, created!);
  });
}

async function change(ctx: Context, id: string, action: string, changes: Partial<typeof patients.$inferInsert>) {
  return inTransaction(ctx.db, async (tx) => {
    const [before] = await tx.select().from(patients).where(eq(patients.id, id)).for("update");
    if (!before) throw notFound("Pasien");
    const [after] = await tx
      .update(patients)
      .set({ ...changes, updatedAt: ctx.now, updatedBy: ctx.actor.userId })
      .where(eq(patients.id, id))
      .returning();
    await audit(tx, ctx, { action, entityType: "patient", entityId: id, before, after });
    return patientDto(ctx, after!);
  });
}

export async function updatePatient(ctx: Context, id: string, input: UpdatePatientInput) {
  rejectFutureBirth(ctx, input.birthDate);
  return change(ctx, id, "patient.update", input);
}

export const archivePatient = (ctx: Context, id: string) => change(ctx, id, "patient.archive", { isArchived: true });
export const restorePatient = (ctx: Context, id: string) => change(ctx, id, "patient.restore", { isArchived: false });
