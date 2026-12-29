// Sekali pakai: mencari sebab aplikasi tertutup sendiri setelah dibuka ulang.
import { writeFileSync } from "node:fs";
import { createConnection, createServer } from "node:net";
import process from "node:process";
import { setTimeout as sleep } from "node:timers/promises";
import { API_ORIGIN } from "./settings.js";
import { adb, expect, launchAndroid, logIn, test } from "./support.js";

const PACKAGE = "com.rakkun.apotek.uat";
const coba = (f) => { try { return f(); } catch (error) { return `(${error.message.split("\n")[0]})`; } };
const pid = () => coba(() => adb("shell", "pidof", PACKAGE));
const atas = () => coba(() => adb("shell", "dumpsys activity activities | grep -m1 -E 'ResumedActivity'"));

test("buka ulang berkali-kali", async () => {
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
  if (Number(adb("shell", "getprop", "ro.build.version.sdk")) >= 37) adb("shell", "pm", "grant", PACKAGE, "android.permission.ACCESS_LOCAL_NETWORK");
  let { page } = await launchAndroid(PACKAGE);
  await page.getByLabel("Alamat laptop").fill("10.0.2.2");
  await page.getByRole("button", { name: "Sambungkan" }).click();
  await expect(page.getByText("Server: 10.0.2.2")).toBeVisible();
  await logIn(page, "kasir.demo");
  await expect(page.getByRole("heading", { level: 1, name: "Kasir" })).toBeVisible();

  const mati = [];
  const catat = (mode, i, awal, sebab) => {
    const nama = `mati-${mode}-${i}`;
    const baris = `${nama}: pid ${awal} -> ${pid()} | ${sebab} | ${atas()}`;
    mati.push(baris);
    console.log(baris);
    const info = coba(() => adb("shell", `dumpsys activity exit-info ${PACKAGE}`));
    console.log(info.split("\n").slice(0, 14).join("\n"));
    writeFileSync(test.info().outputPath(`${nama}.txt`), `${baris}\n${info}\n${coba(() => adb("logcat", "-d", "-b", "all", "-v", "time"))}`);
    coba(() => { adb("shell", "screencap", "-p", "/sdcard/l.png"); adb("pull", "/sdcard/l.png", test.info().outputPath(`${nama}.png`)); });
  };
  const N = Number(process.env.ULANG ?? 25);
  for (let i = 1; i <= N; i++) {
    adb("logcat", "-c");
    let awal = "";
    try {
      ({ page } = await launchAndroid(PACKAGE));
      awal = pid();
      await expect(page.getByRole("heading", { level: 1, name: "Kasir" })).toBeVisible({ timeout: 15_000 });
      await sleep(3_000);
      if (pid() !== awal) throw new Error("proses berganti");
    } catch (error) {
      catat("debug", i, awal, error.message.split("\n")[0]);
    }
  }
  console.log(`dengan alat debug: ${N} kali, mati ${mati.length}`);
  const sebelum = mati.length;
  for (let i = 1; i <= N; i++) {
    adb("logcat", "-c");
    adb("shell", "am", "force-stop", PACKAGE);
    adb("shell", "am", "start", "-W", "-n", `${PACKAGE}/com.rakkun.apotek.MainActivity`);
    const awal = pid();
    await sleep(7_000);
    if (pid() !== awal || !atas().includes(PACKAGE)) catat("polos", i, awal, "proses berganti atau tidak di depan");
  }
  console.log(`tanpa alat debug: ${N} kali, mati ${mati.length - sebelum}`);
  expect(mati).toEqual([]);
});
