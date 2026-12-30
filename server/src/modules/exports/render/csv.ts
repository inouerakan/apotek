import { writeFile } from "node:fs/promises";
import type { Cell, CellKind, Report } from "./report.ts";

const wibDateTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Jakarta",
  dateStyle: "short",
  timeStyle: "medium",
});

/** Teks yang diawali karakter ini dijalankan sebagai rumus oleh aplikasi spreadsheet. */
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(cell: Cell, kind: CellKind): string {
  if (cell === null) return "";
  if (typeof cell === "number") return String(cell);
  if (kind === "date") return cell;
  if (kind === "datetime") return wibDateTime.format(new Date(cell));
  const safe = FORMULA_START.test(cell) ? `'${cell}` : cell;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** CSV hanya memuat tabel pertama, tanpa judul dan total, supaya bisa dibaca program lain. */
export function toCsv({ tables }: Report): string {
  const { columns, rows } = tables[0]!;
  const lines = [
    columns.map((column) => csvCell(column.header, "text")),
    ...rows.map((row) => row.map((cell, index) => csvCell(cell, columns[index]!.kind))),
  ];
  // BOM membuat Excel membaca berkas ini sebagai UTF-8.
  return `\uFEFF${lines.map((line) => line.join(",")).join("\r\n")}\r\n`;
}

export const renderCsv = (report: Report, path: string) => writeFile(path, toCsv(report), "utf8");
