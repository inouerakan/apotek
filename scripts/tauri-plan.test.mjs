import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import config from "../src-tauri/tauri.conf.json" with { type: "json" };
import { planBuild } from "./tauri-plan.mjs";

// Folder kosong, supaya .env milik pengembang tidak ikut terbaca.
const kosong = mkdtempSync(join(tmpdir(), "plan-"));
const API = "https://api.contoh.test/api/v1";
const hasil = (args) => JSON.parse(args.at(-1));

test("build production hanya mengizinkan alamat API dari VITE_API_BASE_URL", () => {
  process.env.VITE_API_BASE_URL = API;
  try {
    const override = hasil(planBuild(["build", "--ci"], {}, config, kosong));
    assert.match(override.app.security.csp["connect-src"], /https:\/\/api\.contoh\.test/);
    assert.doesNotMatch(override.app.security.csp["connect-src"], /8080/);
    assert.equal(override.identifier, undefined);
    assert.equal(override.productName, undefined);
    assert.equal(override.build.devUrl, null);
    assert.equal(override.build.beforeDevCommand, null);
    assert.equal(override.build.beforeBuildCommand, undefined);
  } finally {
    delete process.env.VITE_API_BASE_URL;
  }
});

test("build production tanpa VITE_API_BASE_URL ditolak", () => {
  delete process.env.VITE_API_BASE_URL;
  assert.throws(() => planBuild(["build", "--ci"], {}, config, kosong), /VITE_API_BASE_URL wajib diisi/);
});

test("APOTEK_UAT=0 tidak mengaktifkan jalur UAT", () => {
  process.env.VITE_API_BASE_URL = API;
  try {
    const override = hasil(planBuild(["build", "--ci"], { APOTEK_UAT: "0" }, config, kosong));
    assert.doesNotMatch(override.app.security.csp["connect-src"], /8080/);
    assert.equal(override.identifier, undefined);
  } finally {
    delete process.env.VITE_API_BASE_URL;
  }
});

test("APK UAT hanya dari android build --debug", () => {
  assert.throws(() => planBuild(["android", "build", "--apk"], { APOTEK_UAT: "1" }, config, kosong), /--debug/);
  const override = hasil(planBuild(["android", "build", "--debug"], { APOTEK_UAT: "1" }, config, kosong));
  assert.match(override.app.security.csp["connect-src"], /http:\/\/\*:8080$/);
  assert.equal(override.bundle.android.debugApplicationIdSuffix, ".uat");
  assert.equal(override.identifier, undefined);
  assert.equal(override.build.devUrl, null);
  assert.match(override.build.beforeBuildCommand, /-- --mode uat$/);
});

test("installer Windows UAT terpasang berdampingan dengan aplikasi resmi", () => {
  const override = hasil(planBuild(["build", "--ci"], { APOTEK_UAT: "1" }, config, kosong));
  assert.match(override.app.security.csp["connect-src"], /http:\/\/\*:8080$/);
  assert.equal(override.identifier, "com.rakkun.apotek.uat");
  assert.equal(override.productName, "Mandala Medika UAT");
  assert.equal(override.app.windows[0].title, "Mandala Medika UAT");
  assert.match(override.build.beforeBuildCommand, /-- --mode uat$/);
});
