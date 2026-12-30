import { and, desc, eq, notInArray, sql } from "drizzle-orm";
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

/** Nama objeknya saat ini, supaya jejak tanpa isi (arsip, reset kata sandi) tetap bisa dibaca. */
const entityLabel = sql<string | null>`case ${auditLogs.entityType}
  when 'user' then (select username from users where id = ${auditLogs.entityId}::uuid)
  when 'role' then ${auditLogs.entityId}
  when 'doctor' then (select name from doctors where id = ${auditLogs.entityId}::uuid)
  when 'patient' then (select medical_record_no || ' ' || name from patients where id = ${auditLogs.entityId}::uuid)
  when 'medicine' then (select name from medicines where id = ${auditLogs.entityId}::uuid)
  when 'medicine_price' then (select m.name from medicine_prices p join medicines m on m.id = p.medicine_id where p.id = ${auditLogs.entityId}::uuid)
  when 'unit' then (select name from units where id = ${auditLogs.entityId}::uuid)
  when 'supplier' then (select name from suppliers where id = ${auditLogs.entityId}::uuid)
  when 'purchase_invoice' then (select invoice_no from purchase_invoices where id = ${auditLogs.entityId}::uuid)
  when 'purchase_order' then (select order_no from purchase_orders where id = ${auditLogs.entityId}::uuid)
  when 'inventory_batch' then (select m.name || ' ' || coalesce(b.batch_no, '') from inventory_batches b join medicines m on m.id = b.medicine_id where b.id = ${auditLogs.entityId}::uuid)
  when 'inventory_adjustment' then (select adjustment_no from inventory_adjustments where id = ${auditLogs.entityId}::uuid)
  when 'prescription' then (select prescription_no from prescriptions where id = ${auditLogs.entityId}::uuid)
  when 'dispensing_event' then (select p.prescription_no || ' ke-' || e.event_no from dispensing_events e join prescriptions p on p.id = e.prescription_id where e.id = ${auditLogs.entityId}::uuid)
  when 'sale' then (select receipt_no from sales where id = ${auditLogs.entityId}::uuid)
  when 'export' then (select file_name from export_jobs where id = ${auditLogs.entityId}::uuid)
  when 'backup' then (select file_key from backup_runs where id = ${auditLogs.entityId}::uuid)
  when 'restore_drill' then (select file_name from restore_drills where id = ${auditLogs.entityId}::uuid)
end`;

async function listAuditLogs(ctx: Context, query: z.output<typeof listQuery>) {
  const hidden = hiddenEntityTypes(ctx);
  const filter = and(
    hidden.length > 0 ? notInArray(auditLogs.entityType, hidden) : undefined,
    query.action ? eq(auditLogs.action, query.action) : undefined,
    query.entityType ? eq(auditLogs.entityType, query.entityType) : undefined,
    query.entityId ? eq(auditLogs.entityId, query.entityId) : undefined,
    query.actorUserId ? eq(auditLogs.actorUserId, query.actorUserId) : undefined,
    ...withinWibDates(auditLogs.createdAt, query.dateFrom, query.dateTo),
  );
  const rows = await ctx.db
    .select({
      id: auditLogs.id,
      created_at: auditLogs.createdAt,
      action: auditLogs.action,
      entity_type: auditLogs.entityType,
      entity_id: auditLogs.entityId,
      entity_label: entityLabel,
      actor_name: users.displayName,
      actor_username: users.username,
      reason: auditLogs.reason,
      before: auditLogs.beforeJson,
      after: auditLogs.afterJson,
      ip_address: auditLogs.ipAddress,
      total: ctx.db.$count(auditLogs, filter),
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorUserId))
    .where(filter)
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
