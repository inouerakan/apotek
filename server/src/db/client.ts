import { setTimeout as sleep } from "node:timers/promises";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema/index.js";

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Executor = Db | Tx;

export interface Database {
  db: Db;
  pool: pg.Pool;
  close: () => Promise<void>;
}

export function createDatabase(url: string, options: { max?: number; onError?: (error: Error) => void } = {}): Database {
  const pool = new pg.Pool({
    connectionString: url,
    max: options.max ?? 8,
    application_name: "apotek-api",
    connectionTimeoutMillis: 5_000,
    statement_timeout: 30_000,
    lock_timeout: 10_000,
    idle_in_transaction_session_timeout: 30_000,
  });
  // Koneksi menganggur yang putus tidak boleh menjatuhkan proses.
  pool.on("error", (error) => options.onError?.(error));
  return { db: drizzle({ client: pool, schema }), pool, close: () => pool.end() };
}

/** Error PostgreSQL asli; Drizzle membungkusnya di `cause`. */
export function databaseError(error: unknown): pg.DatabaseError | null {
  for (let current = error, depth = 0; current instanceof Error && depth < 5; current = current.cause, depth++) {
    if (current instanceof pg.DatabaseError) return current;
  }
  return null;
}

const UNREACHABLE = /^(08|57P0|53300|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EPIPE|EHOSTUNREACH)/;
const DISCONNECTED = /^(Connection terminated|timeout exceeded when trying to connect|Client has encountered a connection error)/;

/** Database mati atau koneksinya putus di tengah perintah, jadi hasil perintah terakhir tidak diketahui. */
export function isDatabaseUnreachable(error: unknown): boolean {
  for (let current = error, depth = 0; current instanceof Error && depth < 5; current = current.cause, depth++) {
    const { code = "" } = current as { code?: string };
    if (UNREACHABLE.test(code) || DISCONNECTED.test(current.message)) return true;
  }
  return false;
}

const SERIALIZATION_FAILURE = "40001";
const DEADLOCK_DETECTED = "40P01";
const MAX_ATTEMPTS = 3;

/**
 * Menjalankan `work` dalam satu transaksi. Deadlock dan kegagalan serialisasi diulang terbatas;
 * aman karena percobaan sebelumnya sudah di-rollback seluruhnya.
 */
export async function inTransaction<T>(db: Db, work: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.transaction(work);
    } catch (error) {
      const code = databaseError(error)?.code;
      const retryable = code === SERIALIZATION_FAILURE || code === DEADLOCK_DETECTED;
      if (!retryable || attempt >= MAX_ATTEMPTS) throw error;
      await sleep(25 * attempt + Math.random() * 50);
    }
  }
}
