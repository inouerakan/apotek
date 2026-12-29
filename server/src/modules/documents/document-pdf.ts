import { readFileSync } from "node:fs";
import { TIMEZONE } from "../../common/dates.js";
import { INK, MUTED, pdfmake } from "../../common/pdf.js";
import type { apographData } from "../dispensing/dispensing.service.js";
import { label, PAYMENT_METHOD } from "../exports/labels.js";
import type { printData } from "../prescriptions/prescriptions.service.js";
import type { receiptData } from "../sales/sales.service.js";

/**
 * PDF untuk struk, salinan resep, dan surat resep. Isinya sama dengan dokumen di layar
 * (src/components/documents); dipakai untuk menyimpan dan membagikan, terutama di Android yang tidak bisa mencetak
 * langsung dari aplikasi.
 */
type Receipt = Awaited<ReturnType<typeof receiptData>>;
type Apograph = Awaited<ReturnType<typeof apographData>>;
type Prescription = Awaited<ReturnType<typeof printData>>;
type Pharmacy = Receipt["pharmacy"];

export const RED = "#B91C1C";
const LINE = "#CFCFCF";
export const LOGO = `data:image/jpeg;base64,${readFileSync(new URL("../../../assets/logo.jpg", import.meta.url), "base64")}`;

const mm = (value: number) => (value * 72) / 25.4;
const number = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });
const day = new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const instant = new Intl.DateTimeFormat("id-ID", { timeZone: TIMEZONE, day: "numeric", month: "short", year: "numeric" });
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" });

const dateText = (date: string | null) => (date ? day.format(new Date(`${date}T00:00:00Z`)) : "-");
const timeText = (value: string | Date | null) => {
  if (!value) return "-";
  const date = new Date(value);
  return `${instant.format(date)} ${clock.format(date)} WIB`;
};
const qtyText = (qty: number, unit: string) => `${number.format(qty)} ${unit}`;
const joined = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ");
const reprintText = (data: { previous_prints: number; printed_at: Date }) =>
  data.previous_prints > 0 ? `Cetak ulang ke-${data.previous_prints} · ${timeText(data.printed_at)}` : "";

/* ---------- Dokumen A4 ---------- */

export const field = (name: string, value: string | null) => ({
  columns: [
    { text: name, width: 64, color: MUTED },
    { text: value || "-", bold: true },
  ],
  margin: [0, 1.5, 0, 1.5],
});

type Letterhead = Pick<Pharmacy, "pharmacy_name" | "address" | "phone" | "sia_no" | "pharmacist_name" | "sipa_no">;

export function letterhead(pharmacy: Letterhead) {
  return {
    columns: [
      { image: "logo", width: 42, height: 42 },
      {
        stack: [
          { text: pharmacy.pharmacy_name.toUpperCase(), bold: true, fontSize: 15 },
          { text: joined(pharmacy.address, pharmacy.phone && `Telp. ${pharmacy.phone}`), color: MUTED },
          { text: joined(pharmacy.sia_no && `SIA ${pharmacy.sia_no}`), color: MUTED, fontSize: 8.5 },
          {
            text: joined(pharmacy.pharmacist_name && `Apoteker: ${pharmacy.pharmacist_name}`, pharmacy.sipa_no && `SIPA ${pharmacy.sipa_no}`),
            color: MUTED,
            fontSize: 8.5,
          },
        ],
      },
    ],
    columnGap: 12,
  };
}

interface Letter {
  pharmacy: Pharmacy;
  title: string;
  subtitle?: string;
  isVoided: boolean;
  reprint: string;
  identity: [name: string, value: string | null][];
  rows: object[];
  closing: object[];
}

function letter({ pharmacy, title, subtitle, isVoided, reprint, identity, rows, closing }: Letter) {
  const half = Math.ceil(identity.length / 2);
  const columnOf = (fields: Letter["identity"]) => ({ stack: fields.map(([name, value]) => field(name, value)) });
  const heading = [
    letterhead(pharmacy),
    { canvas: [{ type: "line", x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 1.4 }], margin: [0, 6, 0, 8] },
    { text: title.toUpperCase() + (isVoided ? " (DIBATALKAN)" : ""), bold: true, fontSize: 12.5, characterSpacing: 1, alignment: "center" },
    ...(subtitle ? [{ text: subtitle, color: MUTED, fontSize: 8.5, alignment: "center" }] : []),
    ...(reprint ? [{ text: reprint, color: "#A85010", fontSize: 8.5, alignment: "center" }] : []),
    { columns: [columnOf(identity.slice(0, half)), columnOf(identity.slice(half))], columnGap: 20, margin: [0, 10, 0, 6] },
  ];
  // Tanda tangan satu baris dengan item terakhir, supaya tidak pernah berdiri sendiri di halaman kosong.
  const signed = rows.map((row, index) => [index === rows.length - 1 ? { stack: [row, { stack: closing, margin: [0, 18, 0, 0] }] } : row]);
  return {
    pageSize: "A4",
    pageMargins: [40, 36, 40, 40],
    info: { title, author: pharmacy.pharmacy_name },
    images: { logo: LOGO },
    defaultStyle: { font: "Roboto", fontSize: 9.5, color: INK },
    ...(isVoided ? { watermark: { text: "DIBATALKAN", color: RED, opacity: 0.18, bold: true } } : {}),
    footer: (page: number, pages: number) =>
      pages > 1 ? { text: `Halaman ${page} dari ${pages}`, alignment: "right", color: MUTED, fontSize: 8, margin: [40, 8, 40, 0] } : "",
    content: [
      {
        // Kop berada di baris judul tabel, sehingga berulang di setiap halaman; satu obat tidak pernah terpotong.
        table: { headerRows: 1, dontBreakRows: true, widths: ["*"], body: [[{ stack: heading }], ...signed] },
        layout: {
          hLineWidth: (index: number) => (index === 0 || index > rows.length ? 0 : 0.6),
          vLineWidth: () => 0,
          hLineColor: () => LINE,
          paddingLeft: () => 0,
          paddingRight: () => 0,
          paddingTop: () => 6,
          paddingBottom: () => 6,
        },
      },
    ],
  };
}

const recipe = (name: string, quantity: string, instruction: string | null, detail?: object) => ({
  columns: [
    { text: "R/", width: 22, bold: true, italics: true, fontSize: 13 },
    {
      stack: [
        { columns: [{ text: name, bold: true, fontSize: 11 }, { text: `No. ${quantity}`, width: "auto", noWrap: true }], columnGap: 8 },
        ...(instruction ? [{ text: [{ text: "S  ", italics: true, bold: true }, instruction], margin: [0, 2, 0, 0] }] : []),
        ...(detail ? [detail] : []),
      ],
    },
  ],
});

export const signature = (role: string, name: string | null, license: string | null) => ({
  width: 180,
  alignment: "center",
  stack: [
    { text: role, color: MUTED },
    { canvas: [{ type: "line", x1: 0, y1: 48, x2: 180, y2: 48, lineWidth: 0.6, lineColor: MUTED, dash: { length: 2 } }] },
    { text: name || " ", bold: true, margin: [0, 3, 0, 0] },
    ...(license ? [{ text: license, color: MUTED, fontSize: 8.5 }] : []),
  ],
});

const schedule = (data: { repeat_schedule: string; period_start: string | null; period_end: string | null }) =>
  data.repeat_schedule === "MONTHLY" ? `Bulanan, ${dateText(data.period_start)} s.d. ${dateText(data.period_end)}` : "Sekali";

function prescriptionLetter({ prescription, patient, doctor, pharmacy, ...print }: Prescription) {
  const gender = patient.gender === "MALE" ? "Laki-laki" : patient.gender === "FEMALE" ? "Perempuan" : "";
  return letter({
    pharmacy,
    title: "Surat Resep",
    isVoided: prescription.status === "CANCELLED",
    reprint: reprintText(print),
    identity: [
      ["No. Resep", prescription.prescription_no],
      ["Tanggal", dateText(prescription.prescription_date)],
      ["Jadwal", schedule(prescription)],
      ...(prescription.valid_until ? ([["Berlaku s.d.", dateText(prescription.valid_until)]] as Letter["identity"]) : []),
      ["Pasien", patient.name],
      ["No. RM", patient.medical_record_no],
      ["Lahir", joined(patient.birth_date && dateText(patient.birth_date), gender)],
    ],
    rows: prescription.items.map((item) =>
      recipe(
        item.medicine_name,
        qtyText(item.quantity_prescribed, item.unit),
        item.dosage_instruction,
        item.notes ? { text: item.notes, color: MUTED, margin: [0, 2, 0, 0] } : undefined,
      ),
    ),
    closing: [
      ...(prescription.notes ? [{ text: [{ text: "Catatan: ", bold: true }, prescription.notes], margin: [0, 0, 0, 12] }] : []),
      { columns: [{ text: "" }, signature("Dokter", doctor.name, doctor.license_no && `SIP ${doctor.license_no}`)] },
    ],
  });
}

/** "det orig" bila seluruhnya sudah diserahkan, "det x · nedet y" bila sebagian, "nedet" bila belum sama sekali. */
export function notation(item: { unit: string; quantity_dispensed_total: number; quantity_remaining: number }) {
  if (item.quantity_dispensed_total === 0) return "nedet";
  if (item.quantity_remaining === 0) return "det orig";
  return `det ${qtyText(item.quantity_dispensed_total, item.unit)} · nedet ${qtyText(item.quantity_remaining, item.unit)}`;
}

function apographLetter(data: Apograph) {
  const { pharmacy } = data;
  return letter({
    pharmacy,
    title: "Salinan Resep",
    subtitle: "Apograph",
    isVoided: data.is_voided,
    reprint: reprintText(data),
    identity: [
      ["No. Resep", data.prescription_no],
      ["Tgl. Resep", dateText(data.prescription_date)],
      ["Dokter", data.doctor.name],
      ["Jadwal", schedule(data)],
      ["Pasien", data.patient.name],
      ["No. RM", data.patient.medical_record_no],
      ["Diserahkan", timeText(data.dispensed_at)],
      ["Penyerahan", `ke-${data.event_no}`],
    ],
    rows: data.items.map((item) =>
      recipe(item.medicine_name, qtyText(item.quantity_prescribed, item.unit), item.dosage_instruction, {
        columns: [
          { text: `Diserahkan kali ini: ${qtyText(item.quantity_dispensed_now, item.unit)}`, color: MUTED },
          { text: notation(item), bold: true, alignment: "right" },
        ],
        margin: [0, 2, 0, 0],
      }),
    ),
    closing: [
      ...(data.is_voided
        ? [{ text: `Penyerahan dibatalkan ${timeText(data.voided_at)}. Alasan: ${data.void_reason}`, color: RED, margin: [0, 0, 0, 12] }]
        : []),
      {
        columns: [
          {
            stack: [
              { text: "p.c.c.", bold: true, italics: true, fontSize: 12 },
              { text: "Pro copy conform: sesuai resep asli", color: MUTED, fontSize: 8.5 },
              { text: `Diserahkan oleh ${data.dispensed_by_name}`, color: MUTED, fontSize: 8.5, margin: [0, 4, 0, 0] },
            ],
          },
          signature("Apoteker", pharmacy.pharmacist_name, pharmacy.sipa_no && `SIPA ${pharmacy.sipa_no}`),
        ],
      },
    ],
  });
}

/* ---------- Struk kertas gulung ---------- */

function receiptRoll(data: Receipt) {
  const { pharmacy } = data;
  const width = mm(pharmacy.receipt_paper_width);
  const margin = mm(pharmacy.receipt_paper_width === 58 ? 4 : 5);
  const inner = width - 2 * margin;
  const rule = { canvas: [{ type: "line", x1: 0, y1: 0, x2: inner, y2: 0, lineWidth: 0.6, dash: { length: 2 } }], margin: [0, 4, 0, 4] };
  const row = (name: string, value: string, style: object = {}) => ({
    columns: [{ text: name }, { text: value, width: "auto", alignment: "right" }],
    columnGap: 4,
    ...style,
  });
  const center = (text: string | null, style: object = {}) => (text ? [{ text, alignment: "center", ...style }] : []);
  return {
    pageSize: { width, height: "auto" },
    pageMargins: [margin, margin, margin, margin],
    info: { title: `Struk ${data.receipt_no}`, author: pharmacy.pharmacy_name },
    images: { logo: LOGO },
    defaultStyle: { font: "Roboto", fontSize: pharmacy.receipt_paper_width === 58 ? 7 : 8, color: "#000000" },
    content: [
      { image: "logo", width: 34, alignment: "center", margin: [0, 0, 0, 3] },
      ...center(pharmacy.pharmacy_name, { bold: true, fontSize: 10 }),
      ...center(pharmacy.address),
      ...center(pharmacy.phone && `Telp. ${pharmacy.phone}`),
      ...(data.is_voided ? center("DIBATALKAN / VOID", { bold: true, fontSize: 10, margin: [0, 4, 0, 0] }) : []),
      ...center(reprintText(data)),
      rule,
      row("No.", data.receipt_no),
      row("Waktu", timeText(data.sold_at)),
      row("Kasir", data.cashier_name),
      ...(data.patient_name ? [row("Pasien", data.patient_name)] : []),
      ...(data.medical_record_no ? [row("No. RM", data.medical_record_no)] : []),
      ...(data.prescription_no ? [row("Resep", data.prescription_no)] : []),
      rule,
      ...data.items.map((item) => ({
        unbreakable: true,
        margin: [0, 0, 0, 2],
        stack: [
          { text: item.medicine_name, bold: true },
          row(`${qtyText(item.qty, item.unit)} x ${number.format(item.unit_selling_price)}`, number.format(item.line_total)),
          ...(item.line_discount > 0 ? [{ text: `Termasuk diskon ${number.format(item.line_discount)}` }] : []),
        ],
      })),
      rule,
      row("Subtotal", number.format(data.subtotal)),
      ...(data.discount_total > 0 ? [row("Diskon", `-${number.format(data.discount_total)}`)] : []),
      ...(data.consultation_fee > 0 ? [row("Biaya konsultasi", number.format(data.consultation_fee))] : []),
      row("TOTAL", `Rp ${number.format(data.grand_total)}`, { bold: true, fontSize: 10 }),
      rule,
      ...data.payments.map((payment) => row(label(PAYMENT_METHOD, payment.method), number.format(payment.amount))),
      row("Kembalian", number.format(data.change_amount)),
      ...(data.is_voided ? [{ text: `Alasan pembatalan: ${data.void_reason}`, margin: [0, 4, 0, 0] }] : []),
      ...(pharmacy.receipt_footer ? [rule, ...center(pharmacy.receipt_footer)] : []),
    ],
  };
}

export const render = (definition: object) => pdfmake.createPdf(definition).getBuffer();

export const receiptPdf = async (data: Receipt) => ({ fileName: `struk-${data.receipt_no}.pdf`, content: await render(receiptRoll(data)) });
export const apographPdf = async (data: Apograph) => ({
  fileName: `salinan-resep-${data.prescription_no}-${data.event_no}.pdf`,
  content: await render(apographLetter(data)),
});
export const prescriptionPdf = async (data: Prescription) => ({
  fileName: `resep-${data.prescription.prescription_no}.pdf`,
  content: await render(prescriptionLetter(data)),
});
