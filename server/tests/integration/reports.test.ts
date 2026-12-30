import { createHash } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Context } from "../../src/common/context.js";
import type { Permission } from "../../src/common/permissions.js";
import { collect } from "../../src/modules/exports/exports.data.js";
import { failInterruptedExports, purgeExpiredExports } from "../../src/modules/exports/exports.service.js";
import { createTestApp, LONG_SESSION, type Session, type TestApp } from "../helpers/app.js";
import { batchesOf, cashSale, createPatient, createPrescription, linkedDoctor, ok, sell, stockedMedicine, stockOf } from "../helpers/fixtures.js";

let t: TestApp;
let admin: Session;
let pharmacist: Session;
let cashier: Session;
let otherCashier: Session;
let doctor: Awaited<ReturnType<typeof linkedDoctor>>;
let otherDoctor: Awaited<ReturnType<typeof linkedDoctor>>;
let paracetamol: { id: string };
let syrup: { id: string };

const JUNE = "dateFrom=2026-06-01&dateTo=2026-06-30";
const total = (rows: any[], key: string) => rows.reduce((sum, row) => sum + row[key], 0);

/**
 * Tiga hari transaksi fiktif:
 * - 10 Juni: kasir A menjual 10 paracetamol (15.000), diskon transaksi 1.000.
 * - 11 Juni: apoteker menyerahkan resep 5 sirup (15.000) + konsultasi 50.000, dibayar QRIS.
 * - 12 Juni: kasir B menjual 2 paracetamol + 1 sirup (6.000), lalu 4 paracetamol (6.000) yang dibatalkan.
 */
beforeAll(async () => {
  t = await createTestApp(LONG_SESSION);
  t.setNow("2026-06-09T02:00:00Z");
  admin = await t.as("ADMIN");
  pharmacist = await t.as("PHARMACIST");
  cashier = await t.as("CASHIER");
  otherCashier = await t.as("CASHIER");
  doctor = await linkedDoctor(t, admin);
  otherDoctor = await linkedDoctor(t, admin);
  paracetamol = await stockedMedicine(admin, 100, { cost: 1_000, price: 1_500, minStock: 90, name: "Paracetamol Uji" });
  syrup = await stockedMedicine(admin, 50, { cost: 2_000, price: 3_000, name: "Sirup Uji" });
  ok(await admin.patch("/settings/consultation-fee", { amount: 50_000 }));

  t.setNow("2026-06-10T03:00:00Z");
  ok(await admin.submit("/sales", cashSale([{ medicineId: paracetamol.id, quantity: 1 }])));
  const patient = await createPatient(admin, { name: "Pasien Laporan" });
  t.setNow("2026-06-10T04:00:00Z");
  await sell(cashier, [{ medicineId: paracetamol.id, quantity: 9 }]);

  t.setNow("2026-06-11T03:00:00Z");
  const prescription = await createPrescription(doctor.session, {
    patientId: patient.id,
    prescriptionDate: "2026-06-11",
    repeatSchedule: "MONTHLY",
    periodStart: "2026-06-11",
    periodEnd: "2026-07-10",
    items: [{ medicineId: syrup.id, dosageInstruction: "3 x 1 sendok", quantityPrescribed: 10 }],
  });
  ok(
    await pharmacist.submit(`/prescriptions/${prescription.id}/dispense`, {
      expectedVersion: prescription.version,
      items: [{ prescriptionItemId: prescription.items[0].id, quantity: 5 }],
      payments: [{ method: "QRIS", amount: 65_000 }],
    }),
  );
  ok(
    await admin.submit("/sales", {
      ...cashSale([{ medicineId: syrup.id, quantity: 2 }], { discountAmount: 1_000 }),
      payments: [
        { method: "DEBIT", amount: 3_000 },
        { method: "CASH", amount: 10_000 },
      ],
    }),
  );

  t.setNow("2026-06-12T03:00:00Z");
  await sell(otherCashier, [
    { medicineId: paracetamol.id, quantity: 2 },
    { medicineId: syrup.id, quantity: 1 },
  ]);
  const mistaken = await sell(otherCashier, [{ medicineId: paracetamol.id, quantity: 4 }]);
  ok(await admin.submit(`/sales/${mistaken.id}/void`, { reason: "Salah memilih obat" }));
});
afterAll(() => t.close());

describe("Laporan penjualan", () => {
  it("menjumlahkan transaksi sah; yang dibatalkan ditampilkan terpisah", async () => {
    const report = ok(await admin.get(`/reports/sales?${JUNE}`));
    expect(report.sales_scope).toBe("ALL");
    expect(report.summary).toMatchObject({
      transaction_count: 5,
      subtotal: 15_000 + 15_000 + 6_000 + 6_000,
      discount_total: 1_000,
      consultation_fee: 50_000,
      grand_total: 91_000,
      voided_count: 1,
      voided_total: 6_000,
    });
    expect(report.rows).toHaveLength(30);
    expect(report.rows[9]).toMatchObject({ date: "2026-06-10", transaction_count: 2, grand_total: 15_000 });
    for (const key of ["transaction_count", "subtotal", "discount_total", "consultation_fee", "grand_total", "voided_total"]) {
      expect(total(report.rows, key)).toBe(report.summary[key]);
    }
  });

  it("menghitung uang per metode setelah kembalian, sehingga jumlahnya sama dengan penjualan", async () => {
    const { summary } = ok(await admin.get(`/reports/sales?${JUNE}`));
    expect(Object.fromEntries(summary.payments.map((row: any) => [row.method, row.amount]))).toEqual({
      CASH: 1_500 + 13_500 + 2_000 + 6_000,
      DEBIT: 3_000,
      QRIS: 65_000,
    });
    expect(total(summary.payments, "amount")).toBe(summary.grand_total);
  });

  it("per obat berjumlah sama dengan subtotal, per kasir sama dengan grand total", async () => {
    const byMedicine = ok(await admin.get(`/reports/sales?${JUNE}&groupBy=medicine`));
    expect(total(byMedicine.rows, "revenue")).toBe(byMedicine.summary.subtotal);
    expect(byMedicine.rows.map((row: any) => [row.medicine_name, row.qty])).toEqual([
      ["Sirup Uji", 8],
      ["Paracetamol Uji", 12],
    ]);
    const byCashier = ok(await admin.get(`/reports/sales?${JUNE}&groupBy=cashier`));
    expect(byCashier.rows).toHaveLength(4);
    expect(total(byCashier.rows, "grand_total")).toBe(byCashier.summary.grand_total);
  });

  it("memakai batas hari WIB", async () => {
    t.setNow("2026-06-20T03:00:00Z");
    const before = ok(await admin.get("/reports/sales?dateFrom=2026-06-10&dateTo=2026-06-10")).summary;
    // 9 Juni 17.30 UTC = 10 Juni 00.30 WIB.
    t.setNow("2026-06-09T17:30:00Z");
    const late = await sell(admin, [{ medicineId: paracetamol.id, quantity: 1 }]);
    t.setNow("2026-06-20T03:00:00Z");
    const after = ok(await admin.get("/reports/sales?dateFrom=2026-06-10&dateTo=2026-06-10")).summary;
    expect(after.transaction_count).toBe(before.transaction_count + 1);
    ok(await admin.submit(`/sales/${late.id}/void`, { reason: "Kembalikan data uji" }));
  });

  it("membatasi kasir pada transaksinya sendiri", async () => {
    const report = ok(await cashier.get(`/reports/sales?${JUNE}&groupBy=cashier`));
    expect(report.sales_scope).toBe("OWN");
    expect(report.rows).toHaveLength(1);
    expect(report.summary.grand_total).toBe(13_500);
    // Meminta data kasir lain menghasilkan laporan kosong, bukan datanya.
    const peek = ok(await cashier.get(`/reports/sales?${JUNE}&cashierId=${otherCashier.userId}`));
    expect(peek.summary.transaction_count).toBe(0);
  });

  it("menolak rentang yang terbalik atau lebih dari setahun", async () => {
    expect((await admin.get("/reports/sales?dateFrom=2026-06-30&dateTo=2026-06-01")).status).toBe(422);
    expect((await admin.get("/reports/sales?dateFrom=2025-01-01&dateTo=2026-06-01")).status).toBe(422);
  });
});

describe("Laporan laba", () => {
  it("menghitung laba dari harga pokok saat terjual, terpisah dari biaya konsultasi", async () => {
    const report = ok(await admin.get(`/reports/profit?${JUNE}`));
    // Omzet 42.000 − diskon 1.000; pokok 12 × 1.000 + 8 × 2.000.
    expect(report.summary).toEqual({
      drug_revenue: 41_000,
      cost: 28_000,
      gross_profit: 13_000,
      margin_percent: 31.7,
      transaction_discount: 1_000,
      consultation_fee: 50_000,
    });
    expect(total(report.by_day, "gross_profit")).toBe(13_000);
    expect(total(report.by_medicine, "gross_profit") - report.summary.transaction_discount).toBe(13_000);
  });

  it("tidak berubah ketika harga pokok master diubah kemudian", async () => {
    ok(await admin.patch(`/medicines/${syrup.id}/pricing`, { purchaseCost: 9_000, markupMode: "NOMINAL", markupValue: 1_000 }));
    expect(ok(await admin.get(`/reports/profit?${JUNE}`)).summary.gross_profit).toBe(13_000);
  });

  it("tertutup untuk apoteker, kasir, dan dokter", async () => {
    for (const session of [pharmacist, cashier, doctor.session]) {
      expect((await session.get(`/reports/profit?${JUNE}`)).status).toBe(403);
    }
  });
});

describe("Laporan persediaan dan resep", () => {
  it("saldo awal + mutasi = saldo akhir = stok saat ini", async () => {
    t.setNow("2026-06-20T03:00:00Z");
    const report = ok(await pharmacist.get("/reports/inventory?dateFrom=2026-06-10&dateTo=2026-06-20"));
    expect(report.rows).toHaveLength(2);
    for (const row of report.rows) {
      expect(
        row.opening_qty + row.received_qty - row.sold_qty - row.dispensed_qty + row.adjusted_qty + row.reversed_qty,
      ).toBe(row.closing_qty);
      expect(row.closing_qty).toBe(await stockOf(admin, row.medicine_id));
    }
    const row = report.rows.find((entry: any) => entry.medicine_id === syrup.id);
    expect(row).toMatchObject({ opening_qty: 50, sold_qty: 3, dispensed_qty: 5, closing_qty: 42 });
    expect(report.valuation.sellable_value).toBe(
      (await batchesOf(admin, paracetamol.id))[0].remaining_qty * 1_000 + 42 * 2_000,
    );
  });

  it("dokter hanya melihat jumlah resepnya sendiri", async () => {
    expect(ok(await admin.get(`/reports/prescriptions?${JUNE}`)).summary).toMatchObject({ total: 1, partially_dispensed: 1 });
    expect(ok(await doctor.session.get(`/reports/prescriptions?${JUNE}`)).summary.total).toBe(1);
    const peek = ok(await otherDoctor.session.get(`/reports/prescriptions?${JUNE}&doctorId=${doctor.id}`));
    expect(peek.summary.total).toBe(0);
    expect((await cashier.get(`/reports/prescriptions?${JUNE}`)).status).toBe(403);
  });
});

describe("Ringkasan", () => {
  it("hanya memuat bagian yang boleh dilihat tiap role", async () => {
    t.setNow("2026-06-12T05:00:00Z");
    const keys = async (session: Session) => Object.keys(ok(await session.get("/dashboard/summary"))).sort();
    const base = ["date_from", "date_to", "range", "trend"];
    const everyone = [...base, "medicines", "patients"];
    expect(await keys(admin)).toEqual(
      [...everyone, "attention_prescriptions", "finance", "prescriptions", "recent_sales", "sales"].sort(),
    );
    expect(await keys(pharmacist)).toEqual(
      [...everyone, "attention_prescriptions", "prescriptions", "recent_sales", "sales"].sort(),
    );
    expect(await keys(cashier)).toEqual([...everyone, "recent_sales", "sales"].sort());
    expect(await keys(doctor.session)).toEqual([...everyone, "attention_prescriptions", "prescriptions"].sort());

    const forDoctor = JSON.stringify(ok(await doctor.session.get("/dashboard/summary")));
    expect(forDoctor).not.toMatch(/cost|profit|grand_total|revenue|expired_value/);
  });

  it("angkanya sama dengan laporan", async () => {
    const summary = ok(await admin.get("/dashboard/summary?range=30d"));
    const range = `dateFrom=${summary.date_from}&dateTo=${summary.date_to}`;
    const sales = ok(await admin.get(`/reports/sales?${range}`));
    const profit = ok(await admin.get(`/reports/profit?${range}`));
    expect(summary.sales.period).toMatchObject({ grand_total: sales.summary.grand_total, units: 20, dispensing_count: 1 });
    expect(summary.sales.today).toMatchObject({ transaction_count: 1, grand_total: 6_000, voided_count: 1 });
    expect(summary.finance.period).toEqual(profit.summary);
    expect(summary.trend).toHaveLength(30);
    expect(total(summary.trend, "grand_total")).toBe(sales.summary.grand_total);
    expect(summary.medicines).toEqual({ total: 2, available: 2, out_of_stock: 0, low_stock: 1, expiring: 0, expired: 0 });
    expect(summary.recent_sales[0]).toMatchObject({ status: "VOIDED" });
  });

  it("kasir hanya melihat penjualannya sendiri", async () => {
    const summary = ok(await cashier.get("/dashboard/summary"));
    expect(summary.sales).toMatchObject({ scope: "OWN", period: { grand_total: 13_500 } });
    expect(summary.recent_sales).toHaveLength(1);
    expect(summary.medicines).toEqual({ total: 2, available: 2, out_of_stock: 0, low_stock: 1 });
  });

  it("mengingatkan resep bulanan yang periodenya hampir berakhir, sampai ada lanjutannya", async () => {
    t.setNow("2026-07-05T03:00:00Z");
    const summary = ok(await doctor.session.get("/dashboard/summary"));
    expect(summary.attention_prescriptions).toMatchObject([{ patient_name: "Pasien Laporan", period_end: "2026-07-10" }]);
    expect(ok(await otherDoctor.session.get("/dashboard/summary")).attention_prescriptions).toEqual([]);

    const parent = summary.attention_prescriptions[0].id;
    const { next } = ok(await doctor.session.get(`/prescriptions/${parent}/continuation-suggestions`));
    expect(next.period_start).toBe("2026-07-11");
    const original = ok(await doctor.session.get(`/prescriptions/${parent}`));
    await createPrescription(doctor.session, {
      patientId: original.patient_id,
      prescriptionDate: "2026-07-05",
      repeatSchedule: "MONTHLY",
      periodStart: "2026-07-11",
      periodEnd: "2026-08-10",
      parentPrescriptionId: parent,
      items: [{ medicineId: syrup.id, quantityPrescribed: 10 }],
    });
    expect(ok(await doctor.session.get("/dashboard/summary")).attention_prescriptions).toEqual([]);
  });

  it("tren obat memuat unit terjual per hari", async () => {
    t.setNow("2026-06-12T05:00:00Z");
    const trend = ok(await admin.get("/dashboard/medicine-trend?range=7d"));
    expect(trend.dates).toHaveLength(7);
    const series = trend.series.find((entry: any) => entry.medicine_id === paracetamol.id);
    expect(series).toMatchObject({ total_units: 12, data: [0, 0, 0, 0, 10, 0, 2] });
    const one = ok(await admin.get(`/dashboard/medicine-trend?medicineId=${syrup.id}`));
    expect(one.series).toHaveLength(1);
    expect(one.available_medicines).toHaveLength(2);
    expect((await doctor.session.get("/dashboard/medicine-trend")).status).toBe(403);
  });
});

describe("Ekspor", () => {
  async function exportFile(session: Session, body: Record<string, unknown>) {
    const job = await session.post("/exports", body);
    expect(job.status).toBe(202);
    await t.app.deps.queue.idle();
    return ok(await session.get(`/exports/${job.body.data.id}`));
  }
  const june = { dateFrom: "2026-06-01", dateTo: "2026-06-30" };

  async function openWorkbook(session: Session, id: string) {
    const reply = await session.get(`/exports/${id}/download`);
    expect(reply.status).toBe(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(reply.raw as unknown as ArrayBuffer);
    return workbook;
  }
  const headers = (sheet: ExcelJS.Worksheet) => {
    const row = sheet.getColumn(1).values.findIndex((value) => value === "Waktu" || value === "Obat");
    return { row, names: (sheet.getRow(row).values as string[]).slice(1) };
  };

  it("menghasilkan berkas yang isinya sama dengan laporan, dengan checksum", async () => {
    t.setNow("2026-06-20T03:00:00Z");
    const job = await exportFile(admin, { type: "SALES", format: "XLSX", filters: june });
    expect(job).toMatchObject({
      status: "SUCCESS",
      row_count: 5,
      file_name: "laporan-penjualan_2026-06-01_2026-06-30.xlsx",
      error_message: null,
    });
    const reply = await admin.get(`/exports/${job.id}/download`);
    expect(createHash("sha256").update(reply.raw).digest("hex")).toBe(job.checksum_sha256);
    expect(reply.headers["content-disposition"]).toContain(job.file_name);

    const workbook = await openWorkbook(admin, job.id);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(["Transaksi", "Dibatalkan", "Ringkasan"]);
    const sheet = workbook.getWorksheet("Transaksi")!;
    const { row, names } = headers(sheet);
    expect(names).toContain("Laba obat");
    const totals = sheet.getRow(row + 6);
    expect(totals.getCell(names.indexOf("Total") + 1).result).toBe(91_000);
    expect(totals.getCell(names.indexOf("Laba obat") + 1).result).toBe(13_000);
  });

  it("menghilangkan kolom harga pokok dan laba bagi yang tidak berhak", async () => {
    const job = await exportFile(pharmacist, { type: "SALES", format: "XLSX", filters: june });
    const { names } = headers((await openWorkbook(pharmacist, job.id)).getWorksheet("Transaksi")!);
    expect(names).toContain("Subtotal obat");
    expect(names.join()).not.toMatch(/pokok|Laba/);
    expect((await pharmacist.post("/exports", { type: "PROFIT", format: "PDF" })).status).toBe(403);
    expect((await cashier.post("/exports", { type: "SALES", format: "CSV" })).status).toBe(403);
  });

  it("CSV menetralkan rumus dan tidak memuat NIK atau alamat", async () => {
    t.setNow("2026-06-21T03:00:00Z");
    const patient = await createPatient(admin, { name: "=cmd()", nik: "3201010101010001", address: "Jalan Rahasia 9" });
    ok(await admin.submit("/sales", cashSale([{ medicineId: paracetamol.id, quantity: 1 }], { patientId: patient.id })));
    const job = await exportFile(admin, { type: "SALES", format: "CSV", filters: { dateFrom: "2026-06-21", dateTo: "2026-06-21" } });
    const text = (await admin.get(`/exports/${job.id}/download`)).raw.toString("utf8");
    expect(text.startsWith("\uFEFFWaktu,No. struk,")).toBe(true);
    expect(text).toContain(",'=cmd(),");
    expect(text).not.toMatch(/3201010101010001|Jalan Rahasia/);
  });

  it("setiap jenis bisa dibuat dalam setiap format", async () => {
    t.setNow("2026-06-20T03:00:00Z");
    for (const type of ["SALES", "SALE_ITEMS", "PROFIT", "STOCK", "STOCK_MOVEMENTS", "PURCHASES", "PRESCRIPTIONS"]) {
      const jobs = await Promise.all(
        ["PDF", "XLSX", "CSV"].map((format) => admin.post("/exports", { type, format })),
      );
      await t.app.deps.queue.idle();
      for (const { body } of jobs) {
        expect(ok(await admin.get(`/exports/${body.data.id}`)), type).toMatchObject({ status: "SUCCESS" });
      }
    }
  });

  it("menyaring menurut struk, obat, supplier, dan jenis mutasi", async () => {
    const [sale] = ok(await admin.get(`/sales?cashierId=${cashier.userId}`));
    const rows = async (body: Record<string, unknown>) => (await exportFile(admin, { format: "CSV", ...body })).row_count;
    expect(await rows({ type: "SALES", filters: { ...june, receiptNo: sale.receipt_no } })).toBe(1);
    expect(await rows({ type: "SALE_ITEMS", filters: { ...june, medicineId: syrup.id } })).toBe(3);
    expect(await rows({ type: "STOCK_MOVEMENTS", filters: { ...june, movementType: "DISPENSE_OUT" } })).toBe(1);
    expect(await rows({ type: "PURCHASES", filters: { ...june, status: "POSTED" } })).toBe(2);
    expect(await rows({ type: "PRESCRIPTIONS", filters: { ...june, doctorId: otherDoctor.id } })).toBe(0);
    expect(await rows({ type: "STOCK", filters: { orderType: "REGULAR" } })).toBeGreaterThan(0);
    expect(await rows({ type: "STOCK", filters: { orderType: "NONE" } })).toBe(0);
    expect(await rows({ type: "STOCK", filters: { orderType: "OOT" } })).toBe(0);
    expect((await admin.post("/exports", { type: "STOCK", format: "CSV", filters: { receiptNo: "X" } })).status).toBe(422);
  });

  it("hanya bisa diunduh pembuatnya, selama masa simpan, dan selama izinnya berlaku", async () => {
    t.setNow("2026-06-20T03:00:00Z");
    const own = await t.as("PHARMACIST");
    const job = await exportFile(own, { type: "STOCK", format: "CSV" });
    expect((await admin.get(`/exports/${job.id}/download`)).status).toBe(404);
    expect((await admin.get(`/exports/${job.id}`)).status).toBe(404);
    expect((await own.get(`/exports/${job.id}/download`)).status).toBe(200);
    const log = await t.owner.query("select 1 from audit_logs where action = 'export.download' and entity_id = $1", [job.id]);
    expect(log.rowCount).toBe(1);

    t.advance(25 * 3_600_000);
    expect(ok(await own.get(`/exports/${job.id}`)).status).toBe("EXPIRED");
    expect((await own.get(`/exports/${job.id}/download`)).status).toBe(409);
    t.advance(-25 * 3_600_000);

    await t.owner.query("delete from user_roles where user_id = $1", [own.userId]);
    expect((await own.get(`/exports/${job.id}/download`)).status).toBe(403);
  });

  it("membersihkan berkas kedaluwarsa dan menandai pekerjaan yang terputus", async () => {
    const { db } = t.database;
    const folder = t.app.deps.config.EXPORT_DIR;
    expect(readdirSync(folder).length).toBeGreaterThan(0);
    await purgeExpiredExports(db, t.app.deps.config, new Date("2027-01-01T00:00:00Z"));
    expect(existsSync(folder) && readdirSync(folder)).toEqual([]);

    await t.owner.query("insert into export_jobs (requested_by, export_type, filters_json, format) values ($1, 'STOCK', '{}', 'CSV')", [admin.userId]);
    await failInterruptedExports(db, new Date());
    const [job] = ok(await admin.get("/exports?pageSize=1"));
    expect(job).toMatchObject({ status: "FAILED", error_message: expect.stringContaining("dimulai ulang") });
  });

  it("menolak data yang melebihi batas, bukan memotongnya diam-diam", async () => {
    const ctx = {
      db: t.database.db,
      today: "2026-06-20",
      actor: { userId: admin.userId, doctorId: null, permissions: new Set<Permission>(["sales.read", "reports.operational.read"]) },
    } as unknown as Context;
    const input = { type: "SALES", format: "CSV", filters: june } as const;
    await expect(collect(ctx, input, { rows: 2, hint: "Persempit." })).rejects.toThrow(/lebih dari 2 baris/);
  });
});
