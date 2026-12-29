/**
 * Menjalankan Tauri CLI. Saat build, CSP aplikasi hanya mengizinkan sambungan ke server yang dipakai build itu,
 * sehingga skrip yang entah bagaimana masuk pun tidak bisa mengirim data ke tempat lain.
 *
 * APOTEK_UAT=1 membuat APK UAT (docs/UAT-ANDROID.md), yang alamat servernya diisi di aplikasi.
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import process from "node:process";
import { loadEnv } from "vite";
import config from "../src-tauri/tauri.conf.json" with { type: "json" };

const args = process.argv.slice(2);
if (args.includes("build") && !args.includes("--help")) {
  const isUat = process.env.APOTEK_UAT === "1";
  // Hanya varian debug Android yang boleh memakai HTTP.
  if (isUat && !(args.includes("android") && args.includes("--debug"))) {
    throw new Error("APOTEK_UAT=1 hanya untuk `android build --debug`.");
  }
  const api = isUat ? "http://*:8080" : URL.parse(loadEnv("production", process.cwd(), "VITE_").VITE_API_BASE_URL ?? "")?.origin;
  if (!api) throw new Error("VITE_API_BASE_URL wajib diisi, misalnya https://api.example.com/api/v1.");
  const connect = `${config.app.security.csp["connect-src"]} ${api}`;
  const override = { app: { security: { csp: { "connect-src": connect } } } };
  if (isUat) {
    override.build = { beforeBuildCommand: `${config.build.beforeBuildCommand} -- --mode uat` };
    // Terpasang berdampingan dengan aplikasi resmi, bukan menggantikannya.
    override.bundle = { android: { debugApplicationIdSuffix: ".uat" } };
  }
  args.push("--config", JSON.stringify(override));
}
const cli = createRequire(import.meta.url).resolve("@tauri-apps/cli/tauri.js");
process.exit(spawnSync(process.execPath, [cli, ...args], { stdio: "inherit" }).status ?? 1);
