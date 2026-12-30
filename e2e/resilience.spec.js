import {
  PHONE, dialog, expect, go, openDispense, payButton, payCash, prescribe, receipt, showReceipt, signIn, stockOf, test, visible,
} from "./support.js";

const BREAKS = { breaksNetwork: true };
const DISPENSE = "**/api/v1/prescriptions/*/dispense";
const isDispense = (request) => request.method() === "POST" && request.url().endsWith("/dispense");

test("saat jaringan putus aplikasi hanya bisa dibaca, lalu pulih sendiri", async ({ device, api }) => {
  const page = await device("kasir.demo", PHONE, BREAKS);
  await openDispense(page, await prescribe(api, [["OBT-0001", 2]]));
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

test("total yang gagal dihitung tidak bisa dibayar, lalu dihitung lagi sendiri", async ({ device, api }) => {
  const page = await device("kasir.demo", PHONE, BREAKS);
  await openDispense(page, await prescribe(api, [["OBT-0001", 2]]));
  await page.route("**/dispense-quote", (route) => route.abort("connectionreset"));
  await page.getByLabel(/^Jumlah .* diserahkan/).fill("1");
  await expect(page.getByRole("alert")).toHaveText("Total belum bisa dihitung karena server tidak menjawab.");
  await expect(payButton(page)).toBeDisabled();

  await page.unroute("**/dispense-quote");
  await expect(page.getByRole("alert")).toHaveCount(0, { timeout: 30_000 });
  await expect(payButton(page)).toBeEnabled();
});

test("halaman yang gagal diunduh tidak mengosongkan aplikasi", async ({ device }) => {
  const page = await device(null, PHONE, BREAKS);
  await page.route("**/assets/Patients-*.js", (route) => route.abort());
  await signIn(page, "kasir.demo");
  await go(page, "pasien");
  await expect(page.getByText("Halaman ini gagal ditampilkan")).toBeVisible();
  await visible(page.getByRole("navigation")).getByRole("button", { name: "Resep" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Resep" })).toBeVisible();
});

test("server mati di tengah pembayaran: tidak ada transaksi yang tercatat", async ({ device, api }) => {
  const admin = await api("admin.demo");
  const page = await device("kasir.demo", PHONE, BREAKS);
  const stock = await stockOf(admin, "OBT-0020");
  await openDispense(page, await prescribe(api, [["OBT-0020", 1]]));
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
  let sent = 0;
  await page.route(DISPENSE, async (route) => {
    if (sent++ > 0) return route.continue();
    await route.fetch();
    return route.abort("connectionreset");
  });
  await openDispense(page, await prescribe(api, [["OBT-0017", 1]]));
  await payButton(page).click();
  await payCash(page);
  await showReceipt(page);
  expect(sent).toBe(2);
  expect(await stockOf(admin, "OBT-0017")).toBe(stock - 1);
});

test("semua jawaban hilang: hasilnya dinyatakan belum pasti, dan Coba lagi tidak menggandakannya", async ({ device, api }) => {
  const admin = await api("admin.demo");
  const page = await device("kasir.demo", PHONE, BREAKS);
  const stock = await stockOf(admin, "OBT-0012");
  const keys = new Set();
  await page.route(DISPENSE, async (route) => {
    keys.add(route.request().headers()["idempotency-key"]);
    await route.fetch();
    return route.abort("connectionreset");
  });
  const prescription = await prescribe(api, [["OBT-0012", 1]]);
  await openDispense(page, prescription);
  await payButton(page).click();
  await payCash(page);
  await expect(dialog(page).getByRole("alert")).toContainText("Jawaban server tidak diterima");
  await dialog(page).getByRole("button", { name: "Tutup", exact: true }).last().click();

  // Pindah halaman tidak menghilangkan peringatannya, dan keluar akun meminta konfirmasi.
  await go(page, "pasien");
  await expect(page.getByRole("heading", { level: 1, name: "Pasien" })).toBeVisible();
  await go(page, `resep/${prescription.id}`);
  await expect(page.getByText("Hasil transaksi terakhir belum diterima")).toBeVisible();
  await page.getByRole("button", { name: "Lainnya" }).click();
  await page.getByRole("button", { name: "Keluar", exact: true }).click();
  await page.getByRole("dialog", { name: "Ada transaksi yang belum pasti" }).getByRole("button", { name: "Batal", exact: true }).click();
  await page.keyboard.press("Escape");

  await page.unroute(DISPENSE);
  page.on("request", (request) => isDispense(request) && keys.add(request.headers()["idempotency-key"]));
  const retry = visible(page.getByRole("button", { name: "Coba lagi" })).first();
  // Spanduk yang hilang saat koneksi pulih menggeser tombolnya.
  await expect(page.getByText("mode baca saja")).toHaveCount(0);
  await retry.click();
  await showReceipt(page);
  expect(keys.size).toBe(1);
  expect(await stockOf(admin, "OBT-0012")).toBe(stock - 1);
});
