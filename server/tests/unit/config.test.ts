import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config/env.js";
import { seedDemo } from "../../src/db/seed.js";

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

  it("membaca daftar jaringan yang boleh menyambung", () => {
    expect(loadConfig(valid).ALLOWED_CLIENTS).toEqual([]);
    expect(loadConfig({ ...valid, ALLOWED_CLIENTS: "192.168.1.7/24, 10.0.0.0/8" }).ALLOWED_CLIENTS).toEqual(["192.168.1.7/24", "10.0.0.0/8"]);
    expect(() => loadConfig({ ...valid, ALLOWED_CLIENTS: "192.168.1.7" })).toThrow(/ALLOWED_CLIENTS/);
  });

  const recipient = `age1${"q".repeat(58)}`;
  const backup = {
    SCHEDULER_ENABLED: "true",
    BACKUP_DATABASE_URL: "postgresql://apotek_backup:kuat@127.0.0.1:5432/apotek",
    BACKUP_ENCRYPTION_RECIPIENT: `${recipient}, ${recipient}`,
  };

  it("menerima lebih dari satu penerima backup", () => {
    expect(loadConfig({ ...valid, ...backup }).BACKUP_ENCRYPTION_RECIPIENT).toEqual([recipient, recipient]);
  });

  it.each([
    ["jadwal backup tanpa role backup", { BACKUP_DATABASE_URL: "" }, /BACKUP_DATABASE_URL/],
    ["jadwal backup tanpa public key", { BACKUP_ENCRYPTION_RECIPIENT: "" }, /BACKUP_ENCRYPTION_RECIPIENT/],
    ["private key di server", { BACKUP_ENCRYPTION_RECIPIENT: "AGE-SECRET-KEY-1RAHASIA" }, /bukan private key/],
    ["Google Drive tanpa folder", { GOOGLE_DRIVE_ENABLED: "true" }, /GOOGLE_DRIVE_FOLDER_ID/],
  ])("menolak %s", (_, override, message) => {
    expect(() => loadConfig({ ...valid, ...backup, ...override })).toThrow(message);
  });

  it("tidak menampilkan isi kunci yang salah tempat di pesan error", () => {
    const load = () => loadConfig({ ...valid, ...backup, BACKUP_ENCRYPTION_RECIPIENT: "AGE-SECRET-KEY-1RAHASIA" });
    expect(load).not.toThrow(/1RAHASIA/);
  });
});

describe("data contoh", () => {
  it.each(["apotek", "apotek_produksi"])("tidak bisa dimasukkan ke database %s", async (name) => {
    const source = { ...valid, DATABASE_URL: `postgresql://apotek_app:rahasia@127.0.0.1:1/${name}` };
    await expect(seedDemo(source, "Kata-Sandi-Uji")).rejects.toThrow("Data contoh tidak dimasukkan");
  });
});
