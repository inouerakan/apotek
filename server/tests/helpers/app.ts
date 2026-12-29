import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { inject } from "vitest";
import { buildApp } from "../../src/app.js";
import type { RoleCode } from "../../src/common/permissions.js";
import { loadConfig } from "../../src/config/env.js";
import { createDatabase, type Database } from "../../src/db/client.js";
import { roles, userRoles, users } from "../../src/db/schema/index.js";
import { hashPassword } from "../../src/modules/auth/passwords.js";
import { urlFor } from "./global-setup.js";

export const PASSWORD = "Sintetis-Uji-2026";
export const ORIGIN = "http://localhost:1420";

/** Untuk tes yang memajukan jam melewati masa berlaku sesi biasa. */
export const LONG_SESSION = { ACCESS_TOKEN_TTL: "900d", REFRESH_TOKEN_TTL: "900d" };

let passwordHash: Promise<string> | undefined;

export interface Reply {
  status: number;
  body: any;
  /** Isi asli, untuk unduhan berkas. */
  raw: Buffer;
  headers: Record<string, unknown>;
}

export interface Session {
  userId: string;
  token: string;
  get: (path: string) => Promise<Reply>;
  post: (path: string, body?: unknown, headers?: Record<string, string>) => Promise<Reply>;
  patch: (path: string, body: unknown) => Promise<Reply>;
  put: (path: string, body: unknown) => Promise<Reply>;
  /** POST dengan Idempotency-Key; kunci baru bila tidak disebut. */
  submit: (path: string, body?: unknown, key?: string) => Promise<Reply>;
}

export interface TestApp {
  app: FastifyInstance;
  database: Database;
  /** Koneksi pemilik tabel, untuk memeriksa isi database secara langsung. */
  owner: pg.Pool;
  setNow: (instant: string) => void;
  advance: (ms: number) => void;
  as: (roles: RoleCode | RoleCode[], options?: { username?: string }) => Promise<Session>;
  request: (method: string, path: string, options?: { body?: unknown; headers?: Record<string, string> }) => Promise<Reply>;
  urls: { admin: string; owner: string; app: string; backup: string };
  close: () => Promise<void>;
}

/** Aplikasi lengkap di atas salinan database templat, terhubung sebagai role aplikasi non-superuser. */
export async function createTestApp(env: Record<string, string> = {}): Promise<TestApp> {
  const adminUrl = inject("adminUrl");
  const name = `apotek_test_${randomBytes(6).toString("hex")}`;
  const urls = {
    admin: urlFor(adminUrl, name, "admin"),
    owner: urlFor(adminUrl, name, "owner"),
    app: urlFor(adminUrl, name, "app"),
    backup: urlFor(adminUrl, name, "backup"),
  };

  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name} TEMPLATE ${inject("template")} OWNER apotek_test_owner`);
  await admin.query(`GRANT CONNECT ON DATABASE ${name} TO apotek_test_app, apotek_test_backup`);

  const files = mkdtempSync(join(tmpdir(), "apotek-test-"));
  const config = loadConfig({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    DATABASE_URL: urls.app,
    BACKUP_DATABASE_URL: urls.backup,
    ACCESS_TOKEN_SECRET: randomBytes(32).toString("hex"),
    REFRESH_TOKEN_SECRET: randomBytes(32).toString("hex"),
    EXPORT_DIR: join(files, "exports"),
    BACKUP_DIR: join(files, "backups"),
    ...env,
  });

  let now = new Date();
  const database = createDatabase(urls.app, { max: 8 });
  const app = await buildApp({
    config,
    database,
    // Maju 1 ms setiap dibaca, supaya urutan kejadian pasti seperti pada jam nyata.
    clock: () => (now = new Date(now.getTime() + 1)),
  });
  const owner = new pg.Pool({ connectionString: urls.owner, max: 2 });

  const request: TestApp["request"] = async (method, path, options = {}) => {
    const response = await app.inject({
      method: method as "GET",
      url: path.startsWith("/health") ? path : `/api/v1${path}`,
      headers: { ...options.headers },
      ...(options.body === undefined ? {} : { payload: options.body as object }),
    });
    let body: unknown = response.body;
    try {
      body = response.json();
    } catch {
      // Unduhan berkas bukan JSON.
    }
    return { status: response.statusCode, body, raw: response.rawPayload, headers: response.headers };
  };

  const as: TestApp["as"] = async (roleCodes, options = {}) => {
    const username = options.username ?? `uji.${randomBytes(4).toString("hex")}`;
    passwordHash ??= hashPassword(PASSWORD);
    const [user] = await database.db
      .insert(users)
      .values({ username, displayName: `Petugas ${username}`, passwordHash: await passwordHash })
      .returning();
    const roleRows = await database.db.select().from(roles).where(inArray(roles.code, [roleCodes].flat()));
    await database.db.insert(userRoles).values(roleRows.map((role) => ({ userId: user!.id, roleId: role.id })));

    const login = await request("POST", "/auth/login", {
      body: { username, password: PASSWORD },
      headers: { "x-client-type": "native" },
    });
    if (login.status !== 200) throw new Error(`Login uji gagal: ${JSON.stringify(login.body)}`);
    const token = login.body.data.access_token as string;
    const authorization = { authorization: `Bearer ${token}` };
    const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
      request(method, path, { body, headers: { ...authorization, ...headers } });
    return {
      userId: user!.id,
      token,
      get: (path) => send("GET", path),
      post: (path, body, headers) => send("POST", path, body, headers),
      patch: (path, body) => send("PATCH", path, body),
      put: (path, body) => send("PUT", path, body),
      submit: (path, body, key = randomUUID()) => send("POST", path, body, { "idempotency-key": key }),
    };
  };

  return {
    app,
    database,
    owner,
    urls,
    request,
    as,
    setNow: (instant) => {
      now = new Date(instant);
    },
    advance: (ms) => {
      now = new Date(now.getTime() + ms);
    },
    close: async () => {
      await app.close();
      await database.close();
      // end() selesai sebelum koneksinya benar-benar tertutup, jadi DROP ... FORCE di bawah bisa memutusnya lebih dulu.
      owner.on("error", () => undefined);
      await owner.end();
      await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await admin.end();
      rmSync(files, { recursive: true, force: true });
    },
  };
}

export async function deactivateDirectly(app: TestApp, userId: string) {
  await app.database.db.update(users).set({ isActive: false }).where(eq(users.id, userId));
}
