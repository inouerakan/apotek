import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { publicContext } from "../../common/route.js";
import { MIGRATIONS_FOLDER } from "../../db/migrate.js";

interface Journal {
  entries: { when: number }[];
}

const journal = JSON.parse(readFileSync(join(MIGRATIONS_FOLDER, "meta/_journal.json"), "utf8")) as Journal;
/** Versi skema yang dibutuhkan kode ini. */
export const EXPECTED_SCHEMA_VERSION = journal.entries.at(-1)!.when;

export async function schemaVersion(db: ReturnType<typeof publicContext>["db"]): Promise<number> {
  const result = await db.execute<{ version: string | null }>(
    sql`select max(created_at)::text as version from drizzle.__drizzle_migrations`,
  );
  return Number(result.rows[0]?.version ?? 0);
}

/** Di luar prefix API agar mudah dipantau oleh Nginx dan layanan uptime. */
export function healthRoutes(app: FastifyInstance) {
  app.get("/health/live", { config: { access: "public", rateLimit: false } }, () => ({
    ok: true,
    data: { status: "live" },
  }));

  app.get("/health/ready", { config: { access: "public" } }, async (request, reply) => {
    try {
      const version = await schemaVersion(app.deps.database.db);
      if (version === EXPECTED_SCHEMA_VERSION) return { ok: true, data: { status: "ready" } };
      request.log.error({ version, expected: EXPECTED_SCHEMA_VERSION }, "versi skema tidak cocok");
    } catch (error) {
      request.log.error({ err: error }, "database tidak siap");
    }
    return reply.code(503).send({ ok: false, code: "SERVICE_UNAVAILABLE", error: "Server belum siap." });
  });
}
