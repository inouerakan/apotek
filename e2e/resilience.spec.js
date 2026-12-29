import { PHONE, dialog, expect, go, signIn, stockOf, test, visible } from "./support.js";

const BREAKS = { breaksNetwork: true };
const addToCart = async (page, code) => {
  const field = page.getByRole("combobox", { name: /obat/i }).first();
  await field.fill(code);
  await field.press("Enter");
  await expect(page.getByRole("list", { name: "Isi keranjang" }).getByRole("listitem")).toHaveCount(1);
};
const payButton = (page) => visible(page.getByRole("button", { name: /^Bayar/ })).last();
const isSale = (request) => request.method() === "POST" && request.url().endsWith("/api/v1/sales");
const receipt = (page) => page.getByRole("article", { name: "Struk pembelian" });

test("saat jaringan putus aplikasi hanya bisa dibaca, lalu pulih sendiri", async ({ device }) => {
  const page = await device("kasir.demo", PHONE, BREAKS);
  await addToCart(page, "8990000000001");
  await expect(payButton(page)).toBeEnabled();
  const sent = [];
  page.on("request", (request) => request.method() !== "GET" && sent.push(request.url()));

  await page.context().setOffline(true);
  await expect(page.getByText("mode baca saja")).toBeVisible();
  await expect(payButton(page)).toBeDisabled();
  await go(page, "pasien");
  await expect(page.getByRole("button", { name: "Pasien baru" })).toBeDisabled();
  expect(sent).toEqual([]);

  await page.context().setOffline(false);
  await expect(page.getByText("mode baca saja")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Pasien baru" })).toBeEnabled();
});

test("total yang gagal dihitung tidak bisa dibayar, lalu dihitung lagi sendiri", async ({ device }) => {
  const page = await device("kasir.demo", PHONE, BREAKS);
  await addToCart(page, "8990000000001");
  await expect(payButton(page)).toBeEnabled();
  await page.route("**/api/v1/sales/quote", (route) => route.abort("connectionreset"));
  await page.getByLabel(/^Jumlah /).fill("2");
  await expect(page.getByRole("alert")).toHaveText("Total belum bisa dihitung karena server tidak menjawab.");
  await expect(payButton(page)).toBeDisabled();

  await page.unroute("**/api/v1/sales/quote");
  await expect(page.getByRole("alert")).toHaveCount(0, { timeout: 30_000 });
  await expect(payButton(page)).toBeEnabled();
});

test("halaman yang gagal diunduh tidak mengosongkan aplikasi", async ({ device }) => {
  const page = await device(null, PHONE, BREAKS);
  await page.route("**/assets/Patients-*.js", (route) => route.abort());
  await signIn(page, "kasir.demo");
  await go(page, "pasien");
  await expect(page.getByText("Halaman ini gagal ditampilkan")).toBeVisible();
  await visible(page.getByRole("navigation")).getByRole("button", { name: "Kasir" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Kasir" })).toBeVisible();
});

test("server mati di tengah pembayaran: tidak ada transaksi yang tercatat", async ({ device, api }) => {
  const admin = await api("admin.demo");
  const page = await device("kasir.demo", PHONE, BREAKS);
  const stock = await stockOf(admin, "OBT-0020");
  await addToCart(page, "8990000000020");
  await payButton(page).click();
  await dialog(page).getByRole("button", { name: "Uang pas" }).click();
  await page.route("**/api/v1/**", (route) => route.abort("connectionrefused"));
  await page.route("**/health/ready", (route) => route.abort("connectionrefused"));
  await dialog(page).getByRole("button", { name: "Selesaikan" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("tidak akan tercatat dua kali");
  await expect(receipt(page)).toHaveCount(0);
  expect(await stockOf(admin, "OBT-0020")).toBe(stock);
});

test("jawaban hilang sekali: dikirim ulang sendiri dan tercatat satu kali", async ({ device, api }) => {
  const admin = await api("admin.demo");
  const page = await device("kasir.demo", PHONE, BREAKS);
  const stock = await stockOf(admin, "OBT-0017");
  let sales = 0;
  await page.route("**/api/v1/sales", async (route) => {
    if (!isSale(route.request()) || sales++ > 0) return route.continue();
    await route.fetch();
    return route.abort("connectionreset");
  });
  await addToCart(page, "8990000000017");
  await payButton(page).click();
  await dialog(page).getByRole("button", { name: "Uang pas" }).click();
  await dialog(page).getByRole("button", { name: "Selesaikan" }).click();
  await expect(receipt(page)).toBeVisible();
  expect(sales).toBe(2);
  expect(await stockOf(admin, "OBT-0017")).toBe(stock - 1);
});

test("semua jawaban hilang: hasilnya dinyatakan belum pasti, dan Coba lagi tidak menggandakannya", async ({ device, api }) => {
  const admin = await api("admin.demo");
  const page = await device("kasir.demo", PHONE, BREAKS);
  const stock = await stockOf(admin, "OBT-0012");
  const keys = new Set();
  await page.route("**/api/v1/sales", async (route) => {
    if (!isSale(route.request())) return route.continue();
    keys.add(route.request().headers()["idempotency-key"]);
    await route.fetch();
    return route.abort("connectionreset");
  });
  await addToCart(page, "8990000000012");
  await payButton(page).click();
  await dialog(page).getByRole("button", { name: "Uang pas" }).click();
  await dialog(page).getByRole("button", { name: "Selesaikan" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("Jawaban server tidak diterima");
  await dialog(page).getByRole("button", { name: "Tutup", exact: true }).last().click();

  // Pindah halaman tidak menghilangkan peringatannya, dan keluar akun meminta konfirmasi.
  await go(page, "pasien");
  await expect(page.getByRole("heading", { level: 1, name: "Pasien" })).toBeVisible();
  await go(page, "kasir");
  await expect(page.getByText("Hasil transaksi terakhir belum diterima")).toBeVisible();
  await page.getByRole("button", { name: "Lainnya" }).click();
  await page.getByRole("button", { name: "Keluar", exact: true }).click();
  await page.getByRole("dialog", { name: "Ada transaksi yang belum pasti" }).getByRole("button", { name: "Batal", exact: true }).click();
  await page.keyboard.press("Escape");

  await page.unroute("**/api/v1/sales");
  page.on("request", (request) => isSale(request) && keys.add(request.headers()["idempotency-key"]));
  const retry = visible(page.getByRole("button", { name: "Coba lagi" })).first();
  // Spanduk yang hilang saat koneksi pulih menggeser tombolnya.
  await expect(page.getByText("mode baca saja")).toHaveCount(0);
  await retry.click();
  await expect(receipt(page)).toBeVisible();
  expect(keys.size).toBe(1);
  expect(await stockOf(admin, "OBT-0012")).toBe(stock - 1);
});
