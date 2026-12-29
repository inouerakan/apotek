import { readFile } from "node:fs/promises";
import { DESKTOP, PHONE, choose, dialog, expect, go, makeOrder, test, visible } from "./support.js";

/** Satu piksel PNG utuh, sebagai pengganti foto surat. */
const PHOTO = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const SUPPLIER = "PT Contoh Farma Utama";

const confirm = (page, name) => dialog(page).getByRole("button", { name, exact: true }).click();
const closed = (page) => expect(page.getByRole("dialog")).toHaveCount(0);
const step = async (page, button, answer, reason) => {
  await page.getByRole("button", { name: button, exact: true }).click();
  if (reason) await dialog(page).getByLabel(/Alasan|Yang perlu/).fill(reason);
  await confirm(page, answer);
  await closed(page);
};
const status = (page, text) => expect(page.getByText(text, { exact: true }).first()).toBeVisible();
const fillOrder = async (page, medicine, quantity) => {
  await choose(page.getByLabel("PBF tujuan"), SUPPLIER);
  await choose(page.getByLabel("Obat 1", { exact: true }), medicine);
  await page.getByLabel("Jumlah", { exact: true }).fill(quantity);
  await page.getByLabel("Satuan", { exact: true }).selectOption("Box");
};
/** Obat fiktif dari seed; setiap golongan punya kekuatan 10 mg dan 25 mg. */
const sample = async (api, name, strength = "10 mg") =>
  (await api.get(`/medicines?search=${encodeURIComponent(`Obat Contoh ${name}`)}`)).find((medicine) => medicine.strength === strength);

test("surat digital: disusun, disahkan, dikirim, lalu diterima bertahap lewat dua faktur", async ({ device, api }) => {
  const pharmacist = await api("apoteker.demo");
  const medicine = await sample(pharmacist, "Psikotropika");
  const page = await device("apoteker.demo");
  await go(page, "pembelian/surat");
  await page.getByRole("button", { name: "Buat surat" }).click();
  // Saringan di halaman daftar juga bernama "Jenis surat".
  await expect(page.getByRole("heading", { level: 1, name: "Surat pesanan baru" })).toBeVisible();
  await page.getByLabel("Jenis surat").selectOption("Psikotropika");
  await fillOrder(page, "Obat Contoh Psikotropika", "5");
  await expect(page.getByText("Sama dengan 500 Tab")).toBeVisible();
  await page.getByRole("button", { name: "Simpan draf" }).click();
  await status(page, "Draf");
  const id = page.url().split("/").pop();

  await step(page, "Ajukan", "Ajukan");
  await status(page, "Perlu disahkan");
  await step(page, "Sahkan", "Sahkan");
  await status(page, "Disahkan");
  await page.getByRole("button", { name: "Lihat surat" }).click();
  const letter = dialog(page).getByRole("article", { name: "Surat Pesanan Psikotropika" });
  await expect(letter).toContainText("5 (lima)");
  await expect(letter).toContainText("Zat Contoh Psikotropika");
  const [download] = await Promise.all([page.waitForEvent("download"), dialog(page).getByRole("button", { name: "PDF", exact: true }).click()]);
  expect(download.suggestedFilename()).toMatch(/^surat-pesanan-psychotropic-SP-PSI-\d{6}-\d{5}\.pdf$/);
  expect((await readFile(await download.path())).subarray(0, 5).toString()).toBe("%PDF-");
  await dialog(page).getByRole("button", { name: "Tutup" }).last().click();
  await step(page, "Tandai sudah dipesan", "Sudah dikirim ke PBF");
  await status(page, "Sudah dipesan");
  expect((await sample(pharmacist, "Psikotropika")).stock_qty).toBe(medicine.stock_qty);

  const receive = async (quantity, batchNo) => {
    await go(page, `pembelian/surat/${id}`);
    await page.getByRole("button", { name: "Catat barang datang" }).click();
    await expect(page.getByText(/^Dari surat pesanan SP-PSI-/)).toBeVisible();
    await page.getByLabel("Jumlah", { exact: true }).fill(quantity);
    await page.getByLabel(/^Harga/).fill("50000");
    await page.getByLabel("No. batch").fill(batchNo);
    await page.getByRole("button", { name: "Simpan draf" }).click();
    await page.getByRole("button", { name: "Posting ke stok" }).click();
    await expect(page.getByText("Terposting", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /^Surat pesanan SP-PSI-/ }).click();
  };
  await receive("2", "E2E-P1");
  await status(page, "Diterima sebagian");
  await expect(visible(page.getByText("3 Box", { exact: true }))).toHaveCount(1);
  await receive("3", "E2E-P2");
  await status(page, "Diterima lengkap");
  await expect(page.getByRole("button", { name: "Catat barang datang" })).toHaveCount(0);
  expect((await sample(pharmacist, "Psikotropika")).stock_qty).toBe(medicine.stock_qty + 500);
});

test("surat manual: dicatat, dicocokkan dengan fotonya, lalu faktur yang sudah ada ditautkan tanpa mengubah stok", async ({ device, api }) => {
  const pharmacist = await api("apoteker.demo");
  // Berkas yang ditolak server (422) ikut dicatat browser sebagai galat jaringan.
  const page = await device("apoteker.demo", DESKTOP, { breaksNetwork: true });
  const orderNo = `${Date.now()}/SP/E2E`;
  await go(page, "pembelian/surat");
  await page.getByRole("button", { name: "Catat surat manual" }).click();
  await page.getByLabel("Nomor surat").fill(orderNo);
  await fillOrder(page, "Obat Contoh Reguler", "2");
  await page.getByRole("button", { name: "Simpan catatan" }).click();
  await status(page, "Dicatat");
  await expect(page.getByRole("button", { name: "Verifikasi", exact: true })).toBeDisabled();
  const id = page.url().split("/").pop();

  await page.getByRole("button", { name: "Unggah", exact: true }).click();
  const file = dialog(page).getByLabel("Foto atau PDF");
  await file.setInputFiles({ name: "surat.png", mimeType: "image/png", buffer: Buffer.from("<script>alert(1)</script>") });
  await confirm(page, "Unggah");
  await expect(dialog(page).getByRole("alert")).toContainText("harus berupa foto JPEG atau PNG, atau berkas PDF");
  await file.setInputFiles({ name: "surat asli.png", mimeType: "image/png", buffer: PHOTO });
  await confirm(page, "Unggah");
  await closed(page);
  await status(page, "Mengunggah lampiran");
  await page.getByRole("button", { name: "Lihat surat asli.png" }).click();
  await expect(dialog(page).getByRole("img", { name: "Lampiran surat asli.png" })).toHaveJSProperty("naturalWidth", 1);
  await page.keyboard.press("Escape");
  await closed(page);
  await step(page, "Verifikasi", "Sudah cocok, verifikasi");
  await status(page, "Terverifikasi");
  await expect(page.getByRole("button", { name: "Lepas surat asli.png" })).toHaveCount(0);
  await step(page, "Tandai sudah dipesan", "Sudah dikirim ke PBF");

  const order = await pharmacist.get(`/purchase-orders/${id}`);
  const [item] = order.items;
  const invoice = await pharmacist.post("/purchase-invoices", {
    supplierId: order.supplier_id,
    supplierInvoiceNo: `F-${orderNo}`,
    purchaseDate: order.order_date,
    items: [{ medicineId: item.medicine_id, unitId: item.unit_id, quantity: 2, unitCost: 50000 }],
  });
  await pharmacist.post(`/purchase-invoices/${invoice.id}/post`);
  const { stock_qty: stock } = await sample(pharmacist, "Reguler");
  await go(page, `pembelian/${invoice.id}`);
  await page.getByRole("button", { name: "Tautkan surat pesanan" }).click();
  await dialog(page).getByLabel("Surat pesanan").selectOption(id);
  await expect(dialog(page).getByText("Dipesan 2 Box, belum diterima 2 Box")).toBeVisible();
  await confirm(page, "Simpan tautan");
  await page.getByRole("button", { name: `Surat pesanan ${orderNo}` }).click();
  await status(page, "Diterima lengkap");
  expect((await sample(pharmacist, "Reguler")).stock_qty).toBe(stock);
});

test("surat bertanda SAMPLE sampai format dan identitasnya diperiksa, lalu revisinya terbit bersih", async ({ device, api }) => {
  const page = await device("admin.demo");
  // Perubahan profil membatalkan pemeriksaan yang lama, jadi tes ini selalu mulai dari keadaan belum diperiksa.
  await go(page, "pengaturan/apotek");
  await page.getByLabel("Kota").fill(`Kota Contoh ${Date.now()}`);
  await page.getByRole("button", { name: "Simpan profil" }).click();
  await expect(page.getByText("Profil apotek disimpan.")).toBeVisible();
  const order = await makeOrder(await api("admin.demo"), "OOT", ["submit", "approve"]);
  await go(page, `pembelian/surat/${order.id}`);
  await expect(page.getByText("Surat ini bertanda SAMPLE")).toBeVisible();

  await go(page, "pembelian/surat");
  await page.getByRole("button", { name: "Format surat" }).click();
  for (const [name, title] of [
    ["Reguler", "Surat Pesanan"],
    ["Psikotropika", "Surat Pesanan Psikotropika"],
    ["Obat-obat tertentu", "Surat Pesanan Obat-Obat Tertentu"],
    ["Prekursor farmasi", "Surat Pesanan Obat Mengandung Prekursor Farmasi"],
  ]) {
    await dialog(page).getByRole("button", { name, exact: true }).click();
    await expect(dialog(page).getByRole("article", { name: title, exact: true })).toContainText("SAMPLE");
  }
  await dialog(page).getByRole("button", { name: "Nyatakan sudah diperiksa" }).click();
  await confirm(page, "Ya, sudah diperiksa");
  await expect(dialog(page).getByText(/^Identitas dan format sudah diperiksa apoteker/)).toBeVisible();
  await page.keyboard.press("Escape");
  await closed(page);

  await go(page, `pembelian/surat/${order.id}`);
  await step(page, "Revisi", "Buat revisi", "Jumlahnya keliru");
  await status(page, "Draf");
  await page.getByRole("button", { name: "Ubah", exact: true }).click();
  await page.getByLabel("Jumlah", { exact: true }).first().fill("7");
  await page.getByRole("button", { name: "Simpan draf" }).click();
  await step(page, "Ajukan", "Ajukan");
  await step(page, "Sahkan", "Sahkan");
  await status(page, "Disahkan");
  await expect(page.getByText("Surat ini bertanda SAMPLE")).toHaveCount(0);
  await page.getByRole("button", { name: "Lihat surat" }).click();
  const letter = dialog(page).getByRole("article");
  await expect(letter).toContainText("Revisi 1");
  await expect(letter).toContainText("7 (tujuh)");
  await expect(letter).not.toContainText("SAMPLE");
  await dialog(page).getByRole("button", { name: "Surat awal" }).click();
  await expect(letter).toContainText("5 (lima)");
  await expect(letter).not.toContainText("Revisi 1");
});

test("jawaban hilang saat surat disimpan dari ponsel: Coba lagi tidak membuat surat kedua", async ({ device, api }) => {
  const pharmacist = await api("apoteker.demo");
  const supplier = await pharmacist.post("/suppliers", { name: `CV Uji Jaringan ${Date.now()}` });
  const page = await device("apoteker.demo", PHONE, { breaksNetwork: true });
  const keys = new Set();
  await page.route("**/api/v1/purchase-orders", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    keys.add(route.request().headers()["idempotency-key"]);
    await route.fetch();
    return route.abort("connectionreset");
  });
  await go(page, "pembelian/surat/baru/digital");
  await fillOrder(page, "Obat Contoh Reguler", "3");
  await choose(page.getByLabel("PBF tujuan"), supplier.name);
  await page.getByRole("button", { name: "Simpan draf" }).click();
  await expect(page.getByRole("button", { name: "Coba lagi" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel("Jumlah", { exact: true })).toBeDisabled();

  await page.unroute("**/api/v1/purchase-orders");
  await page.getByRole("button", { name: "Coba lagi" }).click();
  await status(page, "Draf");
  expect(keys.size).toBe(1);
  expect(await pharmacist.get(`/purchase-orders?supplierId=${supplier.id}`)).toHaveLength(1);
});

test("kasir dan dokter tidak bisa membuka surat pesanan", async ({ device }) => {
  for (const username of ["kasir.demo", "dokter.demo"]) {
    const page = await device(username);
    const title = await page.getByRole("heading", { level: 1 }).textContent();
    await go(page, "pembelian/surat");
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole("button", { name: "Pembelian" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Buat surat" })).toHaveCount(0);
  }
});
