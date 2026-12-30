import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { renderApiDocs } from "../../src/common/api-docs.js";
import type { RoleCode } from "../../src/common/permissions.js";
import type { Access, RouteInfo } from "../../src/common/route.js";
import { createTestApp, deactivateDirectly, type Session, type TestApp } from "../helpers/app.js";

let t: TestApp;
let sessions: Record<RoleCode, Session>;

beforeAll(async () => {
  // Setiap endpoint dicoba sekali per role, lebih banyak dari jatah satu perangkat dalam semenit.
  t = await createTestApp({ RATE_LIMIT_PER_MINUTE: "10000" });
  sessions = {
    ADMIN: await t.as("ADMIN"),
    PHARMACIST: await t.as("PHARMACIST"),
    CASHIER: await t.as("CASHIER"),
    DOCTOR: await t.as("DOCTOR"),
  };
});
afterAll(() => t.close());

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const pathOf = (route: RouteInfo) =>
  route.url.replace("/api/v1", "").replace(":id", UNKNOWN_ID).replace(":code", "CASHIER").replace(/:\w+/g, UNKNOWN_ID);
const protectedRoutes = () => t.app.routeTable.filter((route) => route.access !== "public");

/** Kutipan matriks SDD §9.2, ditulis terpisah dari kode agar perubahan default yang keliru ketahuan. */
const DENIED: Record<Exclude<RoleCode, "ADMIN">, RegExp> = {
  PHARMACIST:
    /^(users|roles|settings|backup)\.|\.void$|^dashboard\.finance|^reports\.finance|^consultation_fee/,
  CASHIER:
    /^(users|roles|settings|backup|audit|pricing|suppliers|purchases|purchase_orders|inventory|prescriptions|reports|consultation_fee)\.|\.void$|\.finance\.|^patients\.(update|archive)|^medicines\.(create|update|archive)|^doctors\.manage|discount/,
  DOCTOR:
    /^(users|roles|settings|backup|audit|pricing|suppliers|purchases|purchase_orders|inventory|dispensing|sales|reports|consultation_fee)\.|\.finance\.|^patients\.(create|update|archive)|^medicines\.(create|update|archive)|^doctors\.manage|prescriptions\.(read\.all|update\.any|archive)/,
};

it("docs/API.md sesuai dengan rute yang berjalan (perbarui dengan npm run docs:api)", () => {
  const written = readFileSync(new URL("../../../docs/API.md", import.meta.url), "utf8").replaceAll("\r\n", "\n");
  expect(written).toBe(renderApiDocs(t.app.routeTable));
});

describe("matriks permission", () => {
  it("menolak semua endpoint terlindung tanpa login", async () => {
    for (const route of protectedRoutes()) {
      const reply = await t.request(route.method, pathOf(route), route.method === "GET" ? {} : { body: {} });
      expect(reply.status, `${route.method} ${route.url}`).toBe(401);
    }
  });

  it("memberi hak awal sesuai SDD §9.2", async () => {
    const roles = (await sessions.ADMIN.get("/roles")).body.data as { code: RoleCode; permissions: string[] }[];
    for (const { code, permissions } of roles) {
      if (code === "ADMIN") expect(permissions).toHaveLength((await sessions.ADMIN.get("/permissions")).body.data.length);
      else expect(permissions.filter((permission) => DENIED[code].test(permission)), code).toEqual([]);
    }
  });

  it.each(["ADMIN", "PHARMACIST", "CASHIER", "DOCTOR"] as const)("menegakkan akses %s di setiap endpoint", async (role) => {
    const session = sessions[role];
    const owned = new Set<string>((await session.get("/auth/me")).body.data.permissions);
    const allowed = (access: Access) =>
      access === "authenticated" ||
      (typeof access === "string" ? owned.has(access) : (access as { anyOf: string[] }).anyOf.some((p) => owned.has(p)));

    for (const route of protectedRoutes()) {
      if (route.url.endsWith("/auth/logout-all")) continue;
      const path = pathOf(route);
      const reply =
        route.method === "GET" ? await session.get(path) : await t.request(route.method, path, {
          body: {},
          headers: { authorization: `Bearer ${session.token}`, "idempotency-key": "matriks-permission-0001" },
        });
      const label = `${role} ${route.method} ${route.url} → ${reply.status}`;
      if (allowed(route.access)) expect(reply.status, label).not.toBe(403);
      else expect(reply.status, label).toBe(403);
      expect(reply.status, label).toBeLessThan(500);
    }
  });
});

describe("pengelolaan pengguna", () => {
  it("menerapkan perubahan hak akses seketika", async () => {
    const cashier = await t.as("CASHIER");
    expect((await cashier.get("/users")).status).toBe(403);
    const { permissions } = (await sessions.ADMIN.get("/roles")).body.data.find((r: { code: string }) => r.code === "CASHIER");
    await sessions.ADMIN.put("/roles/CASHIER/permissions", { permissions: [...permissions, "users.read"] });
    expect((await cashier.get("/users")).status).toBe(200);
    await sessions.ADMIN.put("/roles/CASHIER/permissions", { permissions });
    expect((await cashier.get("/users")).status).toBe(403);
  });

  it("memutus akses akun yang dinonaktifkan seketika", async () => {
    const cashier = await t.as("CASHIER");
    expect((await sessions.ADMIN.post(`/users/${cashier.userId}/deactivate`)).body.data.is_active).toBe(false);
    expect((await cashier.get("/auth/me")).status).toBe(401);
    const restored = await sessions.ADMIN.patch(`/users/${cashier.userId}`, { isActive: true });
    expect(restored.body.data.is_active).toBe(true);
    expect((await cashier.get("/auth/me")).status).toBe(401);
  });

  it("mencegah eskalasi hak", async () => {
    // Role khusus: boleh mengelola pengguna, tetapi tidak role.
    await sessions.ADMIN.put("/roles/DOCTOR/permissions", {
      permissions: ["users.read", "users.create", "users.update", "users.deactivate"],
    });
    const manager = await t.as("DOCTOR");
    expect((await manager.post("/users", { username: "naik.pangkat", displayName: "X", roles: ["ADMIN"] })).status).toBe(403);
    expect((await manager.post(`/users/${sessions.ADMIN.userId}/reset-password`)).status).toBe(403);
    expect((await manager.post(`/users/${sessions.ADMIN.userId}/deactivate`)).status).toBe(403);
    expect((await manager.put(`/users/${manager.userId}/roles`, { roles: ["ADMIN"] })).status).toBe(403);
    expect((await manager.post("/users", { username: "tanpa.role", displayName: "Y" })).status).toBe(201);
  });

  it("selalu menyisakan satu admin aktif", async () => {
    const other = await createTestApp();
    try {
      const [first, second] = [await other.as("ADMIN"), await other.as("ADMIN")];
      const results = await Promise.all([
        first.put(`/users/${second.userId}/roles`, { roles: [] }),
        second.put(`/users/${first.userId}/roles`, { roles: [] }),
      ]);
      const { rows } = await other.owner.query(
        "select count(*)::int as n from user_roles ur join roles r on r.id = ur.role_id where r.code = 'ADMIN'",
      );
      expect(rows[0].n).toBe(1);
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
      const [survivor] = (await other.owner.query("select user_id from user_roles")).rows;
      const admin = survivor.user_id === first.userId ? first : second;
      expect((await admin.post(`/users/${admin.userId}/deactivate`)).status).toBe(409);
      expect((await admin.put(`/users/${admin.userId}/roles`, { roles: ["CASHIER"] })).status).toBe(409);
    } finally {
      await other.close();
    }
  });

  it("menolak hak Admin diubah dan username ganda", async () => {
    expect((await sessions.ADMIN.put("/roles/ADMIN/permissions", { permissions: [] })).status).toBe(409);
    await t.as("CASHIER", { username: "kembar" });
    expect(await sessions.ADMIN.post("/users", { username: "KEMBAR", displayName: "Z" })).toMatchObject({
      status: 409,
      body: { error: "Username sudah dipakai." },
    });
  });

  it("menyaring jejak audit akun dari yang bukan admin", async () => {
    const pharmacist = await t.as("PHARMACIST");
    await deactivateDirectly(t, (await t.as("CASHIER")).userId);
    const all = (await sessions.ADMIN.get("/audit-logs?pageSize=100")).body;
    expect(all.meta.total).toBeGreaterThan(0);
    expect(all.data.some((row: { entity_type: string }) => row.entity_type === "user")).toBe(true);
    const limited = (await pharmacist.get("/audit-logs?pageSize=100")).body.data as { entity_type: string }[];
    expect(limited.some((row) => ["user", "role", "backup"].includes(row.entity_type))).toBe(false);
    expect(JSON.stringify(all.data)).not.toContain("temporary_password");
  });

  it("menyebut nama objek di jejak audit yang tidak punya isi", async () => {
    const user = (await sessions.ADMIN.post("/users", { username: "akan.keluar", displayName: "Uji Label" })).body.data;
    await sessions.ADMIN.post(`/users/${user.id}/deactivate`);
    await sessions.ADMIN.put("/roles/CASHIER/permissions", { permissions: ["dashboard.read"] });
    const label = async (action: string) => (await sessions.ADMIN.get(`/audit-logs?action=${action}`)).body.data[0].entity_label;
    expect(await label("user.deactivate")).toBe("akan.keluar");
    expect(await label("role.permissions_changed")).toBe("CASHIER");
  });
});
