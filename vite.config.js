import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import process from "node:process";

const host = process.env.TAURI_DEV_HOST;

/** Build production yang salah sasaran lebih baik gagal di sini daripada ketahuan di apotek. */
function assertProductionEnv(env) {
  if ((env.VITE_DATA_DRIVER || "HTTP").toUpperCase() !== "HTTP") {
    throw new Error("Build production hanya boleh memakai VITE_DATA_DRIVER=HTTP.");
  }
  const url = URL.parse(env.VITE_API_BASE_URL ?? "");
  if (!url) throw new Error("VITE_API_BASE_URL wajib diisi, misalnya https://api.example.com/api/v1.");
  // ALLOW_LOCAL_API=1 khusus uji build di komputer pengembang; browser menganggap localhost aman.
  const isLocalTest = process.env.ALLOW_LOCAL_API === "1" && ["localhost", "127.0.0.1"].includes(url.hostname);
  if (url.protocol !== "https:" && !isLocalTest) throw new Error("VITE_API_BASE_URL harus HTTPS.");
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  if (command === "build" && mode === "production") assertProductionEnv(loadEnv(mode, process.cwd(), "VITE_"));
  return {
    plugins: [react(), tailwindcss()],

    // CSP melarang font dari alamat data:, jadi berkas sekecil apa pun tidak disisipkan ke CSS.
    build: { assetsInlineLimit: 0 },

    // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
    //
    // 1. prevent Vite from obscuring rust errors
    clearScreen: false,
    // 2. tauri expects a fixed port, fail if that port is not available
    server: {
      port: 1420,
      strictPort: true,
      host: host || "127.0.0.1",
      hmr: host
        ? {
            protocol: "ws",
            host,
            port: 1421,
          }
        : undefined,
      watch: {
        // 3. tell Vite to ignore watching `src-tauri`
        ignored: ["**/src-tauri/**", "**/server/**"],
      },
    },
  };
});
