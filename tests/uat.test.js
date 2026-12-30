import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Aplikasi UAT menanyakan alamat laptop; build lain tidak boleh bisa diarahkan ke server lain. */
async function load(mode) {
  vi.resetModules();
  vi.stubEnv("MODE", mode);
  vi.stubEnv("VITE_API_BASE_URL", mode === "uat" ? "" : "https://api.contoh.id/api/v1");
  const [{ APP_CONFIG }, uat] = await Promise.all([import("../src/services/config"), import("../src/services/uatServer")]);
  return { ...uat, apiUrl: APP_CONFIG.API_BASE_URL };
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("alamat server UAT", () => {
  it("hanya menerima alamat jaringan lokal", async () => {
    const { lanHost } = await load("uat");
    expect([" 192.168.1.20 ", "http://192.168.1.10:8081/", "10,0,2,2", "172.16.0.5"].map(lanHost)).toEqual(["192.168.1.20", "192.168.1.10", "10.0.2.2", "172.16.0.5"]);
    for (const text of ["", "localhost", "127.0.0.1", "8.8.8.8", "172.32.0.1", "192.168.1.300", "192.168.1.10.evil.com", "evil.com/192.168.1.10", "192.168.1.10@evil.com"]) {
      expect(lanHost(text), text).toBeNull();
    }
  });

  it("menyimpan alamat hanya setelah servernya menjawab, dan memakainya setelah dimuat ulang", async () => {
    const { connectUatServer } = await load("uat");
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))));
    expect(await connectUatServer("192.168.1.10")).toMatchObject({ ok: false, code: "NETWORK_ERROR" });
    expect(localStorage.length).toBe(0);

    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}"))));
    expect(await connectUatServer("192.168.1.10")).toMatchObject({ ok: true });
    expect(String(fetch.mock.calls[0][0])).toBe("http://192.168.1.10:8080/health/ready");
    expect((await load("uat")).apiUrl).toBe("http://192.168.1.10:8080/api/v1");
  });

  it("diabaikan oleh build production", async () => {
    localStorage.setItem("apotek_uat_server", "192.168.1.10");
    expect((await load("production")).apiUrl).toBe("https://api.contoh.id/api/v1");
  });
});
