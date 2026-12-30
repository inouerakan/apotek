/**
 * Menjalankan Tauri CLI. Saat build, CSP aplikasi hanya mengizinkan sambungan ke server yang dipakai build itu,
 * sehingga skrip yang entah bagaimana masuk pun tidak bisa mengirim data ke tempat lain.
 *
 * APOTEK_UAT=1 membuat APK UAT dan installer Windows UAT (docs/UAT-ANDROID.md). Aturannya ada di tauri-plan.mjs.
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import process from "node:process";
import config from "../src-tauri/tauri.conf.json" with { type: "json" };
import { planBuild } from "./tauri-plan.mjs";

const args = planBuild(process.argv.slice(2), process.env, config, process.cwd());
const cli = createRequire(import.meta.url).resolve("@tauri-apps/cli/tauri.js");
process.exit(spawnSync(process.execPath, [cli, ...args], { stdio: "inherit" }).status ?? 1);
