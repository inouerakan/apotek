import type { Executor } from "../db/client.js";
import { auditLogs } from "../db/schema/index.js";
import type { PublicContext } from "./context.js";

const SECRET_KEY = /password|token|secret|authorization|cookie/i;

/** Menyiapkan data untuk disimpan: bigint menjadi string, rahasia dan NIK disamarkan. */
export function redact(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(redact);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !SECRET_KEY.test(key))
      .map(([key, inner]) => [key, key === "nik" && typeof inner === "string" ? maskNik(inner) : redact(inner)]),
  );
}

export const maskNik = (nik: string | null) => (nik ? `${"•".repeat(12)}${nik.slice(-4)}` : null);

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  /** Untuk kejadian sebelum login selesai; selain itu diambil dari konteks. */
  actorUserId?: string | null;
}

/** Panggil di dalam transaksi yang sama dengan perubahan yang dicatat. */
export async function audit(
  executor: Executor,
  ctx: PublicContext & { actor?: { userId: string } },
  entry: AuditEntry,
): Promise<void> {
  await executor.insert(auditLogs).values({
    actorUserId: entry.actorUserId ?? ctx.actor?.userId ?? null,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    beforeJson: entry.before === undefined ? null : redact(entry.before),
    afterJson: entry.after === undefined ? null : redact(entry.after),
    reason: entry.reason ?? null,
    requestId: ctx.requestId,
    ipAddress: ctx.ip,
    userAgent: ctx.userAgent?.slice(0, 300) ?? null,
    createdAt: ctx.now,
  });
}
