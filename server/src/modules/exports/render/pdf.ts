import { writeFile } from "node:fs/promises";
import pdfmake from "pdfmake";
import roboto from "pdfmake/fonts/Roboto.js";
import type { Cell, CellKind, Column, Report, Table } from "./report.ts";

const number = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });
const percent = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dateTime = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const NUMERIC: readonly CellKind[] = ["qty", "money", "percent", "int"];

export function pdfText(cell: Cell, kind: CellKind): string {
  if (cell === null) return "";
  if (kind === "date") return String(cell).split("-").reverse().join("/");
  if (kind === "datetime") return dateTime.format(new Date(cell)).replace(",", "");
  if (kind === "percent") return `${percent.format(Number(cell))}%`;
  return typeof cell === "number" ? number.format(cell) : cell;
}

const MARGIN = 28;
const PAGE_WIDTH = 841.89 - 2 * MARGIN;
const PADDING = 3;
const FONT_SIZE = 7.5;
const MIN_FONT_SIZE = 5.5;
/** Lebar karakter Roboto Medium dalam em, dilebihkan sedikit; huruf lain memakai nilai bawaan. */
const CHAR_WIDTH = new Map(
  Object.entries({ " ": 0.26, ".": 0.29, ",": 0.26, ":": 0.29, "/": 0.42, "-": 0.36, "'": 0.2, i: 0.27, j: 0.27, l: 0.27, I: 0.31, f: 0.37, t: 0.36, r: 0.38, m: 0.9, w: 0.78, M: 0.9, W: 0.92, "%": 0.76, "@": 0.92 }),
);
const textWidth = (text: string) => {
  let width = 0;
  for (const char of text) width += CHAR_WIDTH.get(char) ?? (char >= "A" && char <= "Z" ? 0.69 : 0.59);
  return width;
};
/** Kata yang lebih lebar dari ini boleh terpotong supaya kolom lain tetap terbaca. */
const MAX_WORD = 17;
/** Lebar relatif kolom dinyatakan dalam jumlah karakter rata-rata. */
const EM_PER_CHAR = 0.55;

/**
 * Lebar kolom (tanpa padding) dan ukuran huruf. Angka, tanggal, dan nomor dokumen tidak pernah terpotong ke
 * baris berikutnya; sisa ruang dibagi ke kolom teks. Tabel yang terlalu lebar diperkecil hurufnya.
 */
export function fitColumns(columns: readonly Column[], texts: readonly (readonly string[])[]) {
  const widest = columns.map((column, index) => {
    let width = 0;
    texts.forEach((row, rowIndex) => {
      const text = row[index]!;
      const isBreakable = column.kind === "text" || rowIndex === 0;
      for (const piece of isBreakable ? text.split(/\s+/) : [text]) width = Math.max(width, textWidth(piece));
    });
    return Math.min(width, MAX_WORD);
  });
  const padding = 2 * PADDING * columns.length;
  const total = widest.reduce((sum, width) => sum + width, 0);
  const fontSize = Math.max(MIN_FONT_SIZE, Math.min(FONT_SIZE, (PAGE_WIDTH - padding) / total));

  const needed = widest.map((width) => width * fontSize);
  const wanted = columns.map((column, index) => Math.max(0, column.width * EM_PER_CHAR * fontSize - needed[index]!));
  const free = Math.max(0, PAGE_WIDTH - padding - needed.reduce((sum, width) => sum + width, 0));
  const totalWanted = wanted.reduce((sum, width) => sum + width, 0);
  const share = totalWanted > free ? free / totalWanted : 1;
  const leftover = free - totalWanted * share;
  const units = columns.reduce((sum, column) => sum + column.width, 0);
  return {
    fontSize,
    widths: columns.map(
      (column, index) => needed[index]! + wanted[index]! * share + (leftover * column.width) / units,
    ),
  };
}

function tableContent({ name, columns, rows, totals }: Table, isFirst: boolean): object[] {
  const heading = { text: name, style: "section", margin: [0, isFirst ? 6 : 14, 0, 4] };
  if (rows.length === 0) {
    return [heading, { text: "Tidak ada data pada periode dan saringan ini.", color: "#5C5C61" }];
  }
  const texts = [
    columns.map((column) => column.header),
    ...rows.map((row) => row.map((cell, index) => pdfText(cell, columns[index]!.kind))),
  ];
  if (totals) {
    // Teks di baris ini hanya label "Total", apa pun jenis kolomnya.
    texts.push(totals.map((cell, index) => (typeof cell === "string" ? cell : pdfText(cell, columns[index]!.kind))));
  }
  const alignment = columns.map((column) => (NUMERIC.includes(column.kind) ? "right" : "left"));
  const isBold = (index: number) => index === 0 || (totals !== null && index === texts.length - 1);
  const { fontSize, widths } = fitColumns(columns, texts);
  return [
    heading,
    {
      fontSize,
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths,
        body: texts.map((row, rowIndex) =>
          row.map((text, index) => ({ text, alignment: alignment[index], bold: isBold(rowIndex) })),
        ),
      },
      layout: "report",
    },
  ];
}

const fontFiles = new Set<string>(Object.values(roboto.Roboto));

export async function renderPdf(report: Report, path: string) {
  pdfmake.setFonts(roboto);
  // Dokumen hanya berisi teks: tidak ada alasan membuka URL atau berkas selain fon.
  pdfmake.setUrlAccessPolicy(() => false);
  pdfmake.setLocalAccessPolicy((file) => fontFiles.has(file));
  pdfmake.setTableLayouts({
    report: {
      hLineWidth: (index: number, node: { table: { body: unknown[] } }) =>
        index <= 1 || index === node.table.body.length ? 0.8 : 0.3,
      vLineWidth: () => 0,
      hLineColor: () => "#C9C9CC",
      paddingLeft: () => PADDING,
      paddingRight: () => PADDING,
      paddingTop: () => 2.5,
      paddingBottom: () => 2.5,
      fillColor: (row: number) => (row === 0 ? "#F1F1F1" : null),
    },
  });

  const generated = `Dibuat ${dateTime.format(new Date(report.generatedAt)).replace(",", "")} WIB oleh ${report.generatedBy}`;
  const document = pdfmake.createPdf({
    pageSize: "A4",
    pageOrientation: "landscape",
    pageMargins: [MARGIN, 46, MARGIN, 34],
    info: { title: report.title, author: report.pharmacy },
    defaultStyle: { font: "Roboto", fontSize: FONT_SIZE, color: "#141416" },
    styles: { section: { bold: true, fontSize: 9.5 } },
    header: {
      margin: [MARGIN, 20, MARGIN, 0],
      columns: [
        { text: report.pharmacy, bold: true, fontSize: 9 },
        { text: report.title, alignment: "right", fontSize: 9, color: "#5C5C61" },
      ],
    },
    footer: (page: number, pages: number) => ({
      margin: [MARGIN, 8, MARGIN, 0],
      columns: [
        { text: generated, color: "#5C5C61" },
        { text: `Halaman ${page} dari ${pages}`, alignment: "right", color: "#5C5C61" },
      ],
    }),
    content: [
      { text: report.title, bold: true, fontSize: 14 },
      ...report.subtitle.map((text) => ({ text, fontSize: 8.5, color: "#5C5C61", margin: [0, 2, 0, 0] })),
      ...report.tables.flatMap((table, index) => tableContent(table, index === 0)),
    ],
  });
  await writeFile(path, await document.getBuffer());
}
