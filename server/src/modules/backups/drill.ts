import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { buildApp } from "../../app.js";
import { loadConfig } from "../../config/env.js";
import { createDatabase } from "../../db/client.js";
import { migrateDatabase, roleOf } from "../../db/migrate.js";
import { provisionDatabase } from "../../db/provision.js";
import { roles, userRoles, users } from "../../db/schema/index.js";
import { hashPassword } from "../auth/passwords.js";
import type { RecordDrillInput } from "./backups.schemas.js";
import { openArchive, restoreArchive, StepLog, type Step } from "./restore.js";

const SMOKE_PATHS = [
  "/auth/me",
  "/dashboard/summary?range=30d",
  "/patients",
  "/medicines",
  "/inventory/stock",
  "/inventory/reconciliation",
  "/purchase-invoices",
  "/prescriptions",
  "/dispensing-events",
  "/sales",
  "/reports/profit",
  "/audit-logs",
];

/** Menjalankan aplikasi di atas database hasil restore, masuk sebagai admin sementara, lalu membuka modul utamanya. */
async function smokeTest(appUrl: string): Promise<string> {
  const config = loadConfig({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    DATABASE_URL: appUrl,
    ACCESS_TOKEN_SECRET: randomBytes(32).toString("hex"),
    REFRESH_TOKEN_SECRET: randomBytes(32).toString("hex"),
    EXPORT_DIR: join(tmpdir(), "apotek-drill"),
  });
  const database = createDatabase(appUrl, { max: 4 });
  const app = await buildApp({ config, database });
  try {
    const ready = await app.inject("/health/ready");
    if (ready.statusCode !== 200) throw new Error("Aplikasi tidak siap di atas database hasil restore.");
    const token = await signIn(app);
    for (const path of SMOKE_PATHS) {
      const reply = await app.inject({ url: `/api/v1${path}`, headers: { authorization: `Bearer ${token}` } });
      if (reply.statusCode !== 200) throw new Error(`GET ${path} menjawab ${reply.statusCode}.`);
    }
    return `Login dan ${SMOKE_PATHS.length} modul terbuka normal`;
  } finally {
    await app.close();
    await database.close();
  }
}

/** Akun ini hanya ada di database uji yang dihapus setelah selesai. */
async function signIn(app: FastifyInstance): Promise<string> {
  const { db } = app.deps.database;
  const username = `uji.restore.${randomBytes(3).toString("hex")}`;
  const password = randomBytes(18).toString("base64url");
  const [admin] = await db.select().from(roles).where(eq(roles.code, "ADMIN"));
  const [user] = await db
    .insert(users)
    .values({ username, displayName: "Uji Restore", passwordHash: await hashPassword(password) })
    .returning();
  await db.insert(userRoles).values({ userId: user!.id, roleId: admin!.id });
  const reply = await app.inject({
    method: "POST",
    url: "/api/v1/auth/login",
    headers: { "x-client-type": "native" },
    payload: { username, password },
  });
  if (reply.statusCode !== 200) throw new Error("Login di database hasil restore gagal.");
  return reply.json<{ data: { access_token: string } }>().data.access_token;
}

/**
 * Uji restore lengkap (SDD §13.3) di database sementara yang dihapus lagi setelahnya, berhasil atau tidak.
 * `adminUrl` adalah superuser PostgreSQL khusus uji, bukan server production.
 */
export async function restoreDrill(options: {
  archivePath: string;
  identities: readonly string[];
  adminUrl: string;
  pgBinDir?: string | undefined;
  onStep?: (step: Step) => void;
}): Promise<RecordDrillInput> {
  const startedAt = new Date();
  const start = performance.now();
  const archive = await openArchive(options.archivePath);
  const name = `apotek_drill_${randomBytes(5).toString("hex")}`;
  const urlFor = (role: string) => {
    const url = new URL(options.adminUrl);
    url.pathname = `/${name}`;
    url.username = `${name}_${role}`;
    url.password = randomBytes(18).toString("hex");
    return url.toString();
  };
  const ownerUrl = urlFor("owner");
  const appUrl = urlFor("app");

  const log = new StepLog(options.onStep);
  let ok = false;
  try {
    await provisionDatabase({ adminUrl: options.adminUrl, ownerUrl, appUrl });
    await restoreArchive(log, archive, { ...options, targetUrl: ownerUrl });
    await log.run("Migration ke versi aplikasi ini", async () => {
      await migrateDatabase({ ownerUrl, appRole: roleOf(appUrl) });
      return "Skema dan hak akses siap";
    });
    await log.run("Uji aplikasi", () => smokeTest(appUrl));
    ok = true;
  } catch (error) {
    if (log.steps.every((step) => step.ok)) throw error;
  } finally {
    const admin = new pg.Client({ connectionString: options.adminUrl });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.query(`DROP ROLE IF EXISTS ${name}_owner, ${name}_app`);
    await admin.end();
  }
  return {
    backupId: archive.manifest.backup_id,
    fileName: basename(options.archivePath),
    startedAt: startedAt.toISOString(),
    durationMs: Math.round(performance.now() - start),
    ok,
    steps: log.steps,
  };
}
