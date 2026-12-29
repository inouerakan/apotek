import { defineConfig } from "@playwright/test";
import process from "node:process";
import { API_ORIGIN, API_URL, DIST, WEB_ORIGIN } from "./e2e/settings.js";

const isCI = Boolean(process.env.CI);

/** Tes E2E memakai build production sungguhan, API sungguhan, dan database apotek_e2e yang dibuat ulang. */
export default defineConfig({
  testDir: "e2e",
  outputDir: "e2e/.artifacts/results",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 3,
  forbidOnly: isCI,
  reporter: "list",
  use: {
    baseURL: WEB_ORIGIN,
    actionTimeout: 10_000,
    // Di komputer pengembang memakai Edge yang sudah ada; di CI memakai Chromium bawaan Playwright.
    channel: isCI ? undefined : "msedge",
    locale: "id-ID",
    // Perangkat di Papua: tanggal di layar harus tetap WIB.
    timezoneId: "Asia/Jayapura",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    { command: "node e2e/api.js", url: `${API_ORIGIN}/health/ready`, timeout: 180_000, reuseExistingServer: false },
    {
      command: `npx vite build --outDir ${DIST} --emptyOutDir && npx vite preview --outDir ${DIST} --host 127.0.0.1 --port ${new URL(WEB_ORIGIN).port} --strictPort`,
      url: WEB_ORIGIN,
      env: { ALLOW_LOCAL_API: "1", VITE_DATA_DRIVER: "HTTP", VITE_API_BASE_URL: API_URL },
      timeout: 120_000,
      reuseExistingServer: false,
    },
  ],
});
