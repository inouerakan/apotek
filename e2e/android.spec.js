import { execFileSync } from "node:child_process";
import process from "node:process";
import { chromium, expect, test } from "@playwright/test";
import { API_ORIGIN } from "./settings.js";
import { dialog, sellInApp, visible } from "./support.js";

/**
 * Menguji APK debug di emulator atau ponsel yang tersambung lewat adb (langkahnya di README.md). Isi
 * ANDROID_APP dengan letak APK, dan ADB dengan letak adb bila tidak ada di PATH. Data aplikasi di perangkat dihapus.
 */
const APK = process.env.ANDROID_APP;
const PACKAGE = "com.rakkun.apotek";
const PORT = 9444;
const adb = (...args) => execFileSync(process.env.ADB ?? "adb", args, { encoding: "utf8" }).trim();
const back = () => adb("shell", "input", "keyevent", "KEYCODE_BACK");

/** Jaringan ponsel dan jalur ke API tes, yang lewat kabel adb, diputus atau disambung bersamaan. */
function connectNetwork(connected) {
  const port = `tcp:${new URL(API_ORIGIN).port}`;
  if (connected) adb("reverse", port, port);
  else adb("reverse", "--remove", port);
  adb("shell", "cmd", "connectivity", "airplane-mode", connected ? "disable" : "enable");
}

async function launch() {
  adb("shell", "am", "force-stop", PACKAGE);
  adb("shell", "am", "start", "-W", "-n", `${PACKAGE}/.MainActivity`);
  let page;
  await expect(async () => {
    adb("forward", `tcp:${PORT}`, `localabstract:webview_devtools_remote_${adb("shell", "pidof", PACKAGE)}`);
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    page = browser.contexts()[0].pages()[0];
    expect(page).toBeTruthy();
  }).toPass({ timeout: 30_000 });
  return page;
}

test("aplikasi Android: masuk, berjualan, jaringan putus, tetap masuk setelah dibuka ulang, lalu keluar", async () => {
  test.skip(!APK, "ANDROID_APP belum diisi.");
  test.setTimeout(150_000);
  adb("install", "-r", APK);
  adb("shell", "pm", "clear", PACKAGE);
  connectNetwork(true);
  try {
    let page = await launch();
    await sellInApp(page);
    // Android tidak bisa mencetak langsung, jadi hanya PDF yang ditawarkan.
    await expect(dialog(page).getByRole("button", { name: "PDF", exact: true })).toBeVisible();
    await expect(dialog(page).getByRole("button", { name: "Cetak", exact: true })).toHaveCount(0);

    back();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // Kolom barcode kembali difokus. Bila keyboard ikut terbuka, Kembali menutupnya dulu.
    if (adb("shell", "dumpsys", "input_method").includes("mInputShown=true")) back();
    await visible(page.getByRole("button", { name: "Pasien", exact: true })).click();
    await expect(page.getByRole("heading", { level: 1, name: "Pasien" })).toBeVisible();
    back();
    await expect(page.getByRole("heading", { level: 1, name: "Kasir" })).toBeVisible();

    const banner = page.getByText("Server tidak terjangkau, mode baca saja");
    connectNetwork(false);
    await expect(banner).toBeVisible();
    connectNetwork(true);
    await expect(banner).toHaveCount(0, { timeout: 30_000 });

    page = await launch();
    await expect(page.getByRole("heading", { level: 1, name: "Kasir" })).toBeVisible();
    await page.getByRole("button", { name: "Lainnya" }).click();
    await dialog(page).getByRole("button", { name: "Keluar" }).click();
    await expect(page.getByLabel("Username")).toBeVisible();
    page = await launch();
    await expect(page.getByLabel("Username")).toBeVisible();
  } finally {
    connectNetwork(true);
    adb("shell", "am", "force-stop", PACKAGE);
  }
});
