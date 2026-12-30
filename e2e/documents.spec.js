import { readFile } from "node:fs/promises";
import { dialog, expect, go, test, visible } from "./support.js";

/** Ukuran kertas (mm) dan jumlah halaman dari PDF buatan browser. */
function paperOf(pdf) {
  const text = pdf.toString("latin1");
  const [, width, height] = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/.exec(text);
  return { pages: text.match(/\/Type\s*\/Page\b/g).length, width: Math.round((width * 25.4) / 72), height: Math.round((height * 25.4) / 72) };
}

/** Menekan Cetak, lalu mencetak ke PDF. `window.print` ditahan karena dialog cetak OS tidak bisa dikendalikan tes. */
async function print(page) {
  await page.evaluate(() => { window.print = () => { window.printed = true; }; });
  await dialog(page).getByRole("button", { name: "Cetak", exact: true }).click();
  await page.waitForFunction(() => window.printed);
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  await expect(page.locator("#print-portal-root")).toHaveCount(0);
  return paperOf(pdf);
}

async function savePdf(page) {
  const [download] = await Promise.all([page.waitForEvent("download"), dialog(page).getByRole("button", { name: "PDF", exact: true }).click()]);
  const content = await readFile(await download.path());
  expect(content.subarray(0, 5).toString()).toBe("%PDF-");
  return download.suggestedFilename();
}

test("struk, salinan resep, dan surat resep adalah tiga dokumen dengan ukuran kertasnya sendiri", async ({ device, api }) => {
  const admin = await api("admin.demo");
  const doctor = await api("dokter.demo");
  const patient = await admin.post("/patients", { name: "Uji Dokumen" });
  const [medicine] = await admin.get("/medicines?search=OBT-0010");
  const rx = await doctor.post("/prescriptions", { patientId: patient.id, items: [{ medicineId: medicine.id, quantityPrescribed: 30, dosageInstruction: "2 x 1 sesudah makan" }] });
  const items = [{ prescriptionItemId: rx.items[0].id, quantity: 10 }];
  const quote = await admin.post(`/prescriptions/${rx.id}/dispense-quote`, { items });
  const { sale } = await admin.post(`/prescriptions/${rx.id}/dispense`, {
    expectedVersion: quote.version,
    items,
    payments: [{ method: "CASH", amount: quote.grand_total }],
    expectedTotal: quote.grand_total,
  });

  const page = await device("apoteker.demo");
  await go(page, "histori");
  await page.locator("[data-page-search]").fill(sale.receipt_no);
  await visible(page.getByRole("button", { name: new RegExp(sale.receipt_no) })).first().click();
  await expect(page.getByRole("article", { name: "Struk pembelian" })).toContainText(sale.receipt_no);
  const receipt = await print(page);
  expect(receipt).toMatchObject({ pages: 1, width: 80 });
  expect(receipt.height).toBeLessThan(200);
  expect(await savePdf(page)).toBe(`struk-${sale.receipt_no}.pdf`);

  await dialog(page).getByRole("button", { name: "Salinan resep" }).click();
  await expect(dialog(page).getByText("det 10 Tab · nedet 20 Tab")).toBeVisible();
  expect(await print(page)).toEqual({ pages: 1, width: 210, height: 297 });
  expect(await savePdf(page)).toMatch(/^salinan-resep-.*\.pdf$/);

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await go(page, `resep/${rx.id}`);
  await page.getByRole("button", { name: "Surat resep" }).click();
  await expect(dialog(page).getByText("2 x 1 sesudah makan")).toBeVisible();
  expect(await dialog(page).innerText()).not.toMatch(/Rp|harga/i);
  expect(await print(page)).toEqual({ pages: 1, width: 210, height: 297 });
  expect(await savePdf(page)).toMatch(/^resep-.*\.pdf$/);
});

test("laporan bisa diekspor dan diunduh", async ({ device }) => {
  const page = await device("apoteker.demo");
  await go(page, "laporan");
  await page.getByRole("button", { name: "Ekspor data", exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), dialog(page).getByRole("button", { name: /^(Buat|Unduh|Ekspor)/ }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
  expect((await readFile(await download.path())).subarray(0, 2).toString()).toBe("PK");
});
