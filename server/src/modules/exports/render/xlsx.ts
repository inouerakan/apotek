import ExcelJS from "exceljs";
import type { Cell, CellKind, Report, Table } from "./report.ts";

const NUMBER_FORMAT: Record<CellKind, string | undefined> = {
  text: undefined,
  date: "dd/mm/yyyy",
  datetime: "dd/mm/yyyy hh:mm",
  qty: "#,##0.###",
  money: '"Rp"#,##0',
  percent: "0.0%",
  int: "#,##0",
};

const WIB_OFFSET_MS = 7 * 3_600_000;

/** Excel tidak mengenal zona waktu: jam WIB disimpan apa adanya. */
function cellValue(cell: Cell, kind: CellKind): string | number | Date | null {
  if (cell === null) return null;
  if (kind === "date") return new Date(`${cell}T00:00:00Z`);
  if (kind === "datetime") return new Date(Date.parse(String(cell)) + WIB_OFFSET_MS);
  if (kind === "percent") return Number(cell) / 100;
  return cell;
}

const wibText = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "long", timeStyle: "short" });

function writeTable(workbook: ExcelJS.stream.xlsx.WorkbookWriter, report: Report, table: Table) {
  const heading = [report.pharmacy, `${report.title} — ${table.name}`, ...report.subtitle];
  heading.push(`Dibuat ${wibText.format(new Date(report.generatedAt))} WIB oleh ${report.generatedBy}`);
  const headerRow = heading.length + 2;
  const lastColumn = table.columns.length;

  const sheet = workbook.addWorksheet(table.name, {
    views: [{ state: "frozen", ySplit: headerRow }],
    pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  sheet.columns = table.columns.map(({ width, kind }) => ({
    width: Math.max(kind === "datetime" ? 17 : 11, width + 2),
    style: NUMBER_FORMAT[kind] ? { numFmt: NUMBER_FORMAT[kind] } : {},
  }));
  sheet.autoFilter = {
    from: { row: headerRow, column: 1 },
    to: { row: headerRow + table.rows.length, column: lastColumn },
  };

  heading.forEach((text, index) => {
    const cell = sheet.getCell(index + 1, 1);
    cell.numFmt = "@";
    cell.value = text;
    if (index < 2) cell.font = { bold: true, size: index === 0 ? 13 : 12 };
  });
  table.columns.forEach((column, index) => {
    const cell = sheet.getCell(headerRow, index + 1);
    cell.value = column.header;
    cell.numFmt = "@";
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF18181A" } };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  sheet.getRow(headerRow).commit();

  for (const row of table.rows) {
    sheet.addRow(row.map((cell, index) => cellValue(cell, table.columns[index]!.kind))).commit();
  }
  if (table.totals) {
    const first = headerRow + 1;
    const last = headerRow + Math.max(1, table.rows.length);
    const row = sheet.addRow(
      table.totals.map((total, index) => {
        if (typeof total !== "number") return total;
        // SUBTOTAL membuat angka total mengikuti saringan yang dipilih pembaca.
        const letter = sheet.getColumn(index + 1).letter;
        return { formula: `SUBTOTAL(109,${letter}${first}:${letter}${last})`, result: total };
      }),
    );
    row.eachCell((cell) => {
      cell.font = { bold: true };
      cell.border = { top: { style: "thin" } };
    });
    row.commit();
  }
  sheet.commit();
}

export async function renderXlsx(report: Report, path: string) {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: path, useStyles: true });
  workbook.creator = report.pharmacy;
  workbook.created = new Date(report.generatedAt);
  for (const table of report.tables) writeTable(workbook, report, table);
  await workbook.commit();
}
