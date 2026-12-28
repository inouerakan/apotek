import { and, eq, ilike, or, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit } from "../../common/audit.js";
import { requirePermission, type Context } from "../../common/context.js";
import { invalid, notFound } from "../../common/errors.js";
import { defineRoutes } from "../../common/route.js";
import { idParams, optionalText, pagination, queryFlag, requiredText, search, uuid } from "../../common/validation.js";
import { inTransaction } from "../../db/client.js";
import { doctors, roles, userRoles, users } from "../../db/schema/index.js";
import { contains, pageOf, totalRows } from "../../db/sql.js";

const listQuery = z.strictObject({ ...pagination, search, active: queryFlag.optional() });
const fields = {
  licenseNo: optionalText("Nomor SIP", 60),
  phone: optionalText("Telepon", 30),
  /** Akun login dokter; null untuk melepas. */
  userId: uuid.nullish(),
};
const createBody = z.strictObject({ name: requiredText("Nama dokter", 120), ...fields });
const updateBody = z.strictObject({
  name: requiredText("Nama dokter", 120).optional(),
  isActive: z.boolean().optional(),
  ...fields,
});

const doctorDto = (doctor: typeof doctors.$inferSelect, username: string | null) => ({
  id: doctor.id,
  name: doctor.name,
  license_no: doctor.licenseNo,
  phone: doctor.phone,
  is_active: doctor.isActive,
  user_id: doctor.userId,
  username,
  created_at: doctor.createdAt,
  updated_at: doctor.updatedAt,
});

async function listDoctors(ctx: Context, query: z.output<typeof listQuery>) {
  const rows = await ctx.db
    .select({ doctor: doctors, username: users.username, total: totalRows })
    .from(doctors)
    .leftJoin(users, eq(users.id, doctors.userId))
    .where(
      and(
        query.active === undefined ? undefined : eq(doctors.isActive, query.active),
        query.search
          ? or(ilike(doctors.name, contains(query.search)), ilike(doctors.licenseNo, contains(query.search)))
          : undefined,
      ),
    )
    .orderBy(sql`lower(${doctors.name})`, doctors.id)
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);
  return pageOf(rows, query, (row) => doctorDto(row.doctor, row.username));
}

/** Menghubungkan akun memberi akses ke resep dokter itu, jadi butuh hak mengatur role. */
async function assertLinkable(ctx: Context, userId: string) {
  requirePermission(ctx, "roles.manage");
  const [user] = await ctx.db
    .select({ id: users.id })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(eq(users.id, userId), eq(roles.code, "DOCTOR")));
  if (!user) throw invalid("Akun harus memiliki role Dokter.", { userId: "Akun harus memiliki role Dokter." });
}

async function readDoctor(ctx: Context, id: string) {
  const [row] = await ctx.db
    .select({ doctor: doctors, username: users.username })
    .from(doctors)
    .leftJoin(users, eq(users.id, doctors.userId))
    .where(eq(doctors.id, id));
  if (!row) throw notFound("Dokter");
  return doctorDto(row.doctor, row.username);
}

async function createDoctor(ctx: Context, input: z.output<typeof createBody>) {
  if (input.userId) await assertLinkable(ctx, input.userId);
  const id = await inTransaction(ctx.db, async (tx) => {
    const [created] = await tx.insert(doctors).values(input).returning();
    await audit(tx, ctx, { action: "doctor.create", entityType: "doctor", entityId: created!.id, after: created });
    return created!.id;
  });
  return readDoctor(ctx, id);
}

async function updateDoctor(ctx: Context, id: string, input: z.output<typeof updateBody>) {
  if (input.userId) await assertLinkable(ctx, input.userId);
  if (input.userId === null) requirePermission(ctx, "roles.manage");
  await inTransaction(ctx.db, async (tx) => {
    const [before] = await tx.select().from(doctors).where(eq(doctors.id, id)).for("update");
    if (!before) throw notFound("Dokter");
    const [after] = await tx
      .update(doctors)
      .set({ ...input, updatedAt: ctx.now })
      .where(eq(doctors.id, id))
      .returning();
    await audit(tx, ctx, { action: "doctor.update", entityType: "doctor", entityId: id, before, after });
  });
  return readDoctor(ctx, id);
}

export function doctorRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Dokter");
  route({
    method: "GET",
    url: "/doctors",
    access: "doctors.read",
    summary: "Daftar dokter",
    query: listQuery,
    handler: ({ ctx, query }) => listDoctors(ctx, query),
  });
  route({
    method: "POST",
    url: "/doctors",
    access: "doctors.manage",
    summary: "Menambah dokter",
    body: createBody,
    status: 201,
    handler: ({ ctx, body }) => createDoctor(ctx, body),
  });
  route({
    method: "PATCH",
    url: "/doctors/:id",
    access: "doctors.manage",
    summary: "Mengubah dokter atau akun login-nya",
    params: idParams,
    body: updateBody,
    handler: ({ ctx, params, body }) => updateDoctor(ctx, params.id, body),
  });
}
