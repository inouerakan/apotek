import { get } from "node:http";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { migrateDatabase, roleOf } from "../../src/db/migrate.js";
import { createTestApp, ORIGIN, type Session, type TestApp } from "../helpers/app.js";

let t: TestApp;
let admin: Session;

beforeAll(async () => {
  t = await createTestApp();
  admin = await t.as("ADMIN");
});
afterAll(() => t.close());

describe("server", () => {
  it("menjawab health check", async () => {
    expect(await t.request("GET", "/health/live")).toMatchObject({ status: 200, body: { ok: true } });
    expect(await t.request("GET", "/health/ready")).toMatchObject({ status: 200, body: { data: { status: "ready" } } });
  });

  it("memutus sambungan dari luar jaringan yang diizinkan", async () => {
    const lan = await createTestApp({ ALLOWED_CLIENTS: "127.0.0.1/32" });
    const { port } = new URL(await lan.app.listen({ port: 0, host: "127.0.0.1" }));
    const from = (localAddress: string) =>
      new Promise((resolve, reject) => {
        const request = get({ host: "127.0.0.1", port, path: "/health/live", localAddress, agent: false }, (response) => {
          response.resume();
          resolve(response.statusCode);
        });
        request.on("error", reject);
      });
    await expect(from("127.0.0.1")).resolves.toBe(200);
    await expect(from("127.0.0.2")).rejects.toThrow();
    await lan.close();
  });

  it("memakai amplop error yang sama untuk semua kegagalan", async () => {
    const missing = await t.request("GET", "/tidak-ada");
    expect(missing).toMatchObject({ status: 404, body: { ok: false, code: "NOT_FOUND" } });
    expect(missing.body.meta.requestId).toBeTruthy();

    const malformed = await t.app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      headers: { "content-type": "application/json" },
      payload: "{rusak",
    });
    expect(malformed.json()).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
  });

  it("tidak membocorkan SQL atau stack trace saat gagal tak terduga", async () => {
    await t.owner.query("ALTER TABLE audit_logs RENAME TO audit_logs_hilang");
    const broken = await admin.get("/audit-logs");
    await t.owner.query("ALTER TABLE audit_logs_hilang RENAME TO audit_logs");
    expect(broken).toMatchObject({ status: 500, body: { ok: false, code: "INTERNAL_ERROR" } });
    expect(JSON.stringify(broken.body)).not.toMatch(/select|audit_logs|\.ts|node_modules/i);
  });

  it("menjawab 503 bila koneksi database putus di tengah perintah, lalu pulih sendiri", async () => {
    const holder = await t.owner.connect();
    await holder.query("BEGIN; LOCK TABLE audit_logs IN ACCESS EXCLUSIVE MODE");
    const superuser = new pg.Client({ connectionString: t.urls.admin });
    await superuser.connect();
    const waiting = admin.get("/audit-logs");
    await vi.waitFor(async () => {
      const { rowCount } = await superuser.query(
        "select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
      );
      expect(rowCount).toBeGreaterThan(0);
    });
    await superuser.end();
    await holder.query("ROLLBACK");
    holder.release();

    const cut = await waiting;
    expect(cut).toMatchObject({ status: 503, body: { ok: false, code: "SERVICE_UNAVAILABLE" } });
    expect(JSON.stringify(cut.body)).not.toMatch(/select|audit_logs|terminat/i);
    expect((await admin.get("/audit-logs")).status).toBe(200);
  });

  it("hanya mengizinkan origin yang terdaftar", async () => {
    const preflight = (origin: string) =>
      t.request("OPTIONS", "/users", { headers: { origin, "access-control-request-method": "PATCH" } });
    expect((await preflight(ORIGIN)).headers["access-control-allow-origin"]).toBe(ORIGIN);
    expect((await preflight("https://jahat.example")).headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("melarang penyimpanan respons di cache", async () => {
    expect((await admin.get("/users")).headers["cache-control"]).toBe("no-store");
  });
});

describe("database", () => {
  it("berjalan sebagai role tanpa hak istimewa", async () => {
    const { rows } = await t.database.pool.query(
      "select rolsuper, rolcreatedb, rolcreaterole from pg_roles where rolname = current_user",
    );
    expect(rows[0]).toEqual({ rolsuper: false, rolcreatedb: false, rolcreaterole: false });
    await expect(t.database.pool.query("create table coba (id int)")).rejects.toThrow(/permission denied/);
    await expect(t.database.pool.query("delete from users")).rejects.toThrow(/permission denied/);
  });

  it("menjaga audit dan ledger tetap append-only, bahkan bagi pemilik tabel", async () => {
    await expect(t.database.pool.query("update audit_logs set action = 'x'")).rejects.toThrow(/permission denied/);
    await expect(t.owner.query("update audit_logs set action = 'x'")).rejects.toThrow(/tidak boleh diubah/);
    await expect(t.owner.query("delete from audit_logs")).rejects.toThrow(/tidak boleh diubah/);
  });

  it("dapat dimigrasi ulang tanpa menimpa pengaturan admin", async () => {
    await admin.put("/roles/CASHIER/permissions", { permissions: ["medicines.read"] });
    const migrate = () =>
      migrateDatabase({ ownerUrl: t.urls.owner, appRole: roleOf(t.urls.app), backupRole: roleOf(t.urls.backup) });
    await migrate();
    await migrate();
    const roles = await admin.get("/roles");
    expect(roles.body.data.find((role: { code: string }) => role.code === "CASHIER").permissions).toEqual([
      "medicines.read",
    ]);
    const { rows } = await t.owner.query("select count(*)::int as n from pharmacy_settings");
    expect(rows[0].n).toBe(1);
  });

  it("tidak mengarang identitas apotek", async () => {
    const { rows } = await t.owner.query("select * from pharmacy_settings");
    expect(rows[0]).toMatchObject({ address: null, phone: null, sia_no: null, pharmacist_name: null, sipa_no: null });
  });
});
