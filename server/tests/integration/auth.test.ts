import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestApp, ORIGIN, PASSWORD, type TestApp } from "../helpers/app.js";

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());

const native = { "x-client-type": "native" };
const login = (username: string, password = PASSWORD, headers: Record<string, string> = native) =>
  t.request("POST", "/auth/login", { body: { username, password }, headers });
const refresh = (refreshToken: string) =>
  t.request("POST", "/auth/refresh", { body: { refreshToken }, headers: native });
const me = (token: string) => t.request("GET", "/auth/me", { headers: { authorization: `Bearer ${token}` } });

describe("masuk", () => {
  it("mengembalikan profil dan permission tanpa hash", async () => {
    await t.as("CASHIER", { username: "kasir.satu" });
    const reply = await login("KASIR.SATU");
    expect(reply.status).toBe(200);
    expect(reply.body.data.user).toMatchObject({ username: "kasir.satu", roles: ["CASHIER"] });
    expect(reply.body.data.user.permissions).toContain("sales.create");
    expect(JSON.stringify(reply.body)).not.toMatch(/argon2|password_hash/);
  });

  it("memberi pesan yang sama untuk username salah dan kata sandi salah", async () => {
    await t.as("CASHIER", { username: "kasir.dua" });
    const wrongPassword = await login("kasir.dua", "salah-sekali-9");
    const wrongUser = await login("tidak.ada", "salah-sekali-9");
    expect(wrongPassword.status).toBe(401);
    expect(wrongUser.body.error).toBe(wrongPassword.body.error);
  });

  it("menahan tebakan berulang, lalu pulih setelah jeda", async () => {
    await t.as("CASHIER", { username: "kasir.tiga" });
    for (let i = 0; i < 5; i++) expect((await login("kasir.tiga", "tebakan-salah-1")).status).toBe(401);
    const blocked = await login("kasir.tiga");
    expect(blocked).toMatchObject({ status: 429, body: { code: "RATE_LIMITED" } });
    expect((await login("kasir.satu")).status).toBe(200);
    t.advance(16 * 60_000);
    expect((await login("kasir.tiga")).status).toBe(200);
  });

  it("menyimpan refresh token browser hanya di cookie HttpOnly", async () => {
    const reply = await login("kasir.satu", PASSWORD, { "x-client-type": "web", origin: ORIGIN });
    expect(reply.body.data.refresh_token).toBeUndefined();
    const cookie = String(reply.headers["set-cookie"]);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);

    const pair = cookie.split(";")[0]!;
    const renewed = await t.request("POST", "/auth/refresh", { body: {}, headers: { "x-client-type": "web", cookie: pair } });
    expect(renewed.status).toBe(200);
    const crossSite = await t.request("POST", "/auth/refresh", { body: {}, headers: { cookie: pair } });
    expect(crossSite.status).toBe(422);
    const foreign = await t.request("POST", "/auth/refresh", {
      body: {},
      headers: { "x-client-type": "web", cookie: pair, origin: "https://jahat.example" },
    });
    expect(foreign.status).toBe(403);
  });
});

describe("sesi", () => {
  it("menolak access token kedaluwarsa atau dipalsukan", async () => {
    const { token } = await t.as("CASHIER");
    expect((await me(token)).status).toBe(200);
    expect((await me(`${token.slice(0, -4)}AAAA`)).status).toBe(401);
    t.advance(16 * 60_000);
    expect((await me(token)).status).toBe(401);
  });

  it("merotasi refresh token dan mematikan sesi bila token lama dipakai ulang", async () => {
    await t.as("CASHIER", { username: "kasir.rotasi" });
    const first = (await login("kasir.rotasi")).body.data;
    const second = (await refresh(first.refresh_token)).body.data;
    expect(second.refresh_token).not.toBe(first.refresh_token);
    expect((await me(second.access_token)).status).toBe(200);

    t.advance(60_000);
    expect((await refresh(first.refresh_token)).status).toBe(401);
    // Pemakaian ulang mencabut seluruh keluarga token, termasuk yang terbaru.
    expect((await refresh(second.refresh_token)).status).toBe(401);
    expect((await me(second.access_token)).status).toBe(401);
    const { rows } = await t.owner.query("select 1 from audit_logs where action = 'auth.refresh_reused'");
    expect(rows).toHaveLength(1);
  });

  it("tidak menghukum dua tab yang me-refresh bersamaan", async () => {
    await t.as("CASHIER", { username: "kasir.tab" });
    const { refresh_token } = (await login("kasir.tab")).body.data;
    const results = await Promise.all([refresh(refresh_token), refresh(refresh_token)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
    const winner = results.find((r) => r.status === 200)!;
    expect((await me(winner.body.data.access_token)).status).toBe(200);
  });

  it("mengakhiri sesi saat keluar, dan semua sesi saat keluar dari semua perangkat", async () => {
    await t.as("CASHIER", { username: "kasir.keluar" });
    const phone = (await login("kasir.keluar")).body.data;
    const desktop = (await login("kasir.keluar")).body.data;
    await t.request("POST", "/auth/logout", { body: { refreshToken: phone.refresh_token }, headers: native });
    expect((await me(phone.access_token)).status).toBe(401);
    expect((await me(desktop.access_token)).status).toBe(200);
    await t.request("POST", "/auth/logout-all", { headers: { authorization: `Bearer ${desktop.access_token}` } });
    expect((await refresh(desktop.refresh_token)).status).toBe(401);
  });

  it("hanya menyimpan hash refresh token", async () => {
    const { refresh_token } = (await login("kasir.satu")).body.data;
    const { rows } = await t.owner.query("select token_hash from refresh_sessions");
    expect(rows.map((row) => row.token_hash)).not.toContain(refresh_token);
  });
});

describe("kata sandi sementara", () => {
  it("harus diganti sebelum fitur lain bisa dipakai", async () => {
    const admin = await t.as("ADMIN");
    const created = await admin.post("/users", { username: "apoteker.baru", displayName: "Apoteker Uji", roles: ["PHARMACIST"] });
    expect(created.status).toBe(201);
    const temporary = created.body.data.temporary_password as string;
    expect(temporary).toMatch(/^[A-HJ-NP-Za-km-np-z2-9]{16}$/);

    const { access_token } = (await login("apoteker.baru", temporary)).body.data;
    const headers = { authorization: `Bearer ${access_token}` };
    expect(await t.request("GET", "/users", { headers })).toMatchObject({
      status: 403,
      body: { code: "PASSWORD_CHANGE_REQUIRED" },
    });
    const change = (newPassword: string) =>
      t.request("POST", "/auth/change-password", { headers, body: { currentPassword: temporary, newPassword } });
    expect((await change("pendek")).status).toBe(422);
    expect((await change("password123456")).status).toBe(422);
    expect((await change("Kuat-Sekali-88")).status).toBe(200);
    expect((await me(access_token)).body.data.must_change_password).toBe(false);
    expect((await login("apoteker.baru", temporary)).status).toBe(401);
  });
});
