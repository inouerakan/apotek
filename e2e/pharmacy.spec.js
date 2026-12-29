import { DESKTOP, PHONE, choose, dialog, expect, go, stockOf, test, visible } from "./support.js";

const scan = async (page, code) => {
  const field = page.getByRole("combobox", { name: /obat/i }).first();
  await field.fill(code);
  await field.press("Enter");
};
const payCash = async (page, amount) => {
  if (amount) await dialog(page).getByLabel("Uang diterima", { exact: true }).fill(String(amount));
  else await dialog(page).getByRole("button", { name: "Uang pas" }).click();
  await dialog(page).getByRole("button", { name: "Selesaikan" }).click();
};

test("penjualan eceran menghitung total dan kembalian, dan stoknya terlihat di perangkat lain", async ({ device, api }) => {
  const admin = await api("admin.demo");
  const [salbutamol, oralit] = [await stockOf(admin, "OBT-0018"), await stockOf(admin, "OBT-0014")];
  const pharmacist = await device("apoteker.demo", DESKTOP);
  const cashier = await device("kasir.demo", PHONE);

  await scan(cashier, "8990000000018");
  await scan(cashier, "8990000000014");
  await cashier.getByLabel(/^Jumlah Salbutamol/).fill("12");
  // Salbutamol 250 + 80% = 450; Oralit 600 + 65% = 990. Total 12 x 450 + 990.
  const pay = visible(cashier.getByRole("button", { name: /^Bayar/ })).last();
  await expect(cashier.getByText("Rp 6.390").first()).toBeVisible();
  await pay.click();
  await payCash(cashier, 10_000);
  const receipt = cashier.getByRole("article", { name: "Struk pembelian" });
  for (const line of ["12 Tab x 450", "5.400", "1 Sach x 990", "TOTAL", "Rp 6.390", "Kembalian", "3.610"]) await expect(receipt).toContainText(line);
  expect(await receipt.innerText()).not.toMatch(/beli|markup|laba|margin/i);

  await go(pharmacist, "obat");
  await pharmacist.getByLabel("Cari obat").fill("Salbutamol");
  await visible(pharmacist.getByRole("button", { name: /Salbutamol/ })).first().click();
  await expect(dialog(pharmacist).getByText(`${salbutamol - 12} Tab`).first()).toBeVisible();
  expect(await stockOf(admin, "OBT-0014")).toBe(oralit - 1);
});

test("resep ditulis dokter, diserahkan sebagian oleh kasir, dan biaya konsultasi hanya ditagih sekali", async ({ device, api }) => {
  const admin = await api("admin.demo");
  const stock = await stockOf(admin, "OBT-0015");
  const patient = await admin.post("/patients", { name: "Uji Alur Resep" });
  const doctor = await device("dokter.demo", DESKTOP);
  const cashier = await device("kasir.demo", PHONE);

  await go(doctor, "resep/baru");
  await choose(dialog(doctor).getByLabel("Pasien"), "Uji Alur Resep");
  await choose(dialog(doctor).getByLabel("Nama obat"), "Cetirizine");
  await dialog(doctor).getByLabel("Jumlah", { exact: true }).fill("10");
  await dialog(doctor).getByLabel("Aturan pakai").fill("1 x 1 malam hari");
  await dialog(doctor).getByRole("button", { name: "Simpan resep" }).click();
  await expect(doctor.getByRole("heading", { name: /Uji Alur Resep/ })).toBeVisible();
  await expect(doctor.getByText("10 / 10 Tab")).toBeVisible();

  await go(cashier, "resep");
  await cashier.getByLabel("Cari resep").fill(patient.medical_record_no);
  await visible(cashier.getByRole("button", { name: /Uji Alur Resep/ })).first().click();
  await cashier.getByLabel(/^Jumlah Cetirizine.*diserahkan/).fill("4");
  // Cetirizine 400 + 75% = 700. Penyerahan pertama: 4 x 700 + konsultasi 25.000.
  await cashier.getByRole("button", { name: "Bayar dan serahkan Rp 27.800" }).click();
  await payCash(cashier);
  await expect(cashier.getByRole("article", { name: "Struk pembelian" })).toContainText("Biaya konsultasi");
  await dialog(cashier).getByRole("button", { name: "Salinan resep" }).click();
  await expect(dialog(cashier).getByText("det 4 Tab · nedet 6 Tab")).toBeVisible();
  await dialog(cashier).getByRole("button", { name: "Selesai" }).click();

  await doctor.getByRole("button", { name: /memuat ulang data/ }).click();
  await expect(doctor.getByText("6 / 10 Tab")).toBeVisible();

  await visible(cashier.getByRole("button", { name: "Ambil semua" })).click();
  await cashier.getByRole("button", { name: "Bayar dan serahkan Rp 4.200" }).click();
  await payCash(cashier);
  await expect(cashier.getByRole("article", { name: "Struk pembelian" })).not.toContainText("Biaya konsultasi");
  // Layar kasir tetap di pasien ini, tidak membuka resep pasien lain dengan sendirinya.
  await dialog(cashier).getByRole("button", { name: "Selesai" }).click();
  await expect(cashier.getByText("Resep Uji Alur Resep selesai")).toBeVisible();

  await doctor.getByRole("button", { name: /memuat ulang data/ }).click();
  await expect(visible(doctor.getByText("Selesai", { exact: true })).first()).toBeVisible();
  expect(await stockOf(admin, "OBT-0015")).toBe(stock - 10);
});

test("dua perangkat menyerahkan sisa yang sama: hanya satu yang berhasil", async ({ device, api }) => {
  const doctorApi = await api("dokter.demo");
  const admin = await api("admin.demo");
  const patient = await admin.post("/patients", { name: "Uji Rebutan" });
  const [medicine] = await admin.get("/medicines?search=OBT-0009");
  const prescription = await doctorApi.post("/prescriptions", { patientId: patient.id, items: [{ medicineId: medicine.id, quantityPrescribed: 5, dosageInstruction: "1 x 1" }] });
  const before = medicine.stock_qty;

  const pages = await Promise.all([device("kasir.demo", PHONE, { breaksNetwork: true }), device("apoteker.demo", DESKTOP, { breaksNetwork: true })]);
  for (const page of pages) {
    await go(page, `resep/${prescription.id}`);
    await page.getByRole("button", { name: "Isi semua sisa" }).click();
    await page.getByRole("button", { name: /^Bayar dan serahkan Rp/ }).click();
    await dialog(page).getByRole("button", { name: "Uang pas" }).click();
  }
  await Promise.all(pages.map((page) => dialog(page).getByRole("button", { name: "Selesaikan" }).click()));
  const receipts = pages.map((page) => page.getByRole("article", { name: "Struk pembelian" }));
  await expect.poll(async () => (await Promise.all(receipts.map((receipt) => receipt.count()))).reduce((sum, count) => sum + count, 0)).toBe(1);
  const loser = pages[(await receipts[0].count()) === 1 ? 1 : 0];
  await expect(visible(loser.getByRole("alert")).first()).toBeVisible();

  expect(await stockOf(admin, "OBT-0009")).toBe(before - 5);
  expect((await admin.get(`/prescriptions/${prescription.id}`)).items[0].quantity_remaining).toBe(0);
});

test("faktur pembelian menambah stok hanya setelah diposting, dan harga baru tidak mengubah struk lama", async ({ device, api }) => {
  const admin = await api("admin.demo");
  const page = await device("apoteker.demo");
  await go(page, "pembelian/baru");
  await choose(page.getByLabel("Supplier", { exact: true }), "PT Contoh Farma Utama");
  await page.getByLabel("No. faktur supplier").fill("E2E-001");
  await choose(page.getByLabel("Obat 1", { exact: true }), "Povidone");
  await page.getByLabel("Jumlah", { exact: true }).fill("12");
  await page.getByLabel(/^Harga/).fill("6000");
  await page.getByLabel("No. batch").fill("E2E-B1");
  await page.getByLabel("Kedaluwarsa", { exact: true }).fill("31122028");
  await page.getByRole("button", { name: "Simpan draf" }).click();
  await expect(page.getByRole("button", { name: "Posting ke stok" })).toBeVisible();
  expect(await stockOf(admin, "OBT-0023")).toBe(0);
  await page.getByRole("button", { name: "Posting ke stok" }).click();
  await expect(page.getByText("Terposting", { exact: true })).toBeVisible();
  expect(await stockOf(admin, "OBT-0023")).toBe(12);

  const [medicine] = await admin.get("/medicines?search=OBT-0023");
  const line = { items: [{ medicineId: medicine.id, quantity: 1 }] };
  const total = medicine.selling_price;
  const sale = await admin.post("/sales", { ...line, payments: [{ method: "CASH", amount: total }], expectedTotal: total });
  await go(page, "obat");
  await page.getByLabel("Cari obat").fill("Povidone");
  await visible(page.getByRole("button", { name: /Povidone/ })).first().click();
  await dialog(page).getByRole("button", { name: "Atur harga" }).click();
  await dialog(page).getByLabel(/^Harga beli per/).fill("6000");
  await dialog(page).getByLabel("Markup dalam persen").fill("50");
  await expect(dialog(page).getByText("Rp 9.000").first()).toBeVisible();
  await dialog(page).getByRole("button", { name: "Simpan harga" }).click();
  await expect(page.getByText(/menjadi Rp 9\.000/)).toBeVisible();
  expect((await admin.post("/sales/quote", line)).grand_total).toBe(9_000);
  expect((await admin.get(`/sales/${sale.id}/receipt-data`)).grand_total).toBe(total);
});

test("admin membatalkan transaksi: stok kembali dan struknya bertanda batal", async ({ device, api }) => {
  const admin = await api("admin.demo");
  const [medicine] = await admin.get("/medicines?search=OBT-0021");
  const total = medicine.selling_price * 7;
  const sale = await admin.post("/sales", { items: [{ medicineId: medicine.id, quantity: 7 }], payments: [{ method: "QRIS", amount: total }], expectedTotal: total });
  const page = await device("admin.demo");
  await go(page, "histori");
  await page.locator("[data-page-search]").fill(sale.receipt_no);
  const row = visible(page.getByRole("button", { name: new RegExp(sale.receipt_no) })).first();
  await row.click();
  await dialog(page).getByRole("button", { name: "Batalkan transaksi" }).click();
  await dialog(page).getByLabel("Alasan pembatalan").fill("Uji pembatalan");
  await dialog(page).getByRole("button", { name: "Batalkan transaksi" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await row.click();
  await expect(dialog(page).getByText("DIBATALKAN / VOID")).toBeVisible();
  expect(await stockOf(admin, "OBT-0021")).toBe(medicine.stock_qty);
});

test("resep bulanan dilanjutkan dokter ke periode berikutnya", async ({ device, api }) => {
  const doctorApi = await api("dokter.demo");
  const [old] = await doctorApi.get("/prescriptions?needsContinuation=true&search=RM-000001");
  const page = await device("dokter.demo");
  await go(page, `resep/${old.id}`);
  await page.getByRole("button", { name: "Buat resep bulan berikutnya" }).click();
  await dialog(page).getByRole("button", { name: "Simpan resep" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const [next] = await doctorApi.get("/prescriptions?search=RM-000001");
  expect(next).toMatchObject({ parent_prescription_id: old.id, repeat_schedule: "MONTHLY", patient_id: old.patient_id });
  expect(next.period_start > old.period_end).toBe(true);
});
