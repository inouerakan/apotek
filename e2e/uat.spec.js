import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { createConnection, createServer } from "node:net";
import process from "node:process";
import { API_ORIGIN } from "./settings.js";
import { DESKTOP, adb, choose, dialog, expect, go, launchAndroid, logIn, stockOf, test, visible } from "./support.js";

/**
 * Menguji APK UAT (docs/UAT-ANDROID.md) seperti cara pemakainya: izin jaringan diberikan lewat dialog Android, dan
 * alamat laptop diisi di aplikasi. Isi UAT_APP dengan letak APK. Bawaannya untuk emulator, yang mengenal laptop sebagai
 * 10.0.2.2. Untuk ponsel yang tersambung lewat adb, isi UAT_HOST dengan alamat Wi-Fi laptop. UAT_ABI memilih pustaka
 * native di dalam APK, misalnya arm64-v8a.
 */
const APK = process.env.UAT_APP;
const HOST = process.env.UAT_HOST ?? "10.0.2.2";
const PACKAGE = "com.rakkun.apotek.uat";
const ABI = process.env.UAT_ABI;

/** Jalur ponsel ke server. Selama `cut`, POST tetap sampai ke server tetapi jawabannya tidak pernah kembali. */
async function openLink() {
  const link = { cut: false };
  const server = createServer((phone) => {
    const api = createConnection(new URL(API_ORIGIN).port, "127.0.0.1");
    let isLost = false;
    phone.on("data", (chunk) => {
      isLost ||= link.cut && chunk.toString("latin1").startsWith("POST ");
      api.write(chunk);
    });
    api.on("data", (chunk) => (isLost ? phone.destroy() : phone.write(chunk)));
    api.on("end", () => phone.end()).on("error", () => phone.destroy());
    phone.on("error", () => undefined).on("close", () => api.destroy());
  });
  server.listen(8080, process.env.UAT_HOST ?? "127.0.0.1");
  await once(server, "listening");
  link.close = () => server.close();
  return link;
}

/** Menekan tombol di dialog milik Android, yang berada di luar jangkauan WebView. */
async function tapInAndroid(id, name) {
  const pattern = new RegExp(`${id}"[^>]*enabled="true"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`);
  await expect(() => {
    adb("shell", "uiautomator", "dump", "/sdcard/layar.xml");
    const [left, top, right, bottom] = pattern.exec(adb("shell", "cat", "/sdcard/layar.xml")).slice(1).map(Number);
    screenshot(name);
    adb("shell", "input", "tap", String((left + right) >> 1), String((top + bottom) >> 1));
  }).toPass({ timeout: 60_000 });
}

const sdk = () => Number(adb("shell", "getprop", "ro.build.version.sdk"));

async function allowLocalNetwork() {
  if (sdk() < 37) return;
  await tapInAndroid("permission_allow_button", "izin");
  await expect.poll(() => adb("shell", "dumpsys", "package", PACKAGE)).toContain("ACCESS_LOCAL_NETWORK: granted=true");
}

function screenshot(name) {
  adb("shell", "screencap", "-p", "/sdcard/layar.png");
  adb("pull", "/sdcard/layar.png", test.info().outputPath(`${name}.png`));
}

const airplaneMode = (state) => adb("shell", "cmd", "connectivity", "airplane-mode", state);
const getSetting = (name, fallback) => adb("shell", "settings", "get", "system", name).replace("null", fallback);
const setSetting = (name, value) => adb("shell", "settings", "put", "system", name, value);

async function logOut(page) {
  await page.getByRole("button", { name: "Lainnya" }).click();
  await dialog(page).getByRole("button", { name: "Keluar" }).click();
}

test("APK UAT: dari izin jaringan sampai struk, dengan jawaban pembayaran yang hilang di jalan", async ({ device, api }) => {
  test.skip(!APK, "UAT_APP belum diisi.");
  test.setTimeout(300_000);
  const admin = await api("admin.demo");
  const stock = await stockOf(admin, "OBT-0015");
  const patient = `Uji Ponsel ${Date.now()}`;
  const desktop = await device("admin.demo", DESKTOP);
  const link = await openLink();
  adb("install", "-r", ...(ABI ? ["--abi", ABI] : []), APK);
  if (ABI) expect(adb("shell", "dumpsys", "package", PACKAGE)).toContain(`primaryCpuAbi=${ABI}`);
  adb("shell", "pm", "clear", PACKAGE);
  const fontScale = getSetting("font_scale", "1.0");
  const autoRotate = getSetting("accelerometer_rotation", "1");
  let { page, closed } = await launchAndroid(PACKAGE);
  try {
    await test.step("izin jaringan lokal dan alamat laptop", async () => {
      await allowLocalNetwork();
      const address = page.getByLabel("Alamat laptop");
      const connect = page.getByRole("button", { name: "Sambungkan" });
      await address.fill("localhost");
      await connect.click();
      await expect(dialog(page).getByRole("alert")).toContainText("Isi alamat Wi-Fi laptop");
      await address.fill(HOST);
      screenshot("alamat");
      await connect.click();
      await expect(page.getByText(`Server: ${HOST}`)).toBeVisible();
      screenshot("masuk");
      for (const username of ["admin.demo", "apoteker.demo"]) {
        await logIn(page, username);
        await expect(page.getByRole("heading", { level: 1, name: "Resep" })).toBeVisible();
        await logOut(page);
      }
    });

    await test.step("pasien yang ditambahkan di desktop terlihat oleh dokter di ponsel, yang lalu menulis resepnya", async () => {
      await go(desktop, "pasien");
      await desktop.getByRole("button", { name: "Pasien baru" }).click();
      await dialog(desktop).getByLabel("Nama lengkap").fill(patient);
      await dialog(desktop).getByRole("button", { name: "Simpan" }).click();
      await expect(visible(desktop.getByText(patient)).first()).toBeVisible();

      await logIn(page, "dokter.demo");
      await expect(page.getByRole("heading", { level: 1, name: "Resep" })).toBeVisible();
      await go(page, "resep/baru");
      await choose(dialog(page).getByLabel("Pasien"), patient);
      await choose(dialog(page).getByLabel("Nama obat"), "Cetirizine");
      await dialog(page).getByLabel("Jumlah", { exact: true }).fill("10");
      await dialog(page).getByLabel("Aturan pakai").fill("1 x 1 malam hari");
      await dialog(page).getByRole("button", { name: "Simpan resep" }).click();
      await expect(page.getByRole("region", { name: "Detail resep" })).toContainText("Cetirizine 10 mg");
      screenshot("resep");
    });

    await test.step("dokter tidak menemukan harga beli, markup, atau laba di halaman mana pun", async () => {
      for (const title of ["Pasien", "Obat", "Ringkasan", "Laporan", "Resep"]) {
        await go(page, title.toLowerCase());
        await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
        await expect(page.getByRole("status", { name: /Memuat/ })).toHaveCount(0);
        expect(await page.locator("body").innerText()).not.toMatch(/laba|margin|markup|harga beli|harga pokok/i);
      }
      await go(page, "kasir");
      await expect(page.getByRole("heading", { level: 1, name: "Resep" })).toBeVisible();
      await logOut(page);
    });

    const pay = page.getByRole("button", { name: "Bayar dan serahkan Rp 32.000" });
    await test.step("ukuran huruf dan arah layar diubah di tengah pengisian: isian tidak hilang", async () => {
      await logIn(page, "kasir.demo");
      await go(page, "resep");
      await page.getByLabel("Cari resep").fill(patient);
      await visible(page.getByRole("button", { name: new RegExp(patient) })).first().click();
      // Cetirizine 10 x 700, ditambah biaya konsultasi 25.000.
      await page.getByRole("button", { name: "Isi semua sisa" }).click();
      const textArea = () => pay.evaluate((button) => {
        const range = document.createRange();
        range.selectNodeContents(button);
        const { width, height } = range.getBoundingClientRect();
        return width * height;
      });
      const usual = await textArea();
      setSetting("font_scale", "1.3");
      await expect.poll(textArea).toBeGreaterThan(usual * 1.2);
      setSetting("font_scale", fontScale);
      await expect.poll(textArea).toBeLessThan(usual * 1.1);

      const isLandscape = () => page.evaluate(() => window.innerWidth > window.innerHeight);
      // Diulang, karena Android mengabaikan permintaan putar yang datang selagi ukuran hurufnya masih berganti.
      const rotate = (rotation) => expect(async () => {
        setSetting("accelerometer_rotation", "1");
        setSetting("user_rotation", rotation);
        setSetting("accelerometer_rotation", "0");
        await expect.poll(isLandscape, { timeout: 5_000 }).toBe(rotation === "1");
      }).toPass({ timeout: 30_000 });
      await rotate("1");
      await pay.scrollIntoViewIfNeeded();
      screenshot("miring");
      await rotate("0");
      await expect(pay).toBeEnabled();
    });

    await test.step("Wi-Fi ponsel mati: tidak bisa membayar, lalu pulih sendiri", async () => {
      const banner = page.getByText("Server tidak terjangkau, mode baca saja");
      airplaneMode("enable");
      await expect(banner).toBeVisible({ timeout: 30_000 });
      await expect(pay).toBeDisabled();
      screenshot("luring");
      airplaneMode("disable");
      await expect(banner).toHaveCount(0, { timeout: 60_000 });
      await pay.click();
    });

    let receiptNo;
    const [{ id: patientId }] = await admin.get(`/patients?search=${encodeURIComponent(patient)}`);
    const sales = () => admin.get(`/sales?patientId=${patientId}`);
    await test.step("jawaban pembayaran hilang di jalan: Coba lagi menampilkan struk tanpa mencatat dua kali", async () => {
      await dialog(page).getByRole("button", { name: "Uang pas" }).click();
      link.cut = true;
      await dialog(page).getByRole("button", { name: "Selesaikan" }).click();
      await expect(dialog(page).getByRole("alert")).toContainText("tidak akan tercatat dua kali", { timeout: 30_000 });
      screenshot("jawaban-hilang");
      expect(await sales()).toHaveLength(1);
      link.cut = false;
      const retry = visible(dialog(page).getByRole("button", { name: "Coba lagi" })).first();
      await expect(retry).toBeEnabled({ timeout: 30_000 });
      await retry.click();
      const receipt = page.getByRole("article", { name: "Struk pembelian" });
      await expect(receipt).toContainText("Rp 32.000");
      screenshot("struk");
      [receiptNo] = /TRX-\d+-\d+/.exec(await receipt.innerText());
      expect(await sales()).toHaveLength(1);
      expect(await stockOf(admin, "OBT-0015")).toBe(stock - 10);
    });

    await test.step("struk disimpan sebagai PDF lewat dialog simpan Android", async () => {
      const find = () => adb("shell", `find /sdcard/ -name 'struk-${receiptNo}*' 2>/dev/null || true`);
      await dialog(page).getByRole("button", { name: "PDF", exact: true }).click();
      await tapInAndroid("android:id/button1", "simpan-pdf");
      await expect.poll(find, { timeout: 30_000 }).toMatch(new RegExp(`/struk-${receiptNo}\\.pdf$`));
      await expect.poll(() => adb("shell", "cat", find()), { timeout: 30_000 }).toMatch(/^%PDF-[^]*%%EOF$/);
      adb("pull", find(), test.info().outputPath("struk.pdf"));
      adb("shell", "rm", find());
    });

    await test.step("desktop melihat transaksi yang sama", async () => {
      await go(desktop, "histori");
      await desktop.locator("[data-page-search]").fill(receiptNo);
      await expect(visible(desktop.getByRole("button", { name: new RegExp(receiptNo) }))).toHaveCount(1);
    });

    await test.step("Kembali sampai keluar, lalu langsung dibuka lagi: aplikasinya tetap hidup", async () => {
      const isInFront = () => /ResumedActivity.*/.exec(adb("shell", "dumpsys", "activity", "activities"))?.[0].includes(PACKAGE) ?? false;
      const running = adb("shell", "pidof", PACKAGE);
      await expect(() => {
        adb("shell", "input", "keyevent", "KEYCODE_BACK");
        expect(isInFront()).toBe(false);
      }).toPass({ timeout: 30_000 });
      adb("shell", "monkey", "-p", PACKAGE, "-c", "android.intent.category.LAUNCHER", "1");
      // Proses yang sedang berakhir masih bisa menampilkan aplikasi beberapa detik.
      await page.waitForTimeout(6_000);
      expect(isInFront()).toBe(true);
      expect(adb("shell", "pidof", PACKAGE)).toBe(running);
    });

    await test.step("jendela dibuat ulang oleh Android: sesi berlanjut dan halaman lama berakhir", async () => {
      if (sdk() < 33) return;
      // Arah tulisan tidak ada di configChanges, jadi bahasa Arab lalu kembali ke bahasa ponsel memaksanya dua kali.
      for (const locales of [["--locales", "ar"], []]) {
        const old = page;
        const recreated = page.context().waitForEvent("page");
        adb("shell", "cmd", "locale", "set-app-locales", PACKAGE, ...locales);
        page = await recreated;
        await expect(page.getByRole("heading", { level: 1, name: "Kasir" })).toBeVisible();
        await expect.poll(() => old.isClosed()).toBe(true);
      }
    });

    await test.step("ditutup dari daftar aplikasi, lalu langsung dibuka lagi: alamat dan sesi masih tersimpan", async () => {
      const [, task] = new RegExp(`taskId=(\\d+): ${PACKAGE}/`).exec(adb("shell", "am", "stack", "list"));
      ({ page, closed } = await launchAndroid(PACKAGE, ["am", "stack", "remove", task]));
      await expect(page.getByRole("heading", { level: 1, name: "Kasir" })).toBeVisible();
      await logOut(page);
      await expect(page.getByText(`Server: ${HOST}`)).toBeVisible();
    });
  } finally {
    screenshot("akhir");
    // Bila aplikasi tertutup sendiri, alasannya ada di sini.
    writeFileSync(test.info().outputPath("android.log"), `${adb("shell", "dumpsys", "activity", "exit-info", PACKAGE)}\n${adb("logcat", "-d", "-b", "all")}`);
    airplaneMode("disable");
    setSetting("font_scale", fontScale);
    setSetting("accelerometer_rotation", autoRotate);
    adb("shell", "am", "force-stop", PACKAGE);
    await closed;
    link.close();
  }
});
