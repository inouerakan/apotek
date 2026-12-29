// Sekali pakai: mengikuti docs/UAT-ANDROID.md bagian 1 sampai 3 seperti pemilik, tanpa alat debug: unduh APK di Chrome,
// pasang lewat layar pemasangan, buka lewat tombolnya, sambungkan ke `npm run uat`, lalu masuk.
import { execFileSync } from "node:child_process";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import process from "node:process";
import { setTimeout as sleep } from "node:timers/promises";

const { ADB, UAT_IP, UAT_SANDI } = process.env;
const PAKET = "com.rakkun.apotek.uat";
const adb = (...a) => execFileSync(ADB, a, { encoding: "utf8", maxBuffer: 2 ** 26 }).trim();
const sh = (perintah) => { try { return adb("shell", perintah); } catch (e) { return `(${e.message.split("\n")[0]})`; } };
const API = Number(sh("getprop ro.build.version.sdk"));
const hasil = "e2e/.artifacts/results/pasang";
mkdirSync(hasil, { recursive: true });
let urut = 0;
const foto = (nama) => {
  try { writeFileSync(`${hasil}/${String(++urut).padStart(2, "0")}-${nama.replace(/[^a-z0-9]+/gi, "-").slice(0, 40)}.png`, execFileSync(ADB, ["exec-out", "screencap", "-p"], { maxBuffer: 2 ** 26 })); } catch { /* layar berikutnya tetap difoto */ }
};
const polos = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
async function layar() {
  for (let i = 0; i < 6; i++) {
    const xml = sh("rm -f /data/local/tmp/u.xml; uiautomator dump /data/local/tmp/u.xml >/dev/null 2>&1; cat /data/local/tmp/u.xml 2>/dev/null");
    if (xml.includes("<node")) {
      return [...xml.matchAll(/<node ([^>]*)>/g)].map(([, a]) => {
        const g = (k) => polos(new RegExp(`(?:^| )${k}="([^"]*)"`).exec(a)?.[1] ?? "");
        const [x1, y1, x2, y2] = (g("bounds").match(/\d+/g) ?? [0, 0, 0, 0]).map(Number);
        return { teks: (g("text") || g("content-desc")).trim(), kelas: g("class").split(".").at(-1), id: g("resource-id").split("/").at(-1), aktif: g("enabled") !== "false", x: Math.round((x1 + x2) / 2), y: Math.round((y1 + y2) / 2) };
      });
    }
    await sleep(1_500);
  }
  return [];
}
let terakhir = "";
function catat(simpul) {
  const isi = [...new Set(simpul.map((s) => s.teks).filter(Boolean))].join(" | ").slice(0, 700);
  if (isi !== terakhir) console.log(`   layar: ${isi}`);
  terakhir = isi;
}
const ketuk = (s) => adb("shell", "input", "tap", String(s.x), String(s.y));
/** Mengetuk tulisan pertama yang cocok sampai syaratnya terpenuhi. */
async function sampai(nama, syarat, pola, { batas = 120, buntu } = {}) {
  console.log(`== ${nama}`);
  const mulai = Date.now();
  let diam = 0;
  while (Date.now() - mulai < batas * 1_000) {
    if (await syarat()) { foto(`${nama}-selesai`); console.log(`   selesai dalam ${Math.round((Date.now() - mulai) / 1000)} dtk`); return; }
    const simpul = await layar();
    catat(simpul);
    let kena;
    for (const p of pola) if ((kena = simpul.filter((s) => s.aktif && p.test(s.teks)).at(-1))) break;
    if (kena) {
      foto(`${nama}-${kena.teks}`); console.log(`   ketuk: ${kena.teks}`); ketuk(kena); diam = 0;
      if (/sumber ini|from this source/i.test(kena.teks)) { await sleep(2_500); if ((await layar()).some((s) => /sumber ini|from this source/i.test(s.teks))) sh("input keyevent 4"); }
    } else if (++diam === 5 && buntu) { diam = 0; await buntu(); }
    await sleep(2_500);
  }
  foto(`${nama}-GAGAL`); catat(await layar());
  console.log(sh("dumpsys activity activities 2>/dev/null | grep -E 'ResumedActivity'; ls -la /sdcard/Download/; logcat -d -v brief | grep -iE 'chromium|cr_|AndroidRuntime|download|PackageInstaller' | tail -40"));
  throw new Error(`Berhenti di "${nama}"`);
}
const depan = () => sh("dumpsys activity activities 2>/dev/null | grep -E 'ResumedActivity' | head -1");
const terpasang = () => sh(`pm path ${PAKET} || true`).startsWith("package:");

console.log(`Android API ${API}, bahasa ${sh("getprop persist.sys.locale")} ${sh("settings get system system_locales")}, Chrome ${sh("dumpsys package com.android.chrome | grep -m1 versionName")}`);
const ukuran = statSync("server/var/uat/mandala-medika-uat.apk").size;
const url = `http://${UAT_IP}:8081/apk`;
console.log(`alamat ${url}, ukuran seharusnya ${ukuran}`);
sh("input keyevent KEYCODE_HOME"); await sleep(15_000);
// Layar perkenalan Chrome yang masih baru; di ponsel pemilik sudah lewat.
const KENALAN = [/^(Use without an account|Gunakan tanpa akun|Stay signed out|Tetap logout)$/i, /^(No thanks|Lain kali|Tidak, terima kasih|Jangan izinkan|Don.t allow)$/i, /^(Accept.*continue|Terima.*lanjutkan|Got it|Mengerti|Oke, mengerti|More|Lainnya|Lanjutkan|Continue)$/i];
let bilah;
await sampai("buka Chrome", async () => { bilah = (await layar()).find((s) => /^(search_box_text|url_bar)$/.test(s.id)); return Boolean(bilah); }, [...KENALAN, /^Chrome$/], { batas: 240 });
ketuk(bilah); await sleep(3_000);
adb("shell", "input", "text", url); await sleep(1_500); foto("alamat-diketik");
sh("input keyevent 66"); await sleep(4_000); foto("setelah-enter");
const IYA = [/^(Download anyway|Tetap download|Keep|Simpan|Pertahankan|Lanjutkan ke situs|Continue to site)$/i, /^(Download|Unduh|Continue|Lanjutkan|OK|Oke|Allow|Izinkan)$/i, ...KENALAN];
await sampai("unduh di Chrome", () => sh("ls -l /sdcard/Download/").includes(` ${ukuran} `), IYA, { batas: 180 });
console.log(sh("ls -l /sdcard/Download/"));
const PASANG = [/^(Install anyway|Tetap instal|Instal saja)$/i, /^(Install|Instal|Pasang|Update)$/i, /^(Settings|Setelan)$/i, /^(Allow from this source|Izinkan dari sumber ini)$/i, /^(Open|Buka)$/i];
await sampai("pasang", terpasang, PASANG, {
  batas: 240,
  buntu: async () => { sh("cmd statusbar expand-notifications"); await sleep(2_500); const s = await layar(); catat(s); const n = s.find((x) => /mandala-medika-uat/.test(x.teks)); if (n) { foto("notifikasi"); ketuk(n); } else sh("cmd statusbar collapse"); },
});
// Di Android 17 dialog izin langsung tampil di depan aplikasi.
await sampai("buka dari layar pemasangan", () => /^\d+$/.test(sh(`pidof ${PAKET} || true`)) && !/packageinstaller.*InstallSuccess/i.test(depan()), [/^(Open|Buka)$/i], { batas: 90 });
if (API >= 37) await sampai("izin jaringan lokal", () => sh(`dumpsys package ${PAKET} | grep -m1 'ACCESS_LOCAL_NETWORK: granted=true' || true`).includes("granted=true"), [/^(Allow|Izinkan)$/i], { batas: 90 });

const kolom = async (n) => { for (let i = 0; i < 20; i++) { const k = (await layar()).filter((s) => s.kelas === "EditText"); if (k.length >= n) return k; await sleep(2_000); } catat(await layar()); throw new Error("Kolom isian tidak tampil"); };
const isi = async (s, teks) => { ketuk(s); await sleep(1_500); adb("shell", "input", "text", teks); await sleep(1_000); };
await isi((await kolom(1)).at(-1), UAT_IP); // yang terakhir: kolom di dialog, bukan Username di belakangnya
console.log(`   keyboard tampil: ${sh("dumpsys input_method | grep -o -m1 'mInputShown=[a-z]*'")}`); foto("alamat-diisi");
let ada = async (p) => { const s = await layar(); catat(s); return s.some((x) => p.test(x.teks)); };
// Android memecah "Server: (alamat)" menjadi dua simpul; dialognya tertutup berarti tombol Sambungkan sudah tidak ada.
await sampai("sambungkan", async () => { const t = (await layar()).map((x) => x.teks); return t.includes(UAT_IP) && t.includes("Ganti alamat") && !t.includes("Sambungkan"); }, [/^Sambungkan$/], { batas: 90 });
const [akun, sandi] = await kolom(2);
await isi(akun, "kasir.demo"); await isi(sandi, UAT_SANDI); foto("akun-diisi");
await sampai("masuk", () => ada(/^(Menu Kasir|Kasir|Cari obat.*|Keranjang.*)$/i), [/^Masuk$/], { batas: 90 });
await sleep(3_000); foto("setelah-masuk"); catat(await layar());

const pid = () => sh(`pidof ${PAKET}`);
const awal = pid();
let n = 0;
while (depan().includes(PAKET) && n < 10) { sh("input keyevent 4"); n += 1; await sleep(700); }
console.log(`== Kembali ${n}x sampai keluar, lalu dibuka lagi. Di depan: ${depan().slice(0, 120)}`);
sh(`monkey -p ${PAKET} -c android.intent.category.LAUNCHER 1`);
await sleep(7_000);
foto("dibuka-lagi");
const akhir = pid();
console.log(`   pid ${awal} -> ${akhir}, di depan: ${depan().includes(PAKET)}`);
if (akhir !== awal || !depan().includes(PAKET)) throw new Error("Aplikasi tertutup setelah Kembali lalu dibuka lagi");
console.log("SEMUA LANGKAH SELESAI");
