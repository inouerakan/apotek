// Sekali pakai: menutup lalu membuka lagi aplikasi dengan cara-cara pemakai ponsel, dengan jeda berbeda.
import { writeFileSync } from "node:fs";
import { createConnection, createServer } from "node:net";
import process from "node:process";
import { setTimeout as sleep } from "node:timers/promises";
import { API_ORIGIN } from "./settings.js";
import { adb, connectWebView, dialog, expect, launchAndroid, logIn, test, visible } from "./support.js";

const PACKAGE = "com.rakkun.apotek.uat";
const API = Number(adb("shell", "getprop", "ro.build.version.sdk"));
const coba = (f) => { try { return f(); } catch (error) { return `(${error.message.split("\n")[0]})`; } };
const pid = () => coba(() => adb("shell", `pidof ${PACKAGE} || true`));
const diDepan = () => coba(() => adb("shell", "dumpsys activity activities 2>/dev/null | grep -E 'ResumedActivity' | head -1 || true")).includes(`${PACKAGE}/`);
const tombol = (kode) => adb("shell", "input", "keyevent", String(kode));
const ikon = () => coba(() => adb("shell", `monkey -p ${PACKAGE} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1`));
const sambung = () => connectWebView(9444, () => adb("forward", "tcp:9444", `localabstract:webview_devtools_remote_${adb("shell", "pidof", PACKAGE)}`));
const potret = (nama) => coba(() => { adb("shell", "screencap", "-p", "/sdcard/l.png"); adb("pull", "/sdcard/l.png", test.info().outputPath(`${nama}.png`)); });
const simpanLog = (nama, baris) => writeFileSync(test.info().outputPath(`${nama}.txt`), `${baris}\n${coba(() => adb("shell", `dumpsys activity exit-info ${PACKAGE}`))}\n${coba(() => adb("logcat", "-d", "-b", "all", "-v", "time"))}`);
const ketuk = (pola) => {
  adb("shell", "uiautomator", "dump", "/sdcard/layar.xml");
  const m = pola.exec(adb("shell", "cat", "/sdcard/layar.xml"));
  if (!m) throw new Error(`tidak ada ${pola}`);
  adb("shell", "input", "tap", String((+m[1] + +m[3]) >> 1), String((+m[2] + +m[4]) >> 1));
};
const dariLaci = async () => {
  tombol(3); await sleep(1_200);
  adb("shell", "input", "swipe", "540", "1900", "540", "400", "250"); await sleep(1_500);
  ketuk(/text="Mandala Medika UAT"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
};
const mulai = () => { adb("shell", "am", "start", "-W", "-n", `${PACKAGE}/com.rakkun.apotek.MainActivity`); };
const kembaliSampaiKeluar = async () => { let n = 0; while (diDepan() && n < 10) { tombol(4); n += 1; await sleep(400); } return n; };
const geserTutup = async () => { tombol(187); await sleep(1_500); adb("shell", "input", "swipe", "540", "1200", "540", "100", "150"); };

test("tutup lalu buka lagi", async () => {
  test.setTimeout(1_500_000);
  createServer((phone) => {
    const api = createConnection(new URL(API_ORIGIN).port, "127.0.0.1");
    phone.pipe(api).pipe(phone);
    phone.on("error", () => api.destroy());
    api.on("error", () => phone.destroy());
  }).listen(8080, "127.0.0.1");
  adb("logcat", "-G", "16M");
  adb("install", "-r", process.env.UAT_APP);
  adb("shell", "pm", "clear", PACKAGE);
  if (API >= 37) adb("shell", "pm", "grant", PACKAGE, "android.permission.ACCESS_LOCAL_NETWORK");
  let { page } = await launchAndroid(PACKAGE);
  await page.getByLabel("Alamat laptop").fill("10.0.2.2");
  await page.getByRole("button", { name: "Sambungkan" }).click();
  await expect(page.getByText("Server: 10.0.2.2")).toBeVisible();
  await logIn(page, "kasir.demo");
  await expect(page.getByRole("heading", { level: 1, name: "Kasir" })).toBeVisible();

  const tulis = (baris) => console.log(`>> ${baris}`);
  /** Aplikasi dibuka dengan `buka`, ditutup dengan `tutup`, lalu ikonnya diketuk setelah `jeda`. */
  const siklus = async (nama, buka, tutup, jeda, bukaLagi = ikon) => {
    try {
      adb("shell", "am", "force-stop", PACKAGE); await sleep(1_000);
      await buka(); await sleep(6_000);
      const awal = pid();
      if (!diDepan()) throw new Error("tidak terbuka sejak awal");
      adb("logcat", "-c", "-b", "all");
      const catatan = await tutup();
      const keluar = !diDepan();
      await sleep(jeda);
      const saat = pid();
      await bukaLagi();
      const depan = [];
      for (let i = 0; i < 8; i++) { await sleep(1_000); depan.push(diDepan() ? 1 : 0); }
      const akhir = pid();
      const jatuh = coba(() => adb("shell", "logcat -d -b crash | grep -aE 'Abort message|signal ' | head -2 || true")).replace(/\s+/g, " ").slice(0, 200);
      const baris = `${nama} jeda ${jeda}: ${depan.at(-1) ? "terbuka" : "TERTUTUP SENDIRI"} | depan ${depan.join("")} | pid ${awal}/${saat || "-"}/${akhir || "-"} | keluar ${keluar} ${catatan ?? ""} | ${jatuh || "tanpa crash"}`;
      tulis(baris);
      if (!depan.at(-1) || jatuh) { potret(`${nama}-${jeda}`); simpanLog(`${nama}-${jeda}`, baris); }
    } catch (error) {
      tulis(`${nama} jeda ${jeda}: GAGAL ${error.message.split("\n")[0]}`);
      potret(`${nama}-${jeda}-gagal`);
    }
  };
  for (const jeda of [0, 1_000, 2_000, 4_000, 8_000]) await siklus("kembali", mulai, kembaliSampaiKeluar, jeda);
  for (const jeda of [0, 1_000, 3_000]) await siklus("geser-tutup", mulai, geserTutup, jeda);
  for (const jeda of [0, 3_000]) await siklus("laci-kembali", dariLaci, kembaliSampaiKeluar, jeda, dariLaci);
  for (const jeda of [0, 3_000]) await siklus("laci-geser", dariLaci, geserTutup, jeda, dariLaci);

  // Ukuran huruf atau tampilan diganti: apakah layar lama ikut dimatikan?
  const halaman = async (nama) => {
    try {
      ({ page } = await sambung());
      const isi = await Promise.all(page.context().pages().map((p) => p.evaluate(() => `${document.visibilityState} ${window.innerWidth}x${window.innerHeight} ${document.querySelector("h1")?.innerText ?? "-"}`).catch((e) => `(${e.message.slice(0, 60)})`)));
      tulis(`${nama}: pid ${pid()}, ${isi.length} halaman: ${isi.join(" ; ")}`);
    } catch (error) { tulis(`${nama}: GAGAL ${error.message.split("\n")[0]}`); }
  };
  ({ page } = await launchAndroid(PACKAGE));
  await expect(page.getByRole("heading", { level: 1, name: "Kasir" })).toBeVisible({ timeout: 30_000 });
  await halaman("awal");
  for (const [nama, perintah] of [["huruf 1.3", "settings put system font_scale 1.3"], ["huruf 1.0", "settings put system font_scale 1.0"], ["tampilan 540", "wm density 540"], ["tampilan bawaan", "wm density reset"], ["mendatar", "settings put system accelerometer_rotation 0; settings put system user_rotation 1"], ["tegak", "settings put system user_rotation 0"]]) {
    adb("shell", perintah); await sleep(8_000); await halaman(nama); potret(nama.replace(/\W/g, "-"));
  }

  // Simpan PDF dibatalkan.
  try {
    ({ page } = await launchAndroid(PACKAGE));
    await expect(page.getByRole("heading", { level: 1, name: "Kasir" })).toBeVisible({ timeout: 30_000 });
    const awal = pid();
    await page.evaluate(() => { window.location.hash = "#/histori"; });
    await visible(page.getByRole("button", { name: /TRX-/ })).first().click();
    await dialog(page).getByRole("button", { name: "PDF", exact: true }).click();
    await sleep(5_000);
    const diPemilih = !diDepan();
    while (!diDepan()) { tombol(4); await sleep(1_500); }
    await sleep(2_000);
    potret("pdf-batal");
    tulis(`simpan PDF dibatalkan: pemilih terbuka ${diPemilih}, pid ${awal}/${pid()}, dialog struk ${await page.getByRole("dialog").count()}, tombol PDF aktif ${await dialog(page).getByRole("button", { name: "PDF", exact: true }).isEnabled()}`);
  } catch (error) { tulis(`simpan PDF dibatalkan: GAGAL ${error.message.split("\n")[0]}`); potret("pdf-batal-gagal"); }
});
