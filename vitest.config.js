import react from "@vitejs/plugin-react";
import process from "node:process";
import { defineConfig } from "vitest/config";

// Sengaja bukan WIB: tanggal di aplikasi tidak boleh bergantung pada zona waktu perangkat.
process.env.TZ = "America/New_York";

export default defineConfig({
  plugins: [react()],
  test: { include: ["tests/**/*.test.{js,jsx}"], environment: "jsdom" },
});
