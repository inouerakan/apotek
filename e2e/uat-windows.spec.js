import { spawn } from "node:child_process";
import { once } from "node:events";
import { createConnection, createServer } from "node:net";
import { networkInterfaces } from "node:os";
import process from "node:process";
import { API_ORIGIN } from "./settings.js";
import { connectWebView, expect, sellInApp, test } from "./support.js";

/**
 * Menguji installer UAT Windows (docs/UAT-ANDROID.md) seperti pemakainya: alamat laptop diisi di aplikasi, lalu masuk
 * dan menyerahkan resep. Runner CI berperan sebagai laptop dengan alamat jaringannya sendiri. Port 8080 diteruskan ke API tes,
 * seperti jalur ponsel di uat.spec.js. UAT_DESKTOP_APP berisi letak apotek.exe yang sudah terpasang.
 */
const APP = process.env.UAT_DESKTOP_APP;
const PORT = 9333;

function alamatLokal() {
  const alamat = Object.values(networkInterfaces())
    .flat()
    .find((a) => a?.family === "IPv4" && !a.internal && /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(a.address));
  if (!alamat) throw new Error("Tidak ada alamat jaringan lokal untuk server UAT.");
  return alamat.address;
}

async function teruskan(host) {
  const server = createServer((klien) => {
    const api = createConnection(new URL(API_ORIGIN).port, "127.0.0.1");
    klien.pipe(api);
    api.pipe(klien);
    klien.on("error", () => api.destroy());
    api.on("error", () => klien.destroy());
  });
  server.listen(8080, host);
  await once(server, "listening");
  return server;
}

test("installer UAT Windows: alamat laptop diisi di aplikasi, lalu masuk dan menyerahkan resep", async ({ api }) => {
  test.skip(!APP, "UAT_DESKTOP_APP belum diisi.");
  const host = alamatLokal();
  const server = await teruskan(host);
  const app = spawn(APP, [], {
    env: {
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: test.info().outputPath("profil"),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}`,
    },
  });
  const { page, closed } = await connectWebView(PORT);
  try {
    await page.getByLabel("Alamat laptop").fill(host);
    await page.getByRole("button", { name: "Sambungkan" }).click();
    await expect(page.getByText(`Server: ${host}`)).toBeVisible();
    await sellInApp(page, api);
  } finally {
    app.kill();
    await closed;
    server.close();
  }
});
