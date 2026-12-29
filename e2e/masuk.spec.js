// Sekali pakai: ratusan kali masuk lalu keluar, untuk mencari "Masuk ditekan, tidak terjadi apa-apa".
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createConnection, createServer } from "node:net";
import process from "node:process";
import { setTimeout as sleep } from "node:timers/promises";
import { API_ORIGIN, PASSWORD } from "./settings.js";
import { adb, dialog, expect, launchAndroid, test } from "./support.js";

const PACKAGE = "com.rakkun.apotek.uat";
const PORT = 9444;
const ADB = process.env.ADB ?? "adb";
const BUNUH = process.env.GMS === "bunuh";
const LAMA = Number(process.env.LAMA ?? 1_200) * 1_000;
const HASIL = "e2e/.artifacts/results/masuk";
mkdirSync(HASIL, { recursive: true });
const coba = (f) => { try { return f(); } catch (error) { return `(${String(error.message).split("\n")[0].slice(0, 160)})`; } };
const sh = (perintah) => coba(() => adb("shell", perintah));
const tulis = (baris) => console.log(`>> ${baris}`);
const pid = () => sh(`pidof ${PACKAGE} || true`);
const simpan = (nama, isi) => writeFileSync(`${HASIL}/${nama}`, isi);
const foto = (nama) => coba(() => simpan(`${nama}.png`, execFileSync(ADB, ["exec-out", "screencap", "-p"], { maxBuffer: 2 ** 26 })));

/** Semua permintaan yang benar-benar sampai ke laptop. */
const lewat = [];
const halaman = async () => {
  coba(() => adb("forward", `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid()}`));
  try {
    return (await (await fetch(`http://127.0.0.1:${PORT}/json`, { signal: AbortSignal.timeout(4_000) })).json()).filter((h) => h.type === "page");
  } catch {
    return [];
  }
};
const nilai = (h, kode, batas = 3_000) => new Promise((selesai) => {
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

const PASANG = `(() => {
  if (window.__jejak) return "sudah";
  window.__jejak = [];
  const catat = (e) => { const t = e.target; window.__jejak.push(Math.round(performance.now()) + " " + e.type + (e.key ? "[" + e.key + "]" : "") + " " + (t?.getAttribute?.("autocomplete") || t?.innerText?.slice?.(0, 12) || t?.tagName || "jendela")); if (window.__jejak.length > 400) window.__jejak.splice(0, 200); };
  for (const t of ["keydown", "keypress", "keyup", "pointerdown", "pointerup", "pointercancel", "mousedown", "mouseup", "click", "submit", "invalid", "focusin", "focusout", "touchstart", "touchend", "touchcancel", "change", "hashchange", "blur", "focus", "visibilitychange"]) addEventListener(t, catat, true);
  visualViewport.addEventListener("resize", () => window.__jejak.push(Math.round(performance.now()) + " tinggi " + Math.round(visualViewport.height)));
  return "terpasang";
})()`;
const LIHAT = `(() => {
  const nama = document.querySelector("[autocomplete=username]"), sandi = document.querySelector("[autocomplete=current-password]"), tombol = document.querySelector("button[type=submit]");
  return JSON.stringify({ h1: document.querySelector("h1")?.innerText ?? null, hash: location.hash, nama: nama?.value ?? null, sandi: sandi?.value.length ?? null,
    tombol: tombol ? { mati: tombol.disabled, sibuk: tombol.getAttribute("aria-busy") } : null, pesan: document.querySelector("[role=alert]")?.innerText ?? null, aktif: document.activeElement?.getAttribute("autocomplete") ?? document.activeElement?.tagName, kini: Math.round(performance.now()) });
})()`;
const lihat = async () => {
  const h = (await halaman())[0];
  if (!h) return { hilang: true };
  const v = await nilai(h, LIHAT);
  try { return JSON.parse(v); } catch { return { diam: v }; }
};

/** Letak WebView di layar: jumlah letak semua induknya. */
function letakHalaman() {
  const baris = sh("dumpsys activity top").split("\n");
  let i = baris.findLastIndex((b) => b.includes("RustWebView{"));
  let atas = 0;
  for (let dalam = Infinity; i >= 0; i--) {
    const m = /^(\s*)\S+\{\S+ \S+ \S+ -?\d+,(-?\d+)-/.exec(baris[i]);
    if (!m || m[1].length >= dalam) continue;
    atas += Number(m[2]); dalam = m[1].length;
    if (baris[i].includes("DecorView")) break;
  }
  return atas;
}

/** Tumpukan semua utas aplikasi dan mesin halamannya. */
function tumpukan(nama) {
  const mesin = sh("ps -A -o PID,NAME | grep sandboxed_process | grep webview | awk '{print $1}'").split(/\s+/).filter(Boolean);
  simpan(`${nama}-proses.txt`, [sh("ps -A -o PID,PPID,S,ETIME,NAME | grep -E 'rakkun|webview|gms'"), sh(`top -H -b -n 1 -p ${[pid(), ...mesin].join(",")} | head -60`), sh("dumpsys activity processes | grep -A25 rakkun | head -120")].join("\n\n"));
  for (const p of [pid(), ...mesin]) simpan(`${nama}-tumpukan-${p}.txt`, sh(`debuggerd -b ${p} 2>&1`));
  simpan(`${nama}-java.txt`, sh(`debuggerd -j ${pid()} 2>&1`));
}

const AKUN = [["kasir.demo", "Kasir"], ["dokter.demo", "Resep"], ["apoteker.demo", "Resep"], ["admin.demo", "Resep"]];
const CARA = ["enter", "enter-lompat", "klik", "ketuk"];

async function buka() {
  const hasil = await launchAndroid(PACKAGE);
  const alamat = hasil.page.getByLabel("Alamat laptop");
  await expect(alamat.or(hasil.page.getByLabel("Username")).or(hasil.page.getByRole("button", { name: "Lainnya" })).first()).toBeVisible({ timeout: 40_000 });
  if (await alamat.isVisible()) {
    await alamat.fill("10.0.2.2");
    await hasil.page.getByRole("button", { name: "Sambungkan" }).click();
    await expect(hasil.page.getByText("Server: 10.0.2.2")).toBeVisible({ timeout: 40_000 });
  }
  return hasil.page;
}

test("masuk berulang", async () => {
  test.setTimeout(LAMA + 600_000);
  createServer((phone) => {
    const api = createConnection(new URL(API_ORIGIN).port, "127.0.0.1");
    let kini = null;
    phone.on("data", (d) => {
      const baris = /^(GET|POST|PATCH|PUT|DELETE|OPTIONS) (\S+)/.exec(d.toString("latin1", 0, 300));
      if (baris) lewat.push((kini = { t: Date.now(), apa: `${baris[1]} ${baris[2].replace("/api/v1", "").slice(0, 60)}`, status: null }));
      api.write(d);
    });
    api.on("data", (d) => { const s = /^HTTP\/1\.1 (\d+)/.exec(d.toString("latin1", 0, 20)); if (s && kini) { kini.status = Number(s[1]); kini.ms = Date.now() - kini.t; } phone.write(d); });
    api.on("end", () => phone.end()).on("error", () => phone.destroy());
    phone.on("error", () => undefined).on("close", () => api.destroy());
  }).listen(8080, "127.0.0.1");

  coba(() => adb("root")); await sleep(5_000); adb("wait-for-device");
  adb("logcat", "-G", "16M");
  adb("install", "-r", process.env.UAT_APP);
  adb("shell", "pm", "clear", PACKAGE);
  if (Number(adb("shell", "getprop", "ro.build.version.sdk")) >= 37) adb("shell", "pm", "grant", PACKAGE, "android.permission.ACCESS_LOCAL_NETWORK");
  let page = await buka();
  const mulai = Date.now();
  const waktu = [];
  const hitung = { masuk: 0, gagal: 0, mati: 0 };
  for (let i = 0; Date.now() - mulai < LAMA; i++) {
    const [akun, judul] = AKUN[i % AKUN.length];
    const cara = CARA[Math.floor(i / AKUN.length) % CARA.length];
    const tujuan = cara === "enter-lompat" ? "Resep" : judul;
    let langkah = "isi";
    try {
      await page.evaluate(PASANG);
      await page.getByLabel("Username").fill(akun);
      const sandi = page.getByLabel("Kata sandi", { exact: true });
      await sandi.fill(PASSWORD);
      hitung.masuk += 1;
      const sebelum = lewat.length;
      const t0 = Date.now();
      const pidAwal = pid();
      langkah = cara;
      if (cara === "klik") await page.getByRole("button", { name: "Masuk" }).click();
      else if (cara === "ketuk") {
        // Jari sungguhan: tunggu papan ketik tenang, lalu ketuk di titik layar tombolnya.
        await sleep(700);
        const k = await page.evaluate(() => { const r = [...document.querySelectorAll("button")].find((b) => b.innerText === "Masuk").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, d: devicePixelRatio }; });
        const atas = letakHalaman();
        if (hitung.masuk < 20) tulis(`#${i} letak halaman ${atas}, tombol di ${JSON.stringify(k)}`);
        sh(`input tap ${Math.round(k.x * k.d)} ${Math.round(k.y * k.d) + atas}`);
      } else {
        await sandi.press("Enter");
        if (cara === "enter-lompat") await page.evaluate(() => { window.location.hash = "#/resep"; });
      }
      if (BUNUH) { await sleep((i * 170) % 2_200); sh("kill -9 $(pidof com.google.android.gms.persistent)"); }
      langkah = "tunggu";
      let isi;
      for (;;) {
        isi = await lihat();
        if (isi.h1 === tujuan || Date.now() - t0 > 12_000 || pid() !== pidAwal) break;
        await sleep(150);
      }
      if (pid() !== pidAwal) {
        hitung.mati += 1;
        tulis(`#${i} ${cara} ${akun}: APLIKASI MATI | ${sh(`dumpsys activity exit-info ${PACKAGE} | grep -m1 -o 'reason=.*' || true`).slice(0, 160)}`);
        page = await buka();
        if (await page.getByRole("button", { name: "Lainnya" }).isVisible()) await keluar();
        continue;
      }
      if (isi.h1 !== tujuan) {
        hitung.gagal += 1;
        const nama = `gagal-${i}`;
        foto(nama);
        tulis(`#${i} ${cara} ${akun}: GAGAL sesudah ${Date.now() - t0} ms | ${JSON.stringify(isi)} | ke server: ${lewat.slice(sebelum).map((l) => `+${l.t - t0} ${l.apa} ${l.status} ${l.ms}ms`).join("; ") || "TIDAK ADA"}`);
        const h = (await halaman())[0];
        tulis(`#${i} jejak: ${h ? await nilai(h, "JSON.stringify(window.__jejak?.slice(-40))") : "tanpa halaman"}`);
        tumpukan(nama);
        tulis(`#${i} Layanan Google Play mati di sekitar: ${sh("logcat -d -b events | grep -aE 'am_proc_died.*gms' | tail -3 | cut -c1-90").replace(/\s+/g, " ")} | jam ponsel ${sh("date +%T")}`);
        simpan(`${nama}.log`, coba(() => adb("logcat", "-d", "-b", "all")).split("\n").slice(-6_000).join("\n"));
        const macet = Date.now();
        while (isi.h1 !== tujuan && Date.now() - macet < 45_000) { await sleep(1_000); isi = await lihat(); }
        tulis(`#${i} ${isi.h1 === tujuan ? `PULIH sendiri ${Date.now() - t0} ms sesudah ditekan` : `TIDAK pulih dalam ${Date.now() - t0} ms`} | ${JSON.stringify(isi)} | ke server: ${lewat.slice(sebelum).map((l) => `+${l.t - t0} ${l.apa} ${l.status} ${l.ms}ms`).join("; ") || "TIDAK ADA"}`);
        foto(`${nama}-akhir`);
        if (isi.h1 !== tujuan) {
          if (!isi.diam) {
            await sandi.press("Enter").catch(() => undefined);
            await sleep(5_000);
            tulis(`#${i} ditekan sekali lagi: ${JSON.stringify(await lihat())}`);
          }
          page = await buka();
        }
      } else waktu.push(Date.now() - t0);
      langkah = "keluar";
      if (await page.getByRole("button", { name: "Lainnya" }).isVisible()) await keluar();
    } catch (error) {
      tulis(`#${i} ${cara} ${akun}: galat di langkah ${langkah}: ${String(error.message).split("\n")[0].slice(0, 200)} | ${JSON.stringify(await lihat())}`);
      foto(`galat-${i}`);
      tumpukan(`galat-${i}`);
      page = await buka();
      if (await page.getByRole("button", { name: "Lainnya" }).isVisible()) await keluar().catch(() => undefined);
    }
  }
  waktu.sort((a, b) => a - b);
  tulis(`SELESAI: masuk ${hitung.masuk} kali, gagal ${hitung.gagal}, aplikasi mati ${hitung.mati} | lama masuk median ${waktu[waktu.length >> 1]} ms, terlama ${waktu.at(-1)} ms`);
  adb("shell", "am", "force-stop", PACKAGE);

  async function keluar() {
    await page.getByRole("button", { name: "Lainnya" }).click();
    await dialog(page).getByRole("button", { name: "Keluar" }).click();
    await expect(page.getByLabel("Username")).toBeVisible();
  }
});
