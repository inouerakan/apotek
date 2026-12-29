// Sekali pakai: aplikasi dibuang dari daftar aplikasi terbaru berulang kali. Apakah prosesnya jatuh, dan apakah bisa dibuka lagi?
import { mkdirSync, writeFileSync } from "node:fs";
import { createConnection, createServer } from "node:net";
import process from "node:process";
import { setTimeout as sleep } from "node:timers/promises";
import { API_ORIGIN } from "./settings.js";
import { adb, expect, launchAndroid, logIn, test } from "./support.js";

const PACKAGE = "com.rakkun.apotek.uat";
const HASIL = "e2e/.artifacts/results/geser";
mkdirSync(HASIL, { recursive: true });
const coba = (f) => { try { return f(); } catch (error) { return `(${String(error.message).split("\n")[0].slice(0, 160)})`; } };
const sh = (perintah) => coba(() => adb("shell", perintah));
const tulis = (baris) => console.log(`>> ${baris}`);
const pid = () => sh(`pidof ${PACKAGE} || true`);
const diDepan = () => sh("dumpsys activity activities 2>/dev/null | grep -E 'ResumedActivity' | head -1 || true").includes(`${PACKAGE}/`);
const tugas = () => /taskId=(\d+)/.exec(sh(`am stack list | grep -F '${PACKAGE}/' | head -1`))?.[1];

test("dibuang dari daftar", async () => {
  test.setTimeout(1_700_000);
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
  const jumlah = {};
  for (const cara of ["dari layar aplikasi", "sesudah tombol Beranda"]) {
    const n = (jumlah[cara] = { kali: 0, crash: 0, tertutup: 0 });
    for (let i = 0; i < (cara === "dari layar aplikasi" ? 16 : 6); i++) {
      adb("shell", "am", "force-stop", PACKAGE); await sleep(700);
      adb("shell", "am", "start", "-W", "-n", `${PACKAGE}/com.rakkun.apotek.MainActivity`); await sleep(5_000);
      adb("logcat", "-c", "-b", "all"); sh("rm -f /data/tombstones/*");
      const awal = pid();
      if (cara !== "dari layar aplikasi") { sh("input keyevent KEYCODE_HOME"); await sleep(2_500); }
      const id = tugas();
      const jawab = sh(`am stack remove ${id}`);
      const jeda = [300, 800, 1_500, 3_000][i % 4];
      await sleep(jeda);
      const sisa = pid();
      sh(`monkey -p ${PACKAGE} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1`);
      const depan = [];
      for (let k = 0; k < 6; k++) { await sleep(1_000); depan.push(diDepan() ? 1 : 0); }
      const crash = sh("logcat -d -b crash | grep -aE 'signal [0-9]+ |Abort message|FATAL|FORTIFY|panicked' | head -3 || true").replace(/\s+/g, " ").slice(0, 420);
      const alasan = sh(`dumpsys activity exit-info ${PACKAGE} | grep -m1 -oE 'reason=.*' || true`).slice(0, 150);
      n.kali += 1;
      if (/signal|FATAL/.test(crash)) {
        n.crash += 1;
        const nama = `${cara.split(" ")[0]}-${i}`;
        writeFileSync(`${HASIL}/${nama}-crash.log`, sh("logcat -d -b crash"));
        writeFileSync(`${HASIL}/${nama}-tombstone.txt`, sh("for f in /data/tombstones/tombstone_??; do echo \"== $f\"; head -c 60000 $f; done"));
        writeFileSync(`${HASIL}/${nama}.log`, coba(() => adb("logcat", "-d", "-b", "all")));
      }
      if (!depan.at(-1)) n.tertutup += 1;
      tulis(`${cara} #${i}: tugas ${id} ${jawab ? `| ${jawab.slice(0, 80)} ` : ""}| pid ${awal} -> ${sisa || "mati"} (sesudah ${jeda} ms) -> ${pid() || "mati"} | dibuka lagi: ${depan.at(-1) ? "tampil" : "TERTUTUP"} ${depan.join("")} | ${crash || "tanpa crash"} | ${alasan}`);
    }
  }
  tulis(`SELESAI: ${JSON.stringify(jumlah)}`);
  adb("shell", "am", "force-stop", PACKAGE);
});
