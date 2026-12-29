import AxeBuilder from "@axe-core/playwright";
import { DESKTOP, PHONE, dialog, expect, go, makeOrder, test, visible } from "./support.js";

const PAGES = {
  "admin.demo": [
    ...["resep", "kasir", "pasien", "obat", "pembelian", "pembelian/surat", "pembelian/surat/baru/digital", "pembelian/surat/baru/manual"],
    ...["histori", "ringkasan", "laporan", "pengaturan/pengguna", "pengaturan/akses", "pengaturan/backup", "pengaturan/audit"],
  ],
  "dokter.demo": ["resep", "pasien", "obat", "ringkasan", "laporan", "pengaturan/akun"],
};
const WIDTHS = [360, 390, 768, 1280, 1440];
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function audit(page) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return violations.map(({ id, nodes }) => `${id}: ${nodes.slice(0, 3).map((node) => node.target.join(" ")).join(" | ")}`);
}

/** Selesai memuat: tidak ada kerangka abu-abu dan semua animasi masuk sudah berhenti. */
async function settled(page) {
  await expect(page.getByRole("status", { name: /Memuat/ })).toHaveCount(0);
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running" || animation.effect?.getTiming().iterations === Infinity));
}

async function checkPage(page, path) {
  await go(page, path);
  await page.waitForURL(new RegExp(`#/${path}`));
  const wide = [];
  const problems = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width < 700 ? 740 : 900 });
    await settled(page);
    const actual = await page.evaluate(() => document.documentElement.scrollWidth);
    if (actual > width) wide.push(`${width}: ${actual}`);
    if (width === 360 || width === 1280) problems.push(...(await audit(page)).map((text) => `${width} ${text}`));
  }
  expect(wide).toEqual([]);
  expect(problems).toEqual([]);
}

for (const [username, paths] of Object.entries(PAGES)) {
  for (const path of paths) {
    test(`${username} ${path}: tidak melebar di layar mana pun dan memenuhi WCAG AA`, async ({ device }) => {
      await checkPage(await device(username, { ...DESKTOP, reducedMotion: "reduce" }), path);
    });
  }
}

test("detail surat pesanan dan faktur dari surat: tidak melebar di layar mana pun dan memenuhi WCAG AA", async ({ device, api }) => {
  const order = await makeOrder(await api("apoteker.demo"), "PRECURSOR", ["submit", "approve", "order"]);
  const page = await device("apoteker.demo", { ...DESKTOP, reducedMotion: "reduce" });
  await checkPage(page, `pembelian/surat/${order.id}`);
  await checkPage(page, `pembelian/baru/surat/${order.id}`);
});

test("layar masuk dan dialog utama memenuhi WCAG AA di ponsel", async ({ device, api }) => {
  const options = { ...PHONE, reducedMotion: "reduce" };
  const visitor = await device(null, options);
  await visitor.goto("/");
  await expect(visitor.getByLabel("Username")).toBeVisible();
  expect(await audit(visitor)).toEqual([]);

  const page = await device("apoteker.demo", options);
  const open = async (path, button) => {
    await go(page, path);
    if (button) await visible(page.getByRole("button", { name: button })).first().click();
    await expect(dialog(page)).toBeVisible();
    await settled(page);
    expect(await audit(page), path).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  await open("resep/baru");
  await open("pasien", "Pasien baru");
  await open("obat", /Ambroxol/);
  await open("histori", /^TRX-/);

  const pharmacist = await api("apoteker.demo");
  const order = await makeOrder(pharmacist, "PSYCHOTROPIC", ["submit", "approve", "order"]);
  const [item] = order.items;
  const invoice = await pharmacist.post("/purchase-invoices", {
    supplierId: order.supplier_id,
    purchaseDate: order.order_date,
    items: [{ medicineId: item.medicine_id, unitId: item.unit_id, quantity: 1, unitCost: 50000 }],
  });
  await open("pembelian/surat", "Format surat");
  await open(`pembelian/surat/${order.id}`, "Lihat surat");
  await open(`pembelian/surat/${order.id}`, "Unggah");
  await open(`pembelian/${invoice.id}`, "Tautkan surat pesanan");
});

test("navigasi bawah menyingkir selama keyboard layar ponsel terbuka, dan ketukan yang menutupnya tidak meleset", async ({ device }) => {
  const page = await device("kasir.demo", PHONE);
  const nav = visible(page.getByRole("navigation", { name: "Navigasi utama" }));
  await expect(nav).toHaveCount(1);
  await page.setViewportSize({ width: 360, height: 477 });
  const field = page.getByRole("combobox", { name: /obat/i }).first();
  await field.fill("8990000000007");
  await field.press("Enter");
  await expect(nav).toHaveCount(0);
  const pay = visible(page.getByRole("button", { name: /^Bayar/ })).last();
  await expect(pay).toBeEnabled();
  const { x, y, width, height } = await pay.boundingBox();
  await page.touchscreen.tap(x + width / 2, y + height / 2);
  await dialog(page).getByRole("button", { name: "Tutup" }).click();
  await page.evaluate(() => document.activeElement.blur());
  await expect(nav).toHaveCount(1);
});

test("seluruh alur kasir bisa dijalankan dengan papan ketik", async ({ device }) => {
  const page = await device("kasir.demo");
  const field = page.getByRole("combobox", { name: /obat/i }).first();
  await expect(field).toBeFocused();
  await page.keyboard.type("8990000000007");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("list", { name: "Isi keranjang" }).getByRole("listitem")).toHaveCount(1);
  const pay = visible(page.getByRole("button", { name: /^Bayar/ })).last();
  await expect(pay).toBeEnabled();
  for (let step = 0; step < 15 && !(await pay.evaluate((node) => node === document.activeElement)); step += 1) await page.keyboard.press("Tab");
  await expect(pay).toBeFocused();
  expect(await pay.evaluate((node) => getComputedStyle(node).outlineStyle)).toBe("solid");
  await page.keyboard.press("Enter");
  await expect(dialog(page).getByLabel("Uang diterima", { exact: true })).toBeFocused();
  await page.keyboard.type("5000");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("article", { name: "Struk pembelian" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(field).toBeFocused();
});
