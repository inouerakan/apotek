import { INK, MUTED } from "../../common/pdf.js";
import { field, letterhead, LOGO, RED, render, signature } from "../documents/document-pdf.js";
import type { OrderLetter } from "./order-letter.js";

const PAGE_WIDTH = { portrait: 595.28, landscape: 841.89 };
const MARGIN = 40;
const PADDING = 5;
const RULE = 0.6;

const NO_LINES = {
  hLineWidth: () => 0,
  vLineWidth: () => 0,
  paddingLeft: () => 0,
  paddingRight: () => 0,
  paddingTop: () => 0,
  paddingBottom: () => 0,
};

const block = ({ heading, fields }: OrderLetter["parties"][number]) => ({
  stack: [{ text: heading, margin: [0, 0, 0, 2] }, ...fields.map(([name, value]) => field(name, value))],
});

function definition(letter: OrderLetter) {
  const inner = PAGE_WIDTH[letter.orientation] - 2 * MARGIN;
  const { columns, rows } = letter;
  const rules = (RULE * (columns.length + 1)) / columns.length;
  const widths = columns.map((column) => (inner * column.width) / 100 - 2 * PADDING - rules);
  /**
   * Setiap baris adalah tabel satu baris dengan lebar kolom yang sama. Dengan begitu baris terakhir bisa disatukan
   * dengan tanda tangan, sehingga tanda tangan tidak pernah berada di halaman tanpa daftar obat.
   */
  const line = (cells: object[], isHeader = false) => ({
    table: { widths, body: [cells] },
    layout: {
      hLineWidth: (index: number) => (index === 0 && !isHeader ? 0 : RULE),
      vLineWidth: () => RULE,
      paddingLeft: () => PADDING,
      paddingRight: () => PADDING,
      paddingTop: () => 4,
      paddingBottom: () => 4,
    },
  });
  const lines = rows.map((row) =>
    line(
      row.map(({ text, note }, index) => ({
        alignment: columns[index]!.align,
        stack: [{ text }, ...(note ? [{ text: note, color: MUTED, fontSize: 8.5 }] : [])],
      })),
    ),
  );
  const { role, name, license } = letter.signature;
  const closing = {
    margin: [0, 12, 0, 0],
    stack: [
      ...(letter.notes ? [{ text: [{ text: "Catatan: ", bold: true }, letter.notes], margin: [0, 0, 0, 8] }] : []),
      {
        columns: [
          letter.purpose ? block(letter.purpose) : { text: "" },
          { width: 200, stack: [{ text: letter.place_date, alignment: "center", margin: [0, 0, 0, 2] }, { ...signature(role ?? "", name, license), width: 200 }] },
        ],
        columnGap: 24,
      },
    ],
  };
  const revision = letter.revision > 0 ? ` · Revisi ${letter.revision}` : "";
  return {
    pageSize: "A4",
    pageOrientation: letter.orientation,
    pageMargins: [MARGIN, 32, MARGIN, 40],
    info: { title: `${letter.title} ${letter.order_no}`, author: letter.pharmacy.pharmacy_name },
    images: { logo: LOGO },
    defaultStyle: { font: "Roboto", fontSize: 9.5, color: INK },
    ...(letter.watermark ? { watermark: { text: letter.watermark, color: RED, opacity: 0.18, bold: true } } : {}),
    footer: (page: number, pages: number) => ({
      columns: [
        { text: `${letter.title} · ${letter.order_no}${revision}` },
        { text: `Halaman ${page} dari ${pages}`, alignment: "right" },
      ],
      color: MUTED,
      fontSize: 8,
      margin: [MARGIN, 10, MARGIN, 0],
    }),
    content: [
      letterhead(letter.pharmacy),
      { canvas: [{ type: "line", x1: 0, y1: 0, x2: inner, y2: 0, lineWidth: 1.4 }], margin: [0, 6, 0, 8] },
      ...(letter.order_type === "REGULAR"
        ? [
            {
              columns: [
                block(letter.parties[0]!),
                { text: `No : ${letter.order_no}${revision}`, alignment: "right", width: 160, margin: [0, 12, 0, 0] },
              ],
              columnGap: 24,
              margin: [0, 6, 0, 10],
            },
            { text: letter.title.toUpperCase(), bold: true, fontSize: 12.5, characterSpacing: 1, alignment: "center", decoration: "underline", margin: [0, 0, 0, 8] },
            ...(letter.note ? [{ text: letter.note, color: RED, fontSize: 8.5, alignment: "center", margin: [0, 0, 0, 6] }] : []),
          ]
        : [
            { text: letter.title.toUpperCase(), bold: true, fontSize: 12, characterSpacing: 0.8, alignment: "center", decoration: "underline" },
            { text: `Nomor : ${letter.order_no}${revision}`, alignment: "center", margin: [0, 2, 0, 0] },
            ...(letter.note ? [{ text: letter.note, color: RED, fontSize: 8.5, alignment: "center", margin: [0, 2, 0, 0] }] : []),
            { columns: letter.parties.map(block), columnGap: 24, margin: [0, 10, 0, 8] },
            ...(letter.intro ? [{ text: letter.intro, margin: [0, 0, 0, 4] }] : []),
          ]),
      {
        table: {
          headerRows: 1,
          keepWithHeaderRows: 1,
          dontBreakRows: true,
          widths: ["*"],
          body: [
            [line(columns.map(({ label, align }) => ({ text: label, bold: true, alignment: align })), true)],
            ...lines.map((row, index) => [index === lines.length - 1 ? { stack: [row, closing] } : row]),
          ],
        },
        layout: NO_LINES,
      },
    ],
  };
}

export async function orderLetterPdf(letter: OrderLetter) {
  const revision = letter.revision > 0 ? `-revisi-${letter.revision}` : "";
  return {
    fileName: `surat-pesanan-${letter.order_type.toLowerCase()}-${letter.order_no}${revision}.pdf`,
    content: await render(definition(letter)),
  };
}
