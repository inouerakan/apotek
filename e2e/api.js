/**
 * API untuk tes E2E: membuat ulang database apotek_e2e, mengisinya dengan data contoh, lalu menjalankan server.
 * Butuh TEST_ADMIN_DATABASE_URL (superuser PostgreSQL khusus tes), sama seperti tes server.
 */
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import process from "node:process";
import { API_ORIGIN, PASSWORD, WEB_ORIGIN } from "./settings.js";

const DATABASE = "apotek_e2e";
const server = fileURLToPath(new URL("../server/", import.meta.url));
const artifacts = fileURLToPath(new URL(".artifacts/", import.meta.url));
const pg = createRequire(new URL("../server/package.json", import.meta.url))("pg");

const adminUrl = process.env.TEST_ADMIN_DATABASE_URL;
if (!adminUrl) throw new Error("Isi TEST_ADMIN_DATABASE_URL (superuser PostgreSQL khusus tes).");

function urlFor(role) {
  const url = new URL(adminUrl);
  url.pathname = `/${DATABASE}`;
  url.username = `${DATABASE}_${role}`;
  url.password = `e2e-only-${role}`;
  return url.href;
}

const env = {
  ...process.env,
  NODE_ENV: "test",
  LOG_LEVEL: "warn",
  HOST: "127.0.0.1",
  PORT: new URL(API_ORIGIN).port,
  APP_ORIGIN: `${WEB_ORIGIN},http://tauri.localhost`,
  ADMIN_DATABASE_URL: adminUrl,
  MIGRATION_DATABASE_URL: urlFor("owner"),
  DATABASE_URL: urlFor("app"),
  BACKUP_DATABASE_URL: urlFor("backup"),
  ACCESS_TOKEN_SECRET: randomBytes(32).toString("hex"),
  REFRESH_TOKEN_SECRET: randomBytes(32).toString("hex"),
  // Semua perangkat tes datang dari satu alamat dan bekerja jauh lebih cepat daripada petugas.
  RATE_LIMIT_PER_MINUTE: "6000",
  EXPORT_DIR: `${artifacts}exports`,
  BACKUP_DIR: `${artifacts}backups`,
  SEED_PASSWORD: PASSWORD,
};

const client = new pg.Client({ connectionString: adminUrl });
await client.connect();
await client.query(`DROP DATABASE IF EXISTS ${DATABASE} WITH (FORCE)`);
await client.end();

const node = (script) => [process.execPath, ["--import", "tsx", script], { cwd: server, env, stdio: "inherit" }];
for (const script of ["src/scripts/db-provision.ts", "src/scripts/migrate.ts", "src/db/seed.ts"]) {
  const { status } = spawnSync(...node(script));
  if (status !== 0) process.exit(status ?? 1);
}
const api = spawn(...node("src/server.ts"));
api.on("exit", (code) => process.exit(code ?? 1));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => api.kill(signal));
