import { PASSWORD } from "./settings.js";
import { PHONE, dialog, expect, go, signIn, test, visible } from "./support.js";

test("kata sandi salah ditolak dengan pesan yang jelas, lalu bisa masuk", async ({ device }) => {
  const page = await device(null);
  await signIn(page, "dokter2.demo", "bukan-kata-sandinya");
  await expect(page.getByRole("alert")).toContainText(/Username atau kata sandi/);
  await page.getByLabel("Kata sandi", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Resep" })).toBeVisible();
});

test("sesi bertahan saat halaman dimuat ulang, tanpa token di penyimpanan browser", async ({ device }) => {
  const page = await device("kasir.demo");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Resep" })).toBeVisible();
  const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]));
  expect(stored).not.toMatch(/eyJ|token/i);

  await page.getByRole("button", { name: /menu akun/ }).click();
  await page.getByRole("menuitem", { name: "Keluar" }).or(page.getByRole("button", { name: "Keluar" })).first().click();
  await expect(page.getByRole("button", { name: "Masuk" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Masuk" })).toBeVisible();
});

test("kasir tidak bisa membuka halaman yang bukan haknya dan tidak pernah menerima harga beli", async ({ device }) => {
  const page = await device("kasir.demo");
  const received = [];
  page.on("response", async (response) => {
    if (response.url().includes("/api/v1/") && response.ok()) received.push(await response.text().catch(() => ""));
  });
  await go(page, "pembelian");
  await expect(page).toHaveURL(/#\/resep/);
  await go(page, "obat");
  await page.getByLabel("Cari obat").fill("Amoxicillin");
  await visible(page.getByRole("button", { name: /Amoxicillin/ })).first().click();
  await expect(dialog(page).getByText("Harga jual")).toBeVisible();
  await expect(dialog(page).getByText(/Harga beli|Laba|Margin/)).toHaveCount(0);
  await go(page, "laporan");
  await expect(page.getByText(/transaksi yang Anda catat sendiri/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Laba" })).toHaveCount(0);
  expect(received.length).toBeGreaterThan(3);
  expect(received.join("")).not.toMatch(/purchase_cost|unit_cost|profit|margin/);
});

test("akun baru wajib mengganti kata sandi sementaranya", async ({ device }) => {
  const admin = await device("admin.demo");
  await go(admin, "pengaturan/pengguna");
  await admin.getByRole("button", { name: "Pengguna baru" }).click();
  await dialog(admin).getByLabel("Username").fill("kasir.baru");
  await dialog(admin).getByLabel("Nama lengkap").fill("Kasir Baru");
  await dialog(admin).getByLabel("Kasir").check();
  await dialog(admin).getByRole("button", { name: "Buat akun" }).click();
  const secret = dialog(admin).getByText(/^[A-Za-z0-9]{16}$/);
  await expect(secret).toBeVisible();
  const temporary = (await secret.textContent()).trim();

  const page = await device(null, PHONE);
  await signIn(page, "kasir.baru", temporary);
  await expect(page.getByRole("heading", { name: "Buat kata sandi baru" })).toBeVisible();
  await page.getByLabel("Kata sandi sekarang", { exact: true }).fill(temporary);
  await page.getByLabel("Kata sandi baru", { exact: true }).fill("Sandi-Baru-2026");
  await page.getByLabel("Ulangi kata sandi baru", { exact: true }).fill("Sandi-Baru-2026");
  await page.getByRole("button", { name: "Simpan dan lanjutkan" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Resep" })).toBeVisible();
});
