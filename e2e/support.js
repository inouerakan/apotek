import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import process from "node:process";
import { chromium, expect, test as base } from "@playwright/test";
import { getWibTodayISO } from "../src/utils/dates.js";
import { API_URL, PASSWORD } from "./settings.js";

export { expect };
export const PHONE = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true };
export const DESKTOP = { viewport: { width: 1280, height: 800 } };

/** Kunjungan pertama selalu mencoba menyambung sesi lama; tanpa cookie jawabannya 401 dan browser mencatatnya. */
const isExpected = (text) => text.includes("status of 401");

/** Mengisi halaman Masuk yang sedang tampil. */
export async function logIn(page, username, password = PASSWORD) {
  await page.getByLabel("Username").fill(username);
  const field = page.getByLabel("Kata sandi", { exact: true });
  await field.fill(password);
  // Bukan klik: di Android, papan ketik bisa menutup di antara tekan dan lepas tetikus tiruan. Tombolnya bergeser dan
  // kliknya hilang. Sentuhan jari tidak punya jeda itu.
  await field.press("Enter");
}

export async function signIn(page, username, password) {
  await page.goto("/");
  await logIn(page, username, password);
}

/** Pindah halaman lewat alamat, seperti tombol menu. */
export async function go(page, path) {
  // Dialog yang baru ditutup masih menarik entri riwayatnya, dan itu membatalkan perpindahan halaman. Dialog yang
  // sengaja dibiarkan terbuka tidak ditunggu lebih lama.
  await page.waitForFunction(() => !window.history.state?.layer, null, { timeout: 1_000 }).catch(() => undefined);
  await page.evaluate((to) => { window.location.hash = `#/${to}`; }, path);
}

export const visible = (locator) => locator.locator("visible=true");
export const dialog = (page) => page.getByRole("dialog").last();

/** Memilih saran pertama yang memuat `text` dari isian dengan daftar saran. */
export async function choose(field, text) {
  await field.fill(text);
  await field.page().getByRole("option", { name: new RegExp(text) }).first().click();
}

/**
 * Menyambung ke WebView aplikasi Windows atau Android lewat protokol debug. Setelah aplikasinya dimatikan, tunggu
 * `closed`: WebView menutup diri belakangan, dan Playwright gagal bila tes berakhir di tengahnya.
 */
export async function connectWebView(port, prepare = () => undefined) {
  let page;
  await expect(async () => {
    prepare();
    // Tanpa noDefaults, Playwright mengirim perintah yang belum dikenal WebView lama, misalnya versi 113 di Android 14.
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { noDefaults: true });
    page = browser.contexts()[0].pages()[0];
    if (!page) await browser.close();
    expect(page).toBeTruthy();
  }).toPass({ timeout: 30_000 });
  return { page, closed: page.context().waitForEvent("close", { timeout: 0 }) };
}

/** Emulator atau ponsel Android yang tersambung. Isi ADB dengan letak adb bila tidak ada di PATH. */
export const adb = (...args) => execFileSync(process.env.ADB ?? "adb", args, { encoding: "utf8", maxBuffer: 2 ** 26 }).trim();

/** Membuka ulang aplikasi Android dari keadaan mati. */
export function launchAndroid(packageName, close = ["am", "force-stop", packageName]) {
  const port = 9444;
  adb("shell", ...close);
  adb("shell", "am", "start", "-W", "-n", `${packageName}/com.rakkun.apotek.MainActivity`);
  return connectWebView(port, () =>
    adb("forward", `tcp:${port}`, `localabstract:webview_devtools_remote_${adb("shell", "pidof", packageName)}`)
  );
}

export function screenshot(name) {
  adb("shell", "screencap", "-p", "/sdcard/layar.png");
  adb("pull", "/sdcard/layar.png", test.info().outputPath(`${name}.png`));
}

/** Menekan tombol atau tulisan di layar milik Android, yang berada di luar jangkauan WebView. */
export async function tapInAndroid(id, name) {
  const pattern = new RegExp(`${id}"[^>]*enabled="true"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`);
  await expect(() => {
    adb("shell", "uiautomator", "dump", "/sdcard/layar.xml");
    screenshot(name);
    const [left, top, right, bottom] = pattern.exec(adb("shell", "cat", "/sdcard/layar.xml")).slice(1).map(Number);
    adb("shell", "input", "tap", String((left + right) >> 1), String((top + bottom) >> 1));
  }).toPass({ timeout: 60_000 });
}

/** Dialog berkas milik Android. `open` menekan tombol di aplikasi yang membukanya. */
export const androidFiles = {
  async pick(name, content, open) {
    const local = test.info().outputPath(name);
    const target = `/sdcard/Download/${name}`;
    writeFileSync(local, content);
    adb("push", local, target);
    adb("shell", "content", "call", "--uri", "content://media", "--method", "scan_file", "--arg", target);
    await open();
    // Namanya juga ada di keterangan ikon pratinjau, yang membuka berkas dan bukan memilihnya.
    await tapInAndroid(`text="${name}`, `pilih-${name}`);
  },
  async save(name, open) {
    const find = () => adb("shell", `find /sdcard/ -name '${name.replace(/\.\w+$/, "")}*' 2>/dev/null || true`);
    await open();
    await tapInAndroid("android:id/button1", `simpan-${name}`);
    await expect.poll(find, { timeout: 30_000 }).toMatch(new RegExp(`/${name}$`));
    await expect.poll(() => adb("shell", "cat", find()), { timeout: 30_000 }).toMatch(/%%EOF$/);
    const local = test.info().outputPath(name);
    adb("pull", find(), local);
    adb("shell", "rm", find());
    return readFileSync(local);
  },
};

/** Bagian yang sama untuk aplikasi Windows dan Android: masuk sebagai kasir, lalu menjual satu obat secara tunai. */
export async function sellInApp(page) {
  await logIn(page, "kasir.demo");
  const field = page.getByRole("combobox", { name: /obat/i }).first();
  await field.fill("8990000000007");
  await field.press("Enter");
  await visible(page.getByRole("button", { name: /^Bayar/ })).last().click();
  await dialog(page).getByRole("button", { name: "Uang pas" }).click();
  await dialog(page).getByRole("button", { name: "Selesaikan" }).click();
  await expect(page.getByRole("article", { name: "Struk pembelian" })).toBeVisible();
  // Token hanya boleh ada di brankas perangkat.
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }) + document.cookie)).not.toMatch(/token|eyJ/i);
}

/** Satu piksel PNG utuh, sebagai pengganti foto surat. */
export const PHOTO = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

export const confirm = (page, name) => dialog(page).getByRole("button", { name, exact: true }).click();
export const closed = (page) => expect(page.getByRole("dialog")).toHaveCount(0);
/** Menekan tombol di halaman surat pesanan, lalu menjawab dialog konfirmasinya. */
export async function step(page, button, answer, reason) {
  await page.getByRole("button", { name: button, exact: true }).click();
  if (reason) await dialog(page).getByLabel(/Alasan|Yang perlu/).fill(reason);
  await confirm(page, answer);
  await closed(page);
}
export const status = (page, text) => expect(page.getByText(text, { exact: true }).first()).toBeVisible();
export async function fillOrder(page, medicine, quantity) {
  await choose(page.getByLabel("PBF tujuan"), "PT Contoh Farma Utama");
  await choose(page.getByLabel("Obat 1", { exact: true }), medicine);
  await page.getByLabel("Jumlah", { exact: true }).fill(quantity);
  await page.getByLabel("Satuan", { exact: true }).selectOption("Box");
}

/**
 * Surat pesanan di aplikasi Windows dan Android, dengan bagian yang tidak ada di browser: `files` menyimpan PDF dan
 * memilih lampiran lewat dialog perangkat. PDF surat yang tersimpan dipakai lagi sebagai lampiran surat manual.
 */
export async function orderInApp(page, api, files) {
  const pharmacist = await api("apoteker.demo");
  const digital = await makeOrder(pharmacist, "PSYCHOTROPIC", ["submit"]);
  await logIn(page, "apoteker.demo");
  await expect(visible(page.getByRole("navigation"))).toBeVisible();

  await go(page, `pembelian/surat/${digital.id}`);
  await step(page, "Sahkan", "Sahkan");
  await page.getByRole("button", { name: "Lihat surat" }).click();
  await expect(dialog(page).getByRole("article", { name: "Surat Pesanan Psikotropika" })).toContainText("5 (lima)");
  const letter = await files.save(`surat-pesanan-psychotropic-${digital.order_no}.pdf`, () => confirm(page, "PDF"));
  expect(letter.subarray(0, 5).toString()).toBe("%PDF-");
  await dialog(page).getByRole("button", { name: "Tutup" }).last().click();
  await closed(page);

  await go(page, "pembelian/surat/baru/manual");
  await page.getByLabel("Nomor surat").fill(`${Date.now()}/SP/APP`);
  await fillOrder(page, "Obat Contoh Reguler", "2");
  await page.getByRole("button", { name: "Simpan catatan" }).click();
  await status(page, "Dicatat");
  // Namanya unik: bila berkas senama dari tes sebelumnya masih ada, daftar di pemilih berkas Android diurutkan ulang saat disentuh.
  const photo = `foto-${Date.now()}.png`;
  const attachments = { [photo]: PHOTO, [`surat-${Date.now()}.pdf`]: letter };
  for (const [name, content] of Object.entries(attachments)) {
    await page.getByRole("button", { name: "Unggah", exact: true }).click();
    const input = dialog(page).getByLabel("Foto atau PDF");
    await files.pick(name, content, () => input.click());
    await expect.poll(() => input.evaluate((element) => element.files[0]?.name)).toBe(name);
    await confirm(page, "Unggah");
    await closed(page);
  }
  await page.getByRole("button", { name: `Lihat ${photo}` }).click();
  await expect(dialog(page).getByRole("img", { name: `Lampiran ${photo}` })).toHaveJSProperty("naturalWidth", 1);
  await dialog(page).getByRole("button", { name: "Tutup" }).last().click();
  await closed(page);
  await step(page, "Verifikasi", "Sudah cocok, verifikasi");
  await status(page, "Terverifikasi");

  // Yang sampai di server sama persis dengan berkas di perangkat.
  const saved = await pharmacist.get(`/purchase-orders/${new URL(page.url()).hash.split("/").pop()}`);
  const sha256 = (content) => createHash("sha256").update(content).digest("hex");
  expect(saved.attachments.map(({ file_name: name, sha256: hash }) => [name, hash]).sort()).toEqual(
    Object.entries(attachments).map(([name, content]) => [name, sha256(content)]).sort()
  );
}

export const test = base.extend({
  /**
   * device("kasir.demo", PHONE) membuka perangkat tersendiri yang sudah masuk. Galat JavaScript atau console di
   * perangkat mana pun menggagalkan tes, kecuali skenarionya memang memutus jaringan (`breaksNetwork`).
   */
  device: async ({ browser }, use) => {
    const opened = [];
    await use(async (username, options = DESKTOP, { breaksNetwork = false } = {}) => {
      const context = await browser.newContext(options);
      const page = await context.newPage();
      const problems = [];
      page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
      page.on("console", (message) => {
        const isNetwork = /Failed to (load resource|fetch dynamically imported module)/.test(message.text());
        if (message.type() === "error" && !isExpected(message.text()) && !(breaksNetwork && isNetwork)) problems.push(message.text());
      });
      opened.push({ context, problems });
      if (username) {
        await signIn(page, username);
        await expect(visible(page.getByRole("navigation"))).toBeVisible();
      }
      return page;
    });
    for (const { context, problems } of opened) {
      await context.close();
      expect(problems).toEqual([]);
    }
  },

  /** api("admin.demo") berbicara langsung dengan server, untuk menyiapkan data dan memeriksa isi sebenarnya. */
  api: async ({ request }, use) => {
    await use(async (username) => {
      const login = await request.post(`${API_URL}/auth/login`, {
        headers: { "X-Client-Type": "native" },
        data: { username, password: PASSWORD },
      });
      const { access_token: token } = (await login.json()).data;
      const call = async (method, path, data) => {
        const response = await request.fetch(`${API_URL}${path}`, {
          method,
          data,
          headers: { Authorization: `Bearer ${token}`, "Idempotency-Key": randomUUID() },
        });
        const body = await response.json();
        expect(body, `${method} ${path}`).toMatchObject({ ok: true });
        return body.data;
      };
      return { get: (path) => call("GET", path), post: (path, data = {}) => call("POST", path, data) };
    });
  },
});

/**
 * Surat pesanan digital berisi kedua obat fiktif segolongan (5 Box dan 10 Tab). `steps` dijalankan berurutan,
 * misalnya ["submit", "approve", "order"].
 */
export async function makeOrder(api, orderType, steps = [], input = {}) {
  const [supplier] = await api.get("/suppliers");
  const box = (await api.get("/units")).find((unit) => unit.code === "Box");
  const [first, second] = await api.get(`/medicines?orderType=${orderType}`);
  let order = await api.post("/purchase-orders", {
    source: "DIGITAL",
    orderType,
    supplierId: supplier.id,
    orderDate: getWibTodayISO(),
    items: [
      { medicineId: first.id, unitId: box.id, quantity: 5 },
      { medicineId: second.id, unitId: null, quantity: 10 },
    ],
    ...input,
  });
  for (const step of steps) order = await api.post(`/purchase-orders/${order.id}/${step}`, { expectedVersion: order.version });
  return order;
}

export async function stockOf(api, sku) {
  const [medicine] = await api.get(`/medicines?search=${sku}`);
  return medicine.stock_qty;
}
