import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config/env.js";

const valid = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://apotek_app:kuat@127.0.0.1:5432/apotek",
  ACCESS_TOKEN_SECRET: "a".repeat(40),
  REFRESH_TOKEN_SECRET: "b".repeat(40),
  APP_ORIGIN: "https://app.contoh.id,http://tauri.localhost",
};

describe("konfigurasi", () => {
  it("menerima konfigurasi production yang benar", () => {
    const config = loadConfig(valid);
    expect(config.ACCESS_TOKEN_TTL).toBe(900);
    expect(config.REFRESH_TOKEN_TTL).toBe(30 * 86_400);
    expect(config.APP_ORIGIN).toEqual(["https://app.contoh.id", "http://tauri.localhost"]);
  });

  it.each([
    ["secret contoh", { ACCESS_TOKEN_SECRET: "replace-with-strong-random-secret-min-32-chars" }],
    ["secret pendek", { ACCESS_TOKEN_SECRET: "pendek" }],
    ["secret kembar", { REFRESH_TOKEN_SECRET: valid.ACCESS_TOKEN_SECRET }],
    ["password database contoh", { DATABASE_URL: "postgresql://apotek_app:change-me@127.0.0.1/apotek" }],
    ["origin HTTP", { APP_ORIGIN: "http://app.contoh.id" }],
    ["origin wildcard", { APP_ORIGIN: "*" }],
    ["DATABASE_URL kosong", { DATABASE_URL: "" }],
  ])("menolak %s", (_, override) => {
    expect(() => loadConfig({ ...valid, ...override })).toThrow();
  });
});
