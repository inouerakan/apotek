import { and, eq, ilike, or, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit } from "../../common/audit.js";
import type { Context } from "../../common/context.js";
import { notFound } from "../../common/errors.js";
import { defineRoutes } from "../../common/route.js";
import { idParams, optionalText, pagination, queryFlag, requiredText, search } from "../../common/validation.js";
import { inTransaction } from "../../db/client.js";
import { suppliers } from "../../db/schema/index.js";
import { contains, pageOf, totalRows } from "../../db/sql.js";

const listQuery = z.strictObject({ ...pagination, search, active: queryFlag.optional() });
const fields = {
  phone: optionalText("Telepon", 30),
  email: z
    .union([z.email("Format email tidak valid."), z.literal("")])
    .nullish()
    .transform((value) => (value === undefined ? undefined : value || null)),
  address: optionalText("Alamat", 300),
  taxId: optionalText("NPWP", 40),
};
const createBody = z.strictObject({ name: requiredText("Nama supplier", 160), ...fields });
const updateBody = z.strictObject({
  name: requiredText("Nama supplier", 160).optional(),
  isActive: z.boolean().optional(),
  ...fields,
});

const supplierDto = (supplier: typeof suppliers.$inferSelect) => ({
  id: supplier.id,
  name: supplier.name,
  phone: supplier.phone,
  email: supplier.email,
  address: supplier.address,
  tax_id: supplier.taxId,
  is_active: supplier.isActive,
  created_at: supplier.createdAt,
  updated_at: supplier.updatedAt,
});

async function listSuppliers(ctx: Context, query: z.output<typeof listQuery>) {
  const rows = await ctx.db
    .select({ supplier: suppliers, total: totalRows })
    .from(suppliers)
    .where(
      and(
        query.active === undefined ? undefined : eq(suppliers.isActive, query.active),
        query.search
          ? or(ilike(suppliers.name, contains(query.search)), ilike(suppliers.phone, contains(query.search)))
          : undefined,
      ),
    )
    .orderBy(sql`lower(${suppliers.name})`, suppliers.id)
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);
  return pageOf(rows, query, (row) => supplierDto(row.supplier));
}

const createSupplier = (ctx: Context, input: z.output<typeof createBody>) =>
  inTransaction(ctx.db, async (tx) => {
    const [created] = await tx.insert(suppliers).values(input).returning();
    await audit(tx, ctx, { action: "supplier.create", entityType: "supplier", entityId: created!.id, after: created });
    return supplierDto(created!);
  });

const updateSupplier = (ctx: Context, id: string, input: z.output<typeof updateBody>) =>
  inTransaction(ctx.db, async (tx) => {
    const [before] = await tx.select().from(suppliers).where(eq(suppliers.id, id)).for("update");
    if (!before) throw notFound("Supplier");
    const [after] = await tx
      .update(suppliers)
      .set({ ...input, updatedAt: ctx.now })
      .where(eq(suppliers.id, id))
      .returning();
    await audit(tx, ctx, { action: "supplier.update", entityType: "supplier", entityId: id, before, after });
    return supplierDto(after!);
  });

export function supplierRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Supplier");
  route({
    method: "GET",
    url: "/suppliers",
    access: "suppliers.read",
    summary: "Daftar supplier",
    query: listQuery,
    handler: ({ ctx, query }) => listSuppliers(ctx, query),
  });
  route({
    method: "POST",
    url: "/suppliers",
    access: "suppliers.manage",
    summary: "Menambah supplier",
    body: createBody,
    status: 201,
    handler: ({ ctx, body }) => createSupplier(ctx, body),
  });
  route({
    method: "PATCH",
    url: "/suppliers/:id",
    access: "suppliers.manage",
    summary: "Mengubah atau menonaktifkan supplier",
    params: idParams,
    body: updateBody,
    handler: ({ ctx, params, body }) => updateSupplier(ctx, params.id, body),
  });
}
