import { and, desc, eq, notInArray, sql, type SQL } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { can, type Context } from "../../common/context.js";
import { withinWibDates } from "../../common/dates.js";
import { defineRoutes } from "../../common/route.js";
import { dateRange, Page, pagination, uuid } from "../../common/validation.js";
import { auditLogs, users } from "../../db/schema/index.js";

const listQuery = z.strictObject({
  ...pagination,
  ...dateRange,
  action: z.string().max(60).optional(),
  entityType: z.string().max(60).optional(),
  entityId: z.string().max(60).optional(),
  actorUserId: uuid.optional(),
});

/** Tanpa hak kelola role, jejak akun dan sistem tidak terlihat; tanpa hak harga, jejak biaya tidak terlihat. */
function hiddenEntityTypes(ctx: Context): string[] {
  return [
    ...(can(ctx, "roles.manage") ? [] : ["user", "role", "backup"]),
    ...(can(ctx, "pricing.read") ? [] : ["medicine_price", "purchase_invoice"]),
  ];
}

async function listAuditLogs(ctx: Context, query: z.output<typeof listQuery>) {
  const hidden = hiddenEntityTypes(ctx);
  const conditions: (SQL | undefined)[] = [
    hidden.length > 0 ? notInArray(auditLogs.entityType, hidden) : undefined,
    query.action ? eq(auditLogs.action, query.action) : undefined,
    query.entityType ? eq(auditLogs.entityType, query.entityType) : undefined,
    query.entityId ? eq(auditLogs.entityId, query.entityId) : undefined,
    query.actorUserId ? eq(auditLogs.actorUserId, query.actorUserId) : undefined,
    ...withinWibDates(auditLogs.createdAt, query.dateFrom, query.dateTo),
  ];
  const rows = await ctx.db
    .select({
      id: auditLogs.id,
      created_at: auditLogs.createdAt,
      action: auditLogs.action,
      entity_type: auditLogs.entityType,
      entity_id: auditLogs.entityId,
      actor_name: users.displayName,
      actor_username: users.username,
      reason: auditLogs.reason,
      before: auditLogs.beforeJson,
      after: auditLogs.afterJson,
      ip_address: auditLogs.ipAddress,
      total: sql<number>`(count(*) over())::int`,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorUserId))
    .where(and(...conditions))
    .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);
  return new Page(rows.map(({ total: _, ...row }) => row), rows[0]?.total ?? 0, query.page, query.pageSize);
}

export function auditRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Audit");
  route({
    method: "GET",
    url: "/audit-logs",
    access: "audit.read",
    summary: "Jejak audit",
    query: listQuery,
    handler: ({ ctx, query }) => listAuditLogs(ctx, query),
  });
}
