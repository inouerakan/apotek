// Sekali pakai: Android membuat ulang jendela aplikasi. Apakah halamannya dimuat ulang, dan apakah sesudahnya masih bekerja?
import { spawn } from "node:child_process";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createConnection, createServer } from "node:net";
import process from "node:process";
import { setTimeout as sleep } from "node:timers/promises";
import { API_ORIGIN } from "./settings.js";
import { adb, expect, launchAndroid, logIn, test } from "./support.js";

const PACKAGE = "com.rakkun.apotek.uat";
const PORT = 9444;
const ADB = process.env.ADB ?? "adb";
const HASIL = "e2e/.artifacts/results/jendela";
mkdirSync(HASIL, { recursive: true });
const coba = (f) => { try { return f(); } catch (error) { return `(${String(error.message).split("\n")[0].slice(0, 160)})`; } };
const sh = (perintah) => coba(() => adb("shell", perintah));
const tulis = (baris) => console.log(`>> ${baris}`);
const pid = () => sh(`pidof ${PACKAGE} || true`);
const diDepan = () => sh("dumpsys activity activities 2>/dev/null | grep -E 'ResumedActivity' | head -1 || true").includes(`${PACKAGE}/`);
let urut = 0;
const foto = (nama) => coba(() => writeFileSync(`${HASIL}/${String(++urut).padStart(2, "0")}-${nama}.png`, execFileSync(ADB, ["exec-out", "screencap", "-p"], { maxBuffer: 2 ** 26 })));
const ulangan = () => sh(`logcat -d -b events | grep -E 'wm_relaunch.*${PACKAGE}' | grep -oE '[0-9a-f]+\\]$' | tr -d ']' | tr '\\n' ' ' || true`).trim();
const bersih = () => sh("logcat -c -b events");

const halaman = async () => {
  coba(() => adb("forward", `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid()}`));
  try {
    return (await (await fetch(`http://127.0.0.1:${PORT}/json`, { signal: AbortSignal.timeout(5_000) })).json()).filter((h) => h.type === "page");
  } catch {
    return [];
  }
};

/** Menjalankan kode di satu halaman lewat protokol debug, dengan batas waktu. */
const nilai = (h, kode, batas = 6_000) => new Promise((selesai) => {
  const ws = new WebSocket(h.webSocketDebuggerUrl);
  const habis = setTimeout(() => { ws.close(); selesai("(tidak menjawab)"); }, batas);
  ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: kode, awaitPromise: true, returnByValue: true } }));
  ws.onmessage = ({ data }) => {
    const pesan = JSON.parse(data);
    if (pesan.id !== 1) return;
    clearTimeout(habis); ws.close();
    selesai(pesan.result?.result?.value ?? JSON.stringify(pesan.result ?? pesan.error).slice(0, 200));
  };
  ws.onerror = () => { clearTimeout(habis); selesai("(galat ws)"); };
});

const LIHAT = `(async () => {
  const kunci = await navigator.locks.query();
  const judul = document.querySelector("h1");
  const memuat = [...document.querySelectorAll("[role=status]")].map((e) => e.getAttribute("aria-label")).filter((t) => /Memuat/.test(t ?? "")).length;
  return JSON.stringify({
    vis: document.visibilityState, tanda: window.__tanda ?? null, isian: document.querySelector("[data-page-search],[role=combobox]")?.value ?? null,
    teks: judul?.innerText || document.body.innerText.replace(/\\s+/g, " ").slice(0, 50), memuat, tinggi: judul ? Math.round(judul.getBoundingClientRect().height) : null, lebar: innerWidth,
    pegang: kunci.held.map((k) => k.name + "@" + k.clientId.slice(0, 4)), antre: kunci.pending.length });
})()`;

async function keadaan() {
  const isi = [];
  for (const h of await halaman()) {
    const d = coba(() => JSON.parse(h.description));
    isi.push({ id: h.id.slice(0, 5), tampil: Boolean(d.visible), terpasang: Boolean(d.attached), ...coba(() => null), ...(await nilai(h, LIHAT).then((v) => coba(() => JSON.parse(v)) ?? v)) });
  }
  return isi;
}
const ringkas = (isi) => (isi.length ? isi.map((h) => `{${h.id} ${h.tampil ? "TAMPIL" : "tersembunyi"} tanda=${h.tanda} isian=${h.isian} teks="${h.teks}" memuat=${h.memuat} h1=${h.tinggi}px lebar=${h.lebar} pegang=[${h.pegang}] antre=${h.antre}}`).join(" ") : "(tidak ada halaman)");
/** Halaman yang dilihat pengguna: yang tampil, atau yang terbaru. */
const yangTampil = (isi) => isi.find((h) => h.tampil) ?? isi[0];

async function tandai(teks) {
  for (const h of await halaman()) await nilai(h, `window.__tanda = ${JSON.stringify(teks)}`);
}

const DESKRIPTOR = "05010906a101050719e029e71500250175019508810295017508810195057501050819012905910295017503910195067508150025650507190029658100c0".match(/../g).map((x) => parseInt(x, 16));
const TOMBOL = (c) => (c === "\n" ? 40 : c === "0" ? 39 : 29 + Number(c));
/** Pemindai barcode USB tiruan: papan ketik HID biasa yang mengetik angka lalu Enter. */
function pemindai(kode, jedaAwal, jedaAkhir) {
  const baris = [{ id: 1, command: "register", name: "Pemindai Uji", vid: 1504, pid: 4608, bus: "usb", descriptor: DESKRIPTOR }, { id: 1, command: "delay", duration: jedaAwal }];
  for (const c of kode) {
    baris.push({ id: 1, command: "report", report: [0, 0, TOMBOL(c), 0, 0, 0, 0, 0] }, { id: 1, command: "delay", duration: 15 }, { id: 1, command: "report", report: [0, 0, 0, 0, 0, 0, 0, 0] }, { id: 1, command: "delay", duration: 15 });
  }
  baris.push({ id: 1, command: "delay", duration: jedaAkhir });
  const alat = spawn(ADB, ["shell", "hid", "-"]);
  let keluaran = "";
  alat.stdout.on("data", (d) => { keluaran += d; }); alat.stderr.on("data", (d) => { keluaran += d; });
  alat.stdin.end(baris.map((b) => JSON.stringify(b)).join("\n") + "\n");
  return { selesai: new Promise((r) => alat.on("exit", (code) => r(`kode ${code} ${keluaran.slice(0, 200)}`))) };
}
const masukan = () => sh("dumpsys window displays 2>/dev/null | grep -m1 -oE '(nokeys|qwerty|12key|-kb)[^ ]* ?[^ ]* ?(nonav|dpad|trackball|wheel|-nav)[^ ]*' || true") || sh("dumpsys activity activities | grep -m1 -oE 'mGlobalConfig[^}]*' || true").slice(0, 200);
const bahasa = (kode) => sh(`cmd locale set-app-locales ${PACKAGE} --user 0 --locales ${kode}`);

test("jendela dibuat ulang", async () => {
  test.setTimeout(1_700_000);
  createServer((phone) => {
    const api = createConnection(new URL(API_ORIGIN).port, "127.0.0.1");
    phone.pipe(api).pipe(phone);
    phone.on("error", () => api.destroy());
    api.on("error", () => phone.destroy());
  }).listen(8080, "127.0.0.1");
  const SDK = Number(adb("shell", "getprop", "ro.build.version.sdk"));
  adb("logcat", "-G", "16M");
  adb("install", "-r", process.env.UAT_APP);
  adb("shell", "pm", "clear", PACKAGE);
  if (SDK >= 37) adb("shell", "pm", "grant", PACKAGE, "android.permission.ACCESS_LOCAL_NETWORK");
  bersih();
  {
    const { page } = await launchAndroid(PACKAGE);
    await page.getByLabel("Alamat laptop").fill("10.0.2.2");
    await page.getByRole("button", { name: "Sambungkan" }).click();
    await expect(page.getByText("Server: 10.0.2.2")).toBeVisible({ timeout: 30_000 });
    await logIn(page, "kasir.demo");
    await expect(page.getByRole("heading", { level: 1, name: "Kasir" })).toBeVisible();
    await page.context().browser().close();
  }
  await sleep(6_000);
  tulis(`awal: dibuat ulang [${ulangan()}] masukan [${masukan()}] ${ringkas(await keadaan())}`);

  // 1. Perubahan yang bisa terjadi saat kasir sedang mengisi.
  const lapisan = sh("cmd overlay list 2>/dev/null | grep -E '^\\[ \\]' | awk '{print $3}' | grep -E 'theme.font|theme.icon|systemui.navbar|theme' | head -20").split(/\s+/);
  const tema = ["com.android.theme.font.notoserifsource", "com.android.theme.icon.square"].find((n) => lapisan.includes(n)) ?? lapisan.find((n) => /theme/.test(n));
  tulis(`lapisan tema yang tersedia: ${lapisan.join(" ").slice(0, 400)} | dipakai: ${tema}`);
  const langkah = [
    ["tema berganti", () => sh(`cmd overlay enable --user 0 ${tema}`), () => sh(`cmd overlay disable --user 0 ${tema}`)],
    ["ukuran tampilan", () => sh("wm density 500"), () => sh("wm density reset")],
    ["ukuran huruf", () => sh("settings put system font_scale 1.3"), () => sh("settings put system font_scale 1.0")],
  ];
  for (const [nama, ubah, balikkan] of langkah) {
    for (const [arah, f] of [["diubah", ubah], ["dikembalikan", balikkan]]) {
      await tandai(`sebelum ${nama} ${arah}`);
      bersih();
      const jawab = f();
      await sleep(7_000);
      const isi = await keadaan();
      const kini = yangTampil(isi);
      tulis(`${nama} ${arah}: ${kini?.tanda === `sebelum ${nama} ${arah}` ? "halaman tetap" : "HALAMAN DIMUAT ULANG"} | dibuat ulang [${ulangan()}] ${jawab ? `| ${jawab}` : ""} | ${isi.length} halaman ${ringkas(isi)}`);
      foto(`${nama}-${arah}`.replace(/\s+/g, "-"));
    }
  }

  // 2. Pemindai barcode dicolokkan.
  await tandai("sebelum pemindai");
  for (const h of await halaman()) await nilai(h, "document.querySelector('[role=combobox]')?.focus()");
  bersih();
  tulis(`masukan sebelum pemindai: [${masukan()}]`);
  const alat = pemindai("8990000000007\n", 7_000, 6_000);
  await sleep(4_500);
  let isi = await keadaan();
  tulis(`pemindai dicolokkan: ${yangTampil(isi)?.tanda === "sebelum pemindai" ? "halaman tetap" : "HALAMAN DIMUAT ULANG"} | dibuat ulang [${ulangan()}] | masukan [${masukan()}] | ${ringkas(isi)}`);
  await sleep(6_500);
  for (const h of await halaman()) tulis(`sesudah memindai: ${String(await nilai(h, "document.visibilityState + ' ' + document.body.innerText.replace(/\\s+/g, ' ').slice(0, 260)"))}`);
  foto("pemindai");
  tulis(`pemindai: ${await alat.selesai}`);
  await sleep(4_000);
  isi = await keadaan();
  tulis(`pemindai dicabut: ${yangTampil(isi)?.tanda === "sebelum pemindai" ? "halaman tetap" : "HALAMAN DIMUAT ULANG"} | dibuat ulang [${ulangan()}] | ${ringkas(isi)}`);

  // 3. Jendela sungguh dibuat ulang (arah tulisan tidak ditangani aplikasi), lalu token kedaluwarsa dan Wi-Fi putus sebentar.
  for (const kode of ["ar", "id"]) {
    await tandai(`sebelum ${kode}`);
    bersih();
    const jawab = bahasa(kode);
    await sleep(8_000);
    isi = await keadaan();
    tulis(`bahasa ${kode}: dibuat ulang [${ulangan()}] ${jawab ? `| ${jawab}` : ""} | ${isi.length} halaman ${ringkas(isi)}`);
  }
  for (const [putaran, tujuan] of [[1, "pasien"], [2, "obat"], [3, "resep"]]) {
    await sleep(65_000);
    if (putaran === 1) {
      sh("cmd connectivity airplane-mode enable"); await sleep(8_000);
      sh("cmd connectivity airplane-mode disable"); await sleep(25_000);
    }
    const kini = (await halaman()).find((h) => coba(() => JSON.parse(h.description)).visible) ?? (await halaman())[0];
    await nilai(kini, `window.location.hash = "#/${tujuan}"`);
    await sleep(15_000);
    isi = await keadaan();
    tulis(`token kedaluwarsa, putaran ${putaran}, buka ${tujuan}: ${yangTampil(isi)?.memuat ? "MACET" : "normal"} | ${isi.length} halaman ${ringkas(isi)}`);
    foto(`kedaluwarsa-${putaran}`);
  }

  // 4. Jendela dibuat ulang tepat saat aplikasi sedang dibuka.
  let gagal = 0;
  let kode = "ar";
  const jeda = [0, 200, 400, 600, 800, 1_000, 1_250, 1_500, 1_750, 2_000, 2_300, 2_600, 3_000, 3_500];
  for (const ms of jeda) {
    adb("shell", "am", "force-stop", PACKAGE); await sleep(800);
    adb("logcat", "-c", "-b", "all");
    adb("shell", "am", "start", "-n", `${PACKAGE}/com.rakkun.apotek.MainActivity`);
    await sleep(ms);
    bahasa(kode); kode = kode === "ar" ? "id" : "ar";
    await sleep(12_000);
    isi = await keadaan();
    const kini = yangTampil(isi);
    const baik = Boolean(pid()) && diDepan() && kini && !kini.memuat && /Kasir/.test(kini.teks ?? "");
    if (!baik) gagal += 1;
    const jatuh = sh("logcat -d -b crash | grep -aE 'signal |FATAL|panicked' | head -2 || true").replace(/\s+/g, " ").slice(0, 200);
    const rust = sh(`logcat -d | grep -aE "Couldn.t find callback|panicked|no available activity|no activity found" | head -3 || true`).replace(/\s+/g, " ").slice(0, 300);
    tulis(`dibuka, lalu dibuat ulang setelah ${ms} ms: ${baik ? "normal" : "GAGAL"} | [${ulangan()}] | ${isi.length} halaman ${ringkas(isi)} | ${jatuh || "tanpa crash"} | ${rust}`);
    if (!baik) { foto(`dibuka-${ms}`); writeFileSync(`${HASIL}/dibuka-${ms}.log`, coba(() => adb("logcat", "-d", "-b", "all", "-v", "time"))); }
  }
  tulis(`dibuat ulang saat dibuka ${jeda.length} kali: gagal ${gagal} kali`);
  bahasa("id");

  // 5. Digeser keluar dari daftar aplikasi terbaru, lalu dibuka lagi.
  let tutup = 0;
  for (const ms of [0, 500, 1_000, 2_000, 3_000, 5_000]) {
    adb("shell", "am", "force-stop", PACKAGE); await sleep(800);
    adb("shell", "am", "start", "-W", "-n", `${PACKAGE}/com.rakkun.apotek.MainActivity`); await sleep(7_000);
    adb("logcat", "-c", "-b", "all");
    const awal = pid();
    sh("input keyevent KEYCODE_APP_SWITCH"); await sleep(2_500);
    if (ms === 0) foto("daftar-aplikasi");
    sh("input swipe 540 1200 540 100 250"); await sleep(1_500);
    const dibuang = !sh("dumpsys activity recents | grep -E 'Recent #' || true").includes(PACKAGE);
    await sleep(ms);
    sh(`monkey -p ${PACKAGE} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1`);
    const depan = [];
    for (let i = 0; i < 8; i++) { await sleep(1_000); depan.push(diDepan() ? 1 : 0); }
    const jatuh = sh("logcat -d -b crash | grep -aE 'signal |FATAL' | head -1 || true").replace(/\s+/g, " ").slice(0, 160);
    if (!depan.at(-1)) tutup += 1;
    tulis(`digeser dari daftar (${dibuang ? "terbuang" : "MASIH ADA"}), dibuka lagi setelah ${ms} ms: ${depan.at(-1) ? "terbuka" : "TERTUTUP"} | depan ${depan.join("")} | pid ${awal} -> ${pid() || "-"} | ${jatuh || "tanpa crash"}`);
  }
  tulis(`digeser lalu dibuka lagi 6 kali: tertutup ${tutup} kali`);
  adb("shell", "am", "force-stop", PACKAGE);
});
