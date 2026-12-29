import process from "node:process";
import { API_ORIGIN } from "./settings.js";
import { adb, androidFiles, dialog, expect, launchAndroid, orderInApp, screenshot, sellInApp, test, visible } from "./support.js";

/**
 * Menguji APK debug di emulator atau ponsel yang tersambung lewat adb (langkahnya di README.md). Isi
 * ANDROID_APP dengan letak APK. Data aplikasi di perangkat dihapus.
 */
const APK = process.env.ANDROID_APP;
const PACKAGE = "com.rakkun.apotek";
const back = () => adb("shell", "input", "keyevent", "KEYCODE_BACK");

/** Jaringan ponsel dan jalur ke API tes, yang lewat kabel adb, diputus atau disambung bersamaan. */
function connectNetwork(connected) {
  const port = `tcp:${new URL(API_ORIGIN).port}`;
  if (connected) adb("reverse", port, port);
  else adb("reverse", "--remove", port);
  adb("shell", "cmd", "connectivity", "airplane-mode", connected ? "disable" : "enable");
}

test("aplikasi Android: masuk, berjualan, jaringan putus, dibuka ulang, keluar, lalu surat pesanan dengan lampirannya", async ({ api }) => {
  test.skip(!APK, "ANDROID_APP belum diisi.");
  test.setTimeout(240_000);
  adb("install", "-r", APK);
  adb("shell", "pm", "clear", PACKAGE);
  connectNetwork(true);
  let page, closed;
  try {
    ({ page, closed } = await launchAndroid(PACKAGE));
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

    ({ page, closed } = await launchAndroid(PACKAGE));
    await expect(page.getByRole("heading", { level: 1, name: "Kasir" })).toBeVisible();
    await page.getByRole("button", { name: "Lainnya" }).click();
    await dialog(page).getByRole("button", { name: "Keluar" }).click();
    await expect(page.getByLabel("Username")).toBeVisible();
    ({ page, closed } = await launchAndroid(PACKAGE));
    await expect(page.getByLabel("Username")).toBeVisible();

    await orderInApp(page, api, androidFiles).catch((error) => { screenshot("gagal"); throw error; }); // DIAGNOSTIK
  } finally {
    connectNetwork(true);
    adb("shell", "am", "force-stop", PACKAGE);
    await closed;
  }
});
