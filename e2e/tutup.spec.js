// Sekali pakai: aplikasi ditutup dengan berbagai cara lalu dibuka lagi. Apakah halamannya tampil dan bertahan?
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createConnection, createServer } from "node:net";
import process from "node:process";
import { setTimeout as sleep } from "node:timers/promises";
import { API_ORIGIN } from "./settings.js";
import { adb, expect, launchAndroid, logIn, test } from "./support.js";

const PACKAGE = "com.rakkun.apotek.uat";
const PORT = 9444;
const HASIL = "e2e/.artifacts/results/tutup";
mkdirSync(HASIL, { recursive: true });
const coba = (f) => { try { return f(); } catch (error) { return `(${String(error.message).split("\n")[0].slice(0, 160)})`; } };
const sh = (perintah) => coba(() => adb("shell", perintah));
const tulis = (baris) => console.log(`>> ${baris}`);
const pid = () => sh(`pidof ${PACKAGE} || true`);
const diDepan = () => sh("dumpsys activity activities 2>/dev/null | grep -E 'ResumedActivity' | head -1 || true").includes(`${PACKAGE}/`);
const tugas = () => /taskId=(\d+)/.exec(sh(`am stack list | grep -F '${PACKAGE}/' | head -1`))?.[1];
const diDaftar = () => sh("dumpsys activity recents | grep -E 'Recent #' || true").includes(PACKAGE);
const foto = (nama) => coba(() => writeFileSync(`${HASIL}/${nama}.png`, execFileSync(process.env.ADB ?? "adb", ["exec-out", "screencap", "-p"], { maxBuffer: 2 ** 26 })));
const buka = () => sh(`monkey -p ${PACKAGE} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1`);

/** Judul halaman yang tampil, dibaca lewat protokol debug. */
async function judul() {
  const p = pid();
  if (!p) return "";
  coba(() => adb("forward", `tcp:${PORT}`, `localabstract:webview_devtools_remote_${p}`));
  try {
    const h = (await (await fetch(`http://127.0.0.1:${PORT}/json`, { signal: AbortSignal.timeout(2_000) })).json()).filter((x) => x.type === "page")[0];
    if (!h) return "";
    return await new Promise((selesai) => {
      const ws = new WebSocket(h.webSocketDebuggerUrl);
      const habis = setTimeout(() => { ws.close(); selesai(""); }, 2_000);
      ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: "document.querySelector('h1')?.innerText ?? ''", returnByValue: true } }));
      ws.onmessage = ({ data }) => { clearTimeout(habis); ws.close(); selesai(JSON.parse(data).result?.result?.value ?? ""); };
      ws.onerror = () => { clearTimeout(habis); selesai(""); };
    });
  } catch {
    return "";
  }
}
/** Menunggu halaman Kasir (masih masuk) tampil dan bertahan lima detik di proses yang sama. Dimulai ulang oleh Android boleh, asal akhirnya tampil. */
async function tampil() {
  const mulai = Date.now();
  let ulang = 0;
  let terakhir = "";
  while (Date.now() - mulai < 30_000) {
    terakhir = diDepan() ? await judul() : "";
    if (terakhir === "Kasir") {
      const ms = Date.now() - mulai;
      const p = pid();
      await sleep(5_000);
      if (pid() === p && diDepan()) return `tampil ${ms} ms${ulang ? `, dimulai ulang Android ${ulang}x` : ""}`;
      ulang += 1;
    }
    await sleep(200);
  }
  return `TIDAK TAMPIL (${diDepan() ? `judul "${terakhir}"` : "tertutup"})`;
}
const crash = () => sh("logcat -d -b crash | grep -aE 'signal [0-9]+ |FATAL|FORTIFY' | head -2 || true").replace(/\s+/g, " ").slice(0, 230);
async function mulai() {
  adb("shell", "am", "force-stop", PACKAGE); await sleep(700);
  adb("shell", "am", "start", "-W", "-n", `${PACKAGE}/com.rakkun.apotek.MainActivity`); await sleep(5_000);
  adb("logcat", "-c", "-b", "all");
}

test("ditutup lalu dibuka lagi", async () => {
  test.setTimeout(2_300_000);
  createServer((phone) => {
    const api = createConnection(new URL(API_ORIGIN).port, "127.0.0.1");
    phone.pipe(api).pipe(phone);
    phone.on("error", () => api.destroy());
    api.on("error", () => phone.destroy());
  }).listen(8080, "127.0.0.1");
  coba(() => adb("root")); await sleep(5_000); adb("wait-for-device");
  adb("logcat", "-G", "16M");
  adb("install", "-r", process.env.UAT_APP);
  adb("shell", "pm", "clear", PACKAGE);
  if (Number(adb("shell", "getprop", "ro.build.version.sdk")) >= 37) adb("shell", "pm", "grant", PACKAGE, "android.permission.ACCESS_LOCAL_NETWORK");
  {
    const { page } = await launchAndroid(PACKAGE);
    await page.getByLabel("Alamat laptop").fill("10.0.2.2");
    await page.getByRole("button", { name: "Sambungkan" }).click();
    await expect(page.getByText("Server: 10.0.2.2")).toBeVisible({ timeout: 30_000 });
    await logIn(page, "kasir.demo");
    await expect(page.getByRole("heading", { level: 1, name: "Kasir" })).toBeVisible();
    await page.context().browser().close();
  }
  const JEDA = [0, 50, 100, 150, 200, 300];
  const cara = [
    ["dibuang saat di layar", 30, async () => { sh(`am stack remove ${tugas()}`); }],
    ["digeser dari daftar", 24, async () => {
      sh("input keyevent KEYCODE_APP_SWITCH"); await sleep(2_500);
      for (let k = 0; k < 5 && diDaftar(); k++) { sh("input swipe 540 1300 540 150 120"); await sleep(400); }
    }],
    ["Beranda lalu dibuang", 2, async () => { sh("input keyevent KEYCODE_HOME"); await sleep(2_500); sh(`am stack remove ${tugas()}`); }],
    ["dibunuh Android di latar", 2, async () => { sh("input keyevent KEYCODE_HOME"); await sleep(4_000); sh(`am kill ${PACKAGE}`); await sleep(500); }],
    ["Kembali sampai keluar", 2, async () => { for (let i = 0; diDepan() && i < 10; i++) { sh("input keyevent KEYCODE_BACK"); await sleep(400); } }],
    ["Layanan Google Play mati, tidak dibuka lagi", 2, async () => { sh("kill -9 $(pidof com.google.android.gms.persistent)"); }],
  ];
  const ringkasan = {};
  for (const [nama, kali, tutup] of cara) {
    const n = (ringkasan[nama] = { kali, gagal: 0, crash: 0, prosesBaru: 0 });
    for (let i = 0; i < kali; i++) {
      await mulai();
      const awal = pid();
      await tutup();
      const masihAda = nama === "digeser dari daftar" && diDaftar();
      const jeda = JEDA[i % JEDA.length];
      await sleep(jeda);
      const antara = pid();
      if (!nama.startsWith("Layanan")) buka();
      const hasil = await tampil();
      const c = crash();
      const akhir = pid();
      const berkas = `${nama.replace(/\W+/g, "-")}-${i}`;
      if (!hasil.startsWith("tampil")) { n.gagal += 1; foto(berkas); }
      if (hasil.includes("ulang")) n.dimulaiUlang = (n.dimulaiUlang ?? 0) + 1;
      if (masihAda) n.tidakTergeser = (n.tidakTergeser ?? 0) + 1;
      writeFileSync(`${HASIL}/${berkas}.log`, coba(() => adb("logcat", "-d", "-b", "events", "-b", "crash")));
      if (/signal|FATAL/.test(c)) n.crash += 1;
      if (akhir !== awal) n.prosesBaru += 1;
      tulis(`${nama}${masihAda ? " (MASIH ADA di daftar)" : ""} #${i}, jeda ${jeda} ms: ${hasil} | pid ${awal} -> ${antara || "mati"} -> ${akhir || "mati"} | ${c || "tanpa crash"} | ${sh(`dumpsys activity exit-info ${PACKAGE} | grep -m1 -oE 'reason=.*' || true`).slice(0, 110)}`);
    }
  }
  tulis(`SELESAI: ${JSON.stringify(ringkasan)}`);
  adb("shell", "am", "force-stop", PACKAGE);
  expect(Object.values(ringkasan).reduce((a, n) => a + n.gagal, 0)).toBe(0);
});
