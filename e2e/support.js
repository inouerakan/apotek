import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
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
  await page.getByLabel("Kata sandi", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Masuk" }).click();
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
