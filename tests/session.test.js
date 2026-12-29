import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Sesi, koneksi, dan pengiriman ulang diuji lewat fetch tiruan. Modulnya dimuat ulang supaya tiap tes mulai kosong. */
const USER = { id: "pengguna-1", username: "uji", permissions: ["sales.create"], must_change_password: false };
const reply = (status, body, headers) => new Response(JSON.stringify(body), { status, headers });
const ok = (data) => reply(200, { ok: true, data });
const refuse = (status, code, extra = {}) => reply(status, { ok: false, error: `Ditolak: ${code}`, code, details: {}, ...extra });
const lost = () => Promise.reject(new TypeError("Failed to fetch"));
const KEY = "kunci-transaksi-0001";

let calls;
let answer;

async function load() {
  vi.resetModules();
  const [session, api, { connection }, { refreshBus }] = await Promise.all([
    import("../src/services/session"),
    import("../src/services/apiClient"),
    import("../src/services/connection"),
    import("../src/services/refreshBus"),
  ]);
  return { ...session, ...api, connection, refreshBus };
}

/** Aplikasi dengan pengguna yang sudah masuk memakai token "awal". */
async function signedIn(user = USER) {
  const app = await load();
  answer = () => ok({ access_token: "awal", user });
  await app.signIn({ username: "uji", password: "rahasia-uji" });
  calls = [];
  return app;
}

const sent = (path) => calls.filter((call) => call.path === path);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  calls = [];
  vi.stubGlobal("fetch", (url, init = {}) => {
    const { pathname, search } = new URL(url);
    const call = { method: init.method ?? "GET", path: pathname.replace("/api/v1", "") + search, headers: init.headers ?? {}, credentials: init.credentials };
    calls.push(call);
    return Promise.resolve().then(() => answer(call));
  });
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Menjalankan permintaan sambil memajukan jeda pengiriman ulang. */
async function settle(promise) {
  await vi.advanceTimersByTimeAsync(1_500);
  return promise;
}

describe("sesi", () => {
  it("menukar token sekali saja walau banyak permintaan ditolak bersamaan", async () => {
    const app = await signedIn();
    answer = (call) => {
      if (call.path === "/auth/refresh") return ok({ access_token: "baru", user: USER });
      return call.headers.Authorization === "Bearer baru" ? ok([]) : refuse(401, "UNAUTHENTICATED");
    };
    const results = await Promise.all([app.get("/patients"), app.get("/medicines"), app.get("/sales")]);
    expect(results.map((result) => result.ok)).toEqual([true, true, true]);
    expect(sent("/auth/refresh")).toHaveLength(1);
    expect(sent("/auth/refresh")[0]).toMatchObject({ credentials: "include", headers: { "X-Client-Type": "web" } });
  });

  it("mengakhiri sesi bila penukaran token ditolak server", async () => {
    const app = await signedIn();
    answer = () => refuse(401, "UNAUTHENTICATED");
    expect((await app.get("/patients")).code).toBe("UNAUTHENTICATED");
    expect(app.session.get()).toMatchObject({ status: "signed-out", user: null, notice: expect.stringMatching(/Sesi berakhir/) });
    expect(app.session.token()).toBeNull();
  });

  it("mempertahankan sesi bila server mati saat token ditukar", async () => {
    const app = await signedIn();
    answer = (call) => (call.path === "/auth/refresh" ? lost() : refuse(401, "UNAUTHENTICATED"));
    await app.get("/patients");
    expect(app.session.get().status).toBe("signed-in");
    expect(app.connection.get().online).toBe(false);
  });

  it("tidak menyimpan token di penyimpanan browser", async () => {
    await signedIn();
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain("awal");
  });

  it("mengunci layar walau logout belum sampai ke server, lalu menyelesaikannya saat dibuka lagi", async () => {
    const app = await signedIn();
    answer = lost;
    await app.signOut();
    expect(app.session.get().status).toBe("signed-out");

    const reopened = await load();
    calls = [];
    answer = () => ok({});
    await reopened.startSession();
    expect(calls.map((call) => call.path)).toEqual(["/auth/logout"]);
    expect(reopened.session.get().status).toBe("signed-out");

    calls = [];
    answer = () => ok({ access_token: "awal", user: USER });
    await (await load()).startSession();
    expect(calls.map((call) => call.path)).toEqual(["/auth/refresh"]);
  });

  it("menyambung sendiri bila server baru hidup setelah aplikasi dibuka", async () => {
    const app = await load();
    answer = lost;
    await app.startSession();
    expect(app.session.get().status).toBe("unreachable");
    answer = () => ok({ access_token: "awal", user: USER });
    await vi.advanceTimersByTimeAsync(2_500);
    expect(app.session.get().status).toBe("signed-in");
  });

  it("mengikuti izin terbaru setelah ditolak 403", async () => {
    const app = await signedIn();
    answer = (call) => (call.path === "/auth/me" ? ok({ ...USER, permissions: [] }) : refuse(403, "FORBIDDEN"));
    await app.get("/sales");
    expect(app.session.get().user.permissions).toEqual([]);
  });

  it("membuka layar ganti kata sandi bila server mewajibkannya", async () => {
    const app = await signedIn();
    answer = () => refuse(403, "PASSWORD_CHANGE_REQUIRED");
    await app.get("/sales");
    expect(app.session.get().user.must_change_password).toBe(true);
  });
});

describe("transaksi", () => {
  it("dikirim ulang sekali dengan kunci yang sama bila jawabannya hilang", async () => {
    const app = await signedIn();
    answer = () => (sent("/sales").length === 1 ? lost() : ok({ receipt_no: "TRX-1" }));
    const result = await settle(app.post("/sales", { items: [] }, { idempotencyKey: KEY }));
    expect(result).toMatchObject({ ok: true, data: { receipt_no: "TRX-1" } });
    expect(sent("/sales").map((call) => call.headers["Idempotency-Key"])).toEqual([KEY, KEY]);
  });

  it("dinyatakan belum pasti bila jawabannya tidak pernah datang", async () => {
    const app = await signedIn();
    answer = lost;
    const result = await settle(app.post("/sales", {}, { idempotencyKey: KEY }));
    expect(result).toMatchObject({ ok: false, uncertain: true, error: expect.stringMatching(/tidak akan tercatat dua kali/) });
    expect(sent("/sales")).toHaveLength(2);
    expect(app.connection.get().online).toBe(false);
  });

  it("dinyatakan belum pasti bila jawabannya terpotong", async () => {
    const app = await signedIn();
    answer = () => new Response('{"ok":true,"da', { status: 201 });
    expect(await settle(app.post("/sales", {}, { idempotencyKey: KEY }))).toMatchObject({ ok: false, uncertain: true });
  });

  it("tidak dikirim ulang bila bukan transaksi, karena bisa tersimpan dua kali", async () => {
    const app = await signedIn();
    answer = lost;
    const result = await settle(app.post("/patients", { name: "Adi Contoh" }));
    expect(sent("/patients")).toHaveLength(1);
    expect(result).toMatchObject({ uncertain: true, error: expect.stringMatching(/Periksa dulu/) });
  });

  it("yang ditolak server tidak dianggap belum pasti", async () => {
    const app = await signedIn();
    answer = () => refuse(409, "INSUFFICIENT_STOCK", { details: { available: 2 } });
    const result = await app.post("/sales", {}, { idempotencyKey: KEY });
    expect(result).toMatchObject({ ok: false, code: "INSUFFICIENT_STOCK", details: { available: 2 } });
    expect(result.uncertain).toBeUndefined();
  });
});

describe("saat server tidak terjangkau", () => {
  it("menolak perubahan tanpa mengirimnya dan menampilkan data terakhir", async () => {
    const app = await signedIn();
    answer = () => ok([{ id: "obat-1" }]);
    await app.get("/medicines");
    window.dispatchEvent(new Event("offline"));
    expect(app.connection.get().online).toBe(false);

    calls = [];
    expect(await app.get("/medicines")).toMatchObject({ ok: true, stale: true, data: [{ id: "obat-1" }] });
    expect(await app.post("/sales", {}, { idempotencyKey: KEY })).toMatchObject({ ok: false, error: expect.stringMatching(/belum disimpan/) });
    expect((await app.get("/patients")).ok).toBe(false);
    expect(calls).toEqual([]);
  });

  it("memuat ulang semua daftar begitu server kembali", async () => {
    const app = await signedIn();
    const reload = vi.fn();
    app.refreshBus.subscribe(reload);
    answer = lost;
    await settle(app.get("/medicines"));
    answer = () => reply(503, {});
    await vi.advanceTimersByTimeAsync(2_500);
    expect(app.connection.get().online).toBe(false);
    answer = () => ok({ status: "ready" });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(app.connection.get().online).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("tidak memperlihatkan data pengguna sebelumnya", async () => {
    const app = await signedIn();
    answer = () => ok([{ id: "pasien-1" }]);
    await app.get("/patients");
    await app.signOut();
    answer = () => ok({ access_token: "lain", user: { ...USER, id: "pengguna-2" } });
    await app.signIn({ username: "lain", password: "rahasia-uji" });
    window.dispatchEvent(new Event("offline"));
    expect((await app.get("/patients")).ok).toBe(false);
  });
});

describe("jawaban galat", () => {
  it("menyertakan kode permintaan untuk galat server", async () => {
    const app = await signedIn();
    answer = () => reply(500, { ok: false, code: "INTERNAL_ERROR", error: "Terjadi kesalahan di server.", meta: { requestId: "abcdef12-3456" } });
    expect((await app.get("/sales")).error).toBe("Terjadi kesalahan di server. Kode: abcdef12");
  });

  it("menganggap transaksi belum pasti bila databasenya putus, dan mengirim ulang dengan kunci yang sama", async () => {
    const app = await signedIn();
    answer = () => refuse(503, "SERVICE_UNAVAILABLE");
    const result = await settle(app.post("/sales", {}, { idempotencyKey: KEY }));
    expect(result).toMatchObject({ code: "NETWORK_ERROR", uncertain: true });
    expect(sent("/sales").map((call) => call.headers["Idempotency-Key"])).toEqual([KEY, KEY]);
    expect(app.connection.get().online).toBe(false);
  });

  it("tetap berbahasa Indonesia bila yang menjawab bukan API", async () => {
    const app = await signedIn();
    answer = () => new Response("<html>Too Many Requests</html>", { status: 429, headers: { "Retry-After": "30" } });
    expect(await app.get("/sales")).toMatchObject({ code: "RATE_LIMITED", retryAfter: 30, error: expect.stringMatching(/Terlalu banyak permintaan/) });
  });

  it("membaca nama berkas unduhan", async () => {
    const { fileNameFrom } = await import("../src/services/http");
    expect(fileNameFrom('attachment; filename="struk.pdf"', "x")).toBe("struk.pdf");
    expect(fileNameFrom("attachment; filename*=UTF-8''laporan%20laba.xlsx", "x")).toBe("laporan laba.xlsx");
    expect(fileNameFrom(null, "unduhan")).toBe("unduhan");
  });
});
