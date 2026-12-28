import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { inTransaction, type Tx } from "../db/client.js";
import { idempotencyKeys } from "../db/schema/index.js";
import type { Context } from "./context.js";
import { AppError } from "./errors.js";

export interface IdempotencyInput {
  key: string;
  requestHash: string;
}

const RETENTION_MS = 72 * 3_600_000;

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value).filter(([, inner]) => inner !== undefined);
    entries.sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([key, inner]) => `${JSON.stringify(key)}:${stableStringify(inner)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export const hashRequest = (parts: unknown[]) => createHash("sha256").update(stableStringify(parts)).digest("hex");

/**
 * Menjalankan `work` tepat sekali per kunci.
 *
 * Baris kunci ditulis di transaksi yang sama dengan pekerjaannya. Permintaan kembar yang datang bersamaan
 * menunggu pada unique constraint, lalu menerima hasil yang sudah tersimpan. Bila `work` gagal, kuncinya ikut
 * di-rollback sehingga pengguna dapat mencoba lagi.
 */
export function runIdempotent<T>(
  ctx: Context,
  scope: string,
  input: IdempotencyInput,
  work: (tx: Tx) => Promise<T>,
): Promise<T> {
  return inTransaction(ctx.db, async (tx) => {
    const claimed = await tx
      .insert(idempotencyKeys)
      .values({
        scope,
        key: input.key,
        requestHash: input.requestHash,
        expiresAt: new Date(ctx.now.getTime() + RETENTION_MS),
      })
      .onConflictDoNothing()
      .returning({ id: idempotencyKeys.id });

    const [claim] = claimed;
    if (!claim) {
      const [stored] = await tx
        .select()
        .from(idempotencyKeys)
        .where(and(eq(idempotencyKeys.scope, scope), eq(idempotencyKeys.key, input.key)));
      if (stored?.requestHash !== input.requestHash) {
        throw new AppError("IDEMPOTENCY_CONFLICT", "Kunci transaksi ini sudah dipakai untuk isi yang berbeda.");
      }
      return stored.responseJson as T;
    }

    const result = await work(tx);
    await tx
      .update(idempotencyKeys)
      .set({ responseJson: result, statusCode: 200 })
      .where(eq(idempotencyKeys.id, claim.id));
    return result;
  });
}
