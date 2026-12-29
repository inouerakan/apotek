/**
 * Menjalankan Tauri CLI. Saat build, CSP aplikasi hanya mengizinkan sambungan ke server yang dipakai build itu,
 * sehingga skrip yang entah bagaimana masuk pun tidak bisa mengirim data ke tempat lain.
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import process from "node:process";
import { loadEnv } from "vite";
import config from "../src-tauri/tauri.conf.json" with { type: "json" };

const args = process.argv.slice(2);
if (args.includes("build") && !args.includes("--help")) {
  const api = URL.parse(loadEnv("production", process.cwd(), "VITE_").VITE_API_BASE_URL ?? "");
  if (!api) throw new Error("VITE_API_BASE_URL wajib diisi, misalnya https://api.example.com/api/v1.");
  const connect = `${config.app.security.csp["connect-src"]} ${api.origin}`;
  args.push("--config", JSON.stringify({ app: { security: { csp: { "connect-src": connect } } } }));
}
const cli = createRequire(import.meta.url).resolve("@tauri-apps/cli/tauri.js");
process.exit(spawnSync(process.execPath, [cli, ...args], { stdio: "inherit" }).status ?? 1);
