// Sekali pakai: hal yang lazim terjadi di ponsel sungguhan. Setiap kejadian dicatat, bukan dihentikan.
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
const atas = () => coba(() => adb("shell", "dumpsys activity activities | grep -m1 -E 'ResumedActivity' || true"));
const diDepan = () => atas().includes(`${PACKAGE}/`);
const tombol = (kode) => adb("shell", "input", "keyevent", String(kode));
const ikon = () => coba(() => adb("shell", "monkey", "-p", PACKAGE, "-c", "android.intent.category.LAUNCHER", "1"));
const sambung = () => connectWebView(9444, () => adb("forward", "tcp:9444", `localabstract:webview_devtools_remote_${adb("shell", "pidof", PACKAGE)}`));

test("kebiasaan pemakai ponsel", async () => {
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

  const hasil = [];
  const potret = (nama) => coba(() => { adb("shell", "screencap", "-p", "/sdcard/l.png"); adb("pull", "/sdcard/l.png", test.info().outputPath(`${nama}.png`)); });
  /** Menjalankan satu kejadian, lalu memastikan aplikasi masih di depan, menjawab, dan masih masuk sebagai kasir. */
  const uji = async (nama, kejadian) => {
    const awal = pid();
    let isi;
    adb("logcat", "-c");
    try {
      const catatan = (await kejadian()) ?? "";
      await sleep(4_000);
      potret(nama);
      const depan = diDepan();
      if (!depan) ikon();
      ({ page } = await sambung());
      const judul = await page.getByRole("heading", { level: 1 }).first().innerText({ timeout: 15_000 });
      const lebar = await page.evaluate(() => `${window.innerWidth}x${window.innerHeight}, melebar ${document.documentElement.scrollWidth - window.innerWidth}`);
      isi = `${depan ? "di depan" : "TIDAK DI DEPAN"} | judul "${judul}" | ${lebar} | ${catatan}`;
    } catch (error) {
      isi = `GAGAL ${error.message.split("\n").slice(0, 3).join(" / ")}`;
      potret(`${nama}-gagal`);
    }
    const akhir = pid();
    const baris = `${nama}: pid ${awal} -> ${akhir}${awal === akhir ? "" : " (PROSES BARU)"} | ${isi}`;
    hasil.push(baris);
    console.log(baris);
    if (awal !== akhir || isi.startsWith("GAGAL")) {
      const info = coba(() => adb("shell", `dumpsys activity exit-info ${PACKAGE}`));
      console.log(info.split("\n").slice(3, 8).join("\n"));
      writeFileSync(test.info().outputPath(`${nama}.txt`), `${baris}\n${info}\n${coba(() => adb("logcat", "-d", "-b", "all", "-v", "time"))}`);
    }
    // Berikutnya selalu mulai dari halaman kasir.
    if (!isi.includes('judul "Kasir"')) {
      ({ page } = await launchAndroid(PACKAGE));
      await expect(page.getByRole("heading", { level: 1, name: "Kasir" })).toBeVisible({ timeout: 30_000 });
    }
  };

  await uji("kembali-sampai-keluar-lalu-ikon", async () => {
    let n = 0;
    while (diDepan() && n < 10) { tombol(4); n += 1; await sleep(1_500); }
    ikon();
    return `Kembali ditekan ${n} kali sampai keluar`;
  });
  await uji("home-lalu-ikon", async () => { tombol(3); await sleep(3_000); ikon(); });
  await uji("huruf-besar", () => void adb("shell", "settings", "put", "system", "font_scale", "1.3"));
  await uji("huruf-normal", () => void adb("shell", "settings", "put", "system", "font_scale", "1.0"));
  await uji("tampilan-besar", () => void adb("shell", "wm", "density", "540"));
  await uji("tampilan-normal", () => void adb("shell", "wm", "density", "reset"));
  await uji("mode-gelap", () => void adb("shell", "cmd", "uimode", "night", "yes"));
  await uji("mode-terang", () => void adb("shell", "cmd", "uimode", "night", "no"));
  await uji("putar-mendatar", () => { adb("shell", "settings", "put", "system", "accelerometer_rotation", "0"); adb("shell", "settings", "put", "system", "user_rotation", "1"); });
  await uji("putar-tegak", () => void adb("shell", "settings", "put", "system", "user_rotation", "0"));
  await uji("layar-mati-lalu-nyala", async () => { tombol(223); await sleep(15_000); tombol(224); await sleep(1_000); adb("shell", "wm", "dismiss-keyguard"); });
  await uji("proses-dibuang-di-latar", async () => { tombol(3); await sleep(3_000); adb("shell", "am", "kill", PACKAGE); await sleep(1_000); const sisa = pid(); ikon(); return `proses setelah dibuang: "${sisa}"`; });
  await uji("ganti-bahasa", async () => { coba(() => adb("shell", "cmd", "locale", "set-app-locales", PACKAGE, "--user", "0", "--locales", "id-ID")); });
  await uji("memori-tipis", () => void coba(() => adb("shell", "am", "send-trim-memory", PACKAGE, "RUNNING_CRITICAL")));
  await uji("mode-pesawat-dibuka-ulang", async () => {
    adb("shell", "cmd", "connectivity", "airplane-mode", "enable"); await sleep(8_000);
    adb("shell", "cmd", "connectivity", "airplane-mode", "disable");
    adb("shell", "am", "force-stop", PACKAGE); ikon(); await sleep(20_000);
  });
  await uji("pdf-saat-proses-dibuang", async () => {
    await page.evaluate(() => { window.location.hash = "#/histori"; });
    await visible(page.getByRole("button", { name: /TRX-/ })).first().click();
    await dialog(page).getByRole("button", { name: "PDF", exact: true }).click();
    await sleep(5_000);
    const pemilih = atas();
    adb("shell", "am", "kill", PACKAGE); await sleep(1_500);
    const sisa = pid();
    potret("pdf-pemilih");
    adb("shell", "uiautomator", "dump", "/sdcard/layar.xml");
    const m = /android:id\/button1"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(adb("shell", "cat", "/sdcard/layar.xml"));
    if (m) adb("shell", "input", "tap", String((+m[1] + +m[3]) >> 1), String((+m[2] + +m[4]) >> 1));
    await sleep(6_000);
    return `pemilih ${pemilih.slice(-90)} | proses setelah dibuang "${sisa}" | berkas ${coba(() => adb("shell", "find /sdcard/ -name 'struk-*' -exec ls -l {} \\; 2>/dev/null || true"))}`;
  });
  // WebView memakai proses terpisah untuk menggambar. Bila proses itu mati, apa yang terjadi pada aplikasi?
  await uji("penggambar-mati", async () => {
    coba(() => adb("root")); await sleep(4_000); adb("wait-for-device");
    const proses = adb("shell", "ps -A -o PID,NAME | grep -i sandboxed_process || true");
    const target = /(\d+)\s+\S*webview\S*sandboxed/i.exec(proses)?.[1];
    if (target) adb("shell", "kill", "-9", target);
    await sleep(5_000);
    return `penggambar ${target}`;
  });
  writeFileSync(test.info().outputPath("ringkasan.txt"), hasil.join("\n"));
});
