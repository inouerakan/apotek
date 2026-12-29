import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { csvCell, toCsv } from "../../src/modules/exports/render/csv.js";
import { fitColumns, pdfText } from "../../src/modules/exports/render/pdf.js";
import type { Report } from "../../src/modules/exports/render/report.js";
import { renderToFile } from "../../src/modules/exports/render.js";

const report: Report = {
  pharmacy: "Apotek Uji",
  title: "Laporan Penjualan",
  subtitle: ["Periode 01/06/2026 – 30/06/2026"],
  generatedAt: "2026-06-30T17:30:00.000Z",
  generatedBy: "Petugas Uji",
  tables: [
    {
      name: "Transaksi",
      columns: [
        { header: "Waktu", kind: "datetime", width: 15 },
        { header: "Tanggal", kind: "date", width: 11 },
        { header: "Pasien", kind: "text", width: 20 },
        { header: "Jumlah", kind: "qty", width: 9 },
        { header: "Total", kind: "money", width: 12 },
        { header: "Margin", kind: "percent", width: 9 },
      ],
      rows: [
        ["2026-06-15T17:05:09.000Z", "2026-06-16", '=HYPERLINK("http://jahat")', 1.5, 12500, 33.3],
        ["2026-06-16T03:00:00.000Z", "2026-06-16", 'Uji "Kutip", Koma', 2, -500, null],
      ],
      totals: ["Total", null, null, null, 12000, null],
    },
    {
      name: "Dibatalkan",
      columns: [{ header: "No. struk", kind: "text", width: 15 }],
      rows: [],
      totals: null,
    },
  ],
};

describe("CSV", () => {
  it("menetralkan teks yang akan dijalankan spreadsheet sebagai rumus", () => {
    for (const text of ["=1+1", "+62812", "-5", "@SUM(A1)", "\tx", "\rx"]) {
      expect(csvCell(text, "text").replace(/^"/, "").startsWith("'")).toBe(true);
    }
    expect(csvCell("Paracetamol", "text")).toBe("Paracetamol");
    // Angka negatif tetap angka, bukan teks.
    expect(csvCell(-500, "money")).toBe("-500");
  });

  it("memakai BOM, CRLF, dan kutip ganda, dengan waktu WIB", () => {
    expect(toCsv(report)).toBe(
      "\uFEFFWaktu,Tanggal,Pasien,Jumlah,Total,Margin\r\n" +
        '2026-06-16 00:05:09,2026-06-16,"\'=HYPERLINK(""http://jahat"")",1.5,12500,33.3\r\n' +
        '2026-06-16 10:00:00,2026-06-16,"Uji ""Kutip"", Koma",2,-500,\r\n',
    );
  });
});

describe("Teks PDF", () => {
  it("memakai format Indonesia", () => {
    expect(pdfText("2026-06-16", "date")).toBe("16/06/2026");
    expect(pdfText("2026-06-15T17:05:09.000Z", "datetime")).toBe("16/06/2026 00.05");
    expect(pdfText(1_250_000, "money")).toBe("1.250.000");
    expect(pdfText(1.5, "qty")).toBe("1,5");
    expect(pdfText(33.3, "percent")).toBe("33,3%");
    expect(pdfText(null, "money")).toBe("");
  });
});

describe("Lebar kolom PDF", () => {
  const PAGE = 841.89 - 56;
  const outer = (widths: number[]) => widths.reduce((sum, width) => sum + width + 6, 0);

  it("memenuhi lebar halaman dan memuat angka terpanjang", () => {
    const columns = [
      { header: "Obat", kind: "text", width: 30 },
      { header: "Total", kind: "money", width: 5 },
    ] as const;
    const { widths, fontSize } = fitColumns(columns, [["Obat", "Total"], ["Paracetamol 500 mg", "1.250.000.000"]]);
    expect(outer(widths)).toBeCloseTo(PAGE);
    expect(fontSize).toBe(7.5);
    // Sepuluh angka Roboto Medium (0,57 em) dan tiga titik (0,28 em).
    expect(widths[1]).toBeGreaterThanOrEqual((10 * 0.57 + 3 * 0.28) * fontSize);
  });

  it("mengecilkan huruf bila kolomnya terlalu banyak, bukan melewati kertas", () => {
    const columns = Array.from({ length: 20 }, () => ({ header: "Total", kind: "money" as const, width: 12 }));
    const { widths, fontSize } = fitColumns(columns, [columns.map(() => "Total"), columns.map(() => "100.000.000")]);
    expect(outer(widths)).toBeCloseTo(PAGE);
    expect(fontSize).toBeLessThan(7.5);
    expect(widths[0]).toBeGreaterThanOrEqual((9 * 0.57 + 2 * 0.28) * fontSize);
  });
});

describe("Worker", () => {
  let folder: string;
  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), "apotek-render-"));
  });
  afterAll(() => rmSync(folder, { recursive: true, force: true }));

  it("menulis XLSX yang bisa dibaca kembali, dengan tanggal dan angka asli", async () => {
    const path = join(folder, "a.xlsx");
    const result = await renderToFile({ format: "XLSX", report, path });
    expect(result.sizeBytes).toBe(readFileSync(path).length);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(path);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(["Transaksi", "Dibatalkan"]);
    const sheet = workbook.getWorksheet("Transaksi")!;
    const header = sheet.getColumn(1).values.indexOf("Waktu");
    expect(sheet.views[0]).toMatchObject({ state: "frozen", ySplit: header });
    expect(sheet.autoFilter).toBeTruthy();
    const first = sheet.getRow(header + 1);
    expect(first.getCell(1).value).toEqual(new Date("2026-06-16T00:05:09.000Z"));
    // Teks berawalan "=" tersimpan sebagai teks, bukan rumus.
    expect(first.getCell(3).value).toBe('=HYPERLINK("http://jahat")');
    expect(first.getCell(3).formula).toBeUndefined();
    expect(first.getCell(5).value).toBe(12500);
    expect(first.getCell(6).value).toBeCloseTo(0.333);
    const total = sheet.getRow(header + 3).getCell(5);
    expect(total.result).toBe(12000);
    expect(total.formula).toBe(`SUBTOTAL(109,E${header + 1}:E${header + 2})`);
  });

  it("menulis PDF dan CSV dengan checksum berkasnya", async () => {
    const pdf = await renderToFile({ format: "PDF", report, path: join(folder, "a.pdf") });
    expect(readFileSync(join(folder, "a.pdf")).subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.sha256).toMatch(/^[0-9a-f]{64}$/);
    await renderToFile({ format: "CSV", report, path: join(folder, "a.csv") });
    expect(readFileSync(join(folder, "a.csv"), "utf8")).toBe(toCsv(report));
  });
});
