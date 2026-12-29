// Sekali pakai: Layanan Google Play dimatikan sengaja pada jeda berbeda setelah aplikasi dibuka, lalu keluar dengan Kembali.
import { writeFileSync } from "node:fs";
import { createConnection, createServer } from "node:net";
import process from "node:process";
import { setTimeout as sleep } from "node:timers/promises";
import { API_ORIGIN } from "./settings.js";
import { adb, expect, launchAndroid, logIn, test } from "./support.js";

const PACKAGE = "com.rakkun.apotek.uat";
const API = Number(adb("shell", "getprop", "ro.build.version.sdk"));
const coba = (f) => { try { return f(); } catch (error) { return `(${error.message.split("\n")[0]})`; } };
const pid = () => coba(() => adb("shell", `pidof ${PACKAGE} || true`));
const diDepan = () => coba(() => adb("shell", "dumpsys activity activities 2>/dev/null | grep -E 'ResumedActivity' | head -1 || true")).includes(`${PACKAGE}/`);
const mulai = () => { adb("shell", "am", "start", "-W", "-n", `${PACKAGE}/com.rakkun.apotek.MainActivity`); };
const kait = () => coba(() => adb("shell", `dumpsys activity providers 2>/dev/null | grep -E '${PACKAGE}/u0' | grep -vE 'proc=|launchingApp' | sort | uniq -c | head -5 || true`)).replace(/\s+/g, " ");
const penyedia = () => coba(() => adb("shell", `dumpsys activity providers 2>/dev/null | grep -B40 -E ' -> .*${PACKAGE}/u0' | grep -oE 'ContentProviderRecord\\{[^}]*\\}' | sort -u | head -8 || true`)).replace(/\s+/g, " ");
const tulis = (baris) => console.log(`>> ${baris}`);

test("Layanan Google Play mati dan tombol Kembali", async () => {
  test.setTimeout(1_500_000);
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
  if (API >= 37) adb("shell", "pm", "grant", PACKAGE, "android.permission.ACCESS_LOCAL_NETWORK");
  const { page } = await launchAndroid(PACKAGE);
  await page.getByLabel("Alamat laptop").fill("10.0.2.2");
  await page.getByRole("button", { name: "Sambungkan" }).click();
  await expect(page.getByText("Server: 10.0.2.2")).toBeVisible();
  await logIn(page, "kasir.demo");
  await expect(page.getByRole("heading", { level: 1, name: "Kasir" })).toBeVisible();
  await sleep(20_000);

  let mati = 0;
  for (const jeda of [0, 250, 500, 750, 1_000, 1_250, 1_500, 1_750, 2_000, 2_500, 3_000, 4_000, 5_000, 7_000]) {
    adb("shell", "am", "force-stop", PACKAGE); await sleep(700);
    adb("logcat", "-c", "-b", "all");
    mulai();
    const awal = pid();
    await sleep(jeda);
    const terkait = kait();
    const siapa = terkait ? penyedia() : "";
    const gms = coba(() => adb("shell", "pidof com.google.android.gms.persistent && kill -9 $(pidof com.google.android.gms.persistent) || true"));
    await sleep(4_000);
    const hidup = pid() === awal && diDepan();
    if (!hidup) mati += 1;
    const sebab = hidup ? "" : coba(() => adb("shell", `dumpsys activity exit-info ${PACKAGE} | grep -m1 'process=${PACKAGE} '; dumpsys activity exit-info ${PACKAGE} | grep -A2 -m1 'process=${PACKAGE} ' | grep -o 'description=.*' || true`)).replace(/\s+/g, " ");
    tulis(`GMS dimatikan ${jeda} ms setelah tampil: ${hidup ? "tetap hidup" : "MATI"} | gms ${gms} | kait [${terkait}] ${siapa} | ${sebab}`);
    if (!hidup) writeFileSync(test.info().outputPath(`gms-${jeda}.txt`), coba(() => adb("logcat", "-d", "-b", "all", "-v", "time")));
    await sleep(3_000);
  }
  tulis(`GMS dimatikan 14 kali: aplikasi mati ${mati} kali`);

  let tutup = 0;
  for (const jeda of [0, 500, 1_000, 1_500, 2_000, 4_000]) {
    adb("shell", "am", "force-stop", PACKAGE); await sleep(1_000);
    mulai(); await sleep(6_000);
    const awal = pid();
    adb("logcat", "-c", "-b", "all");
    let n = 0;
    while (diDepan() && n < 10) { adb("shell", "input", "keyevent", "4"); n += 1; await sleep(400); }
    await sleep(jeda);
    coba(() => adb("shell", `monkey -p ${PACKAGE} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1`));
    const depan = [];
    for (let i = 0; i < 8; i++) { await sleep(1_000); depan.push(diDepan() ? 1 : 0); }
    const jatuh = coba(() => adb("shell", "logcat -d -b crash | grep -aE 'signal ' | head -1 || true")).replace(/\s+/g, " ").slice(0, 130);
    if (!depan.at(-1)) tutup += 1;
    tulis(`Kembali ${n}x, dibuka lagi setelah ${jeda} ms: ${depan.at(-1) ? "terbuka" : "TERTUTUP SENDIRI"} | depan ${depan.join("")} | pid ${awal} -> ${pid() || "-"} | ${jatuh || "tanpa crash"}`);
  }
  tulis(`Kembali lalu dibuka lagi 6 kali: tertutup sendiri ${tutup} kali`);
});
