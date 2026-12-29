import { spawn } from "node:child_process";
import process from "node:process";
import { chromium, expect, test } from "@playwright/test";
import { WEB_ORIGIN } from "./settings.js";
import { sellInApp } from "./support.js";

/**
 * Menguji aplikasi Windows yang sudah dibangun, bukan halaman web. Bangun dulu untuk API tes (langkahnya di
 * README.md), lalu isi DESKTOP_APP dengan letak .exe-nya. WebView2 dikendalikan lewat protokol debug.
 */
const APP = process.env.DESKTOP_APP;
const PORT = 9333;

async function launch(profile) {
  const app = spawn(APP, [], {
    env: {
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}`,
    },
  });
  const exited = new Promise((resolve) => app.once("exit", resolve));
  let page;
  await expect(async () => {
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    page = browser.contexts()[0].pages()[0];
    expect(page).toBeTruthy();
  }).toPass({ timeout: 30_000 });
  return { page, close: async () => { app.kill(); await exited; } };
}

test("aplikasi Windows: masuk, berjualan, tetap masuk setelah dibuka ulang, lalu keluar", async () => {
  test.skip(!APP, "DESKTOP_APP belum diisi.");
  const profile = test.info().outputPath("webview2");
  let app = await launch(profile);
  try {
    await sellInApp(app.page);
    expect(await app.page.context().cookies()).toEqual([]);

    // Aplikasi tidak bisa menghubungi server selain API-nya.
    const blocked = await app.page.evaluate(
      (url) =>
        new Promise((resolve) => {
          document.addEventListener("securitypolicyviolation", (event) => resolve(event.effectiveDirective), { once: true });
          fetch(url).then(() => resolve("terhubung"), () => undefined);
        }),
      WEB_ORIGIN
    );
    expect(blocked).toBe("connect-src");

    await app.close();
    app = await launch(profile);
    await expect(app.page.getByRole("heading", { level: 1, name: "Kasir" })).toBeVisible();

    await app.page.getByRole("button", { name: /menu akun/ }).click();
    await app.page.getByRole("menuitem", { name: "Keluar" }).click();
    await expect(app.page.getByLabel("Username")).toBeVisible();
    await app.close();
    app = await launch(profile);
    await expect(app.page.getByLabel("Username")).toBeVisible();
  } finally {
    await app.close();
  }
});
