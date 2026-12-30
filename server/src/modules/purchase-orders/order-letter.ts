import { qtyLabel, qtyToNumber } from "../../common/decimal.js";
import { qtyInWords } from "../../common/terbilang.js";
import type { purchaseOrderItems, purchaseOrders, suppliers } from "../../db/schema/index.js";
import type { OrderType } from "../medicines/medicines.lookup.js";
import type { PharmacySettings } from "../pharmacy-settings/pharmacy-settings.service.js";

type LetterItem = Pick<
  typeof purchaseOrderItems.$inferSelect,
  | "medicineNameSnapshot"
  | "activeSubstanceSnapshot"
  | "dosageFormSnapshot"
  | "strengthSnapshot"
  | "unitLabelSnapshot"
  | "baseUnitLabelSnapshot"
  | "qty"
  | "toBaseFactor"
  | "notes"
>;

interface LetterSource {
  settings: PharmacySettings;
  supplier: Pick<typeof suppliers.$inferSelect, "name" | "address" | "phone">;
  order: Pick<typeof purchaseOrders.$inferSelect, "orderNo" | "orderType" | "orderDate" | "revision" | "notes">;
  items: readonly LetterItem[];
}

/** Isi surat yang dibekukan saat pengesahan. Bentuknya tidak boleh berubah tanpa tetap bisa membaca yang lama. */
export function letterContent({ settings, supplier, order, items }: LetterSource) {
  return {
    pharmacy: {
      pharmacy_name: settings.pharmacyName,
      address: settings.address,
      city: settings.city,
      phone: settings.phone,
      sia_no: settings.siaNo,
      pharmacist_name: settings.pharmacistName,
      sipa_no: settings.sipaNo,
    },
    supplier: { name: supplier.name, address: supplier.address, phone: supplier.phone },
    order: {
      order_no: order.orderNo,
      order_type: order.orderType,
      order_date: order.orderDate,
      revision: order.revision,
      notes: order.notes,
    },
    items: items.map((item) => ({
      medicine_name: item.medicineNameSnapshot,
      active_substance: item.activeSubstanceSnapshot,
      dosage_form: item.dosageFormSnapshot,
      strength: item.strengthSnapshot,
      qty: qtyToNumber(item.qty),
      qty_text: `${qtyLabel(item.qty)} (${qtyInWords(item.qty)})`,
      unit: item.unitLabelSnapshot,
      /** Isi kemasan, kecuali yang dipesan memang satuan terkecilnya. */
      pack:
        item.unitLabelSnapshot === item.baseUnitLabelSnapshot
          ? null
          : `isi ${qtyLabel(item.toBaseFactor)} ${item.baseUnitLabelSnapshot}`,
      notes: item.notes,
    })),
  };
}

export type LetterContent = ReturnType<typeof letterContent>;
type ContentItem = LetterContent["items"][number];

export type LetterState = "DRAFT" | "SAMPLE" | "TEMPLATE" | "CANCELLED" | "SUPERSEDED" | "FINAL";

const MARKS: Record<Exclude<LetterState, "FINAL">, [watermark: string, note: string]> = {
  DRAFT: ["DRAFT", "Draf. Belum disahkan dan tidak berlaku untuk memesan obat."],
  SAMPLE: ["SAMPLE", "Contoh. Identitas apotek dan format surat belum diverifikasi apoteker penanggung jawab."],
  TEMPLATE: ["SAMPLE", "Contoh format berisi data fiktif. Tidak berlaku untuk memesan obat."],
  CANCELLED: ["DIBATALKAN", "Surat pesanan ini sudah dibatalkan."],
  SUPERSEDED: ["TIDAK BERLAKU", "Revisi lama. Gunakan revisi terbaru."],
};

interface Cell {
  text: string;
  note?: string | null;
}
interface Column {
  label: string;
  /** Persen dari lebar tabel. */
  width: number;
  align: "left" | "center";
  cell: (item: ContentItem, index: number) => Cell;
}

const joined = (...parts: (string | null)[]) => parts.filter(Boolean).join(", ") || null;
const number: Column = { label: "No", width: 5, align: "center", cell: (_item, index) => ({ text: String(index + 1) }) };

const regularColumns: Column[] = [
  { label: "NO", width: 8, align: "center", cell: (_item, index) => ({ text: String(index + 1) }) },
  {
    label: "Nama Obat / Barang",
    width: 62,
    align: "left",
    cell: (item) => ({ text: item.medicine_name, note: joined(item.dosage_form, item.notes) }),
  },
  { label: "Jumlah", width: 30, align: "left", cell: (item) => ({ text: `${item.qty_text} ${item.unit}`, note: item.pack }) },
];

/** Tabel tujuh kolom surat psikotropika, OOT, dan prekursor sesuai template fisik. */
const controlledColumns = (name: string, substance: string): Column[] => [
  number,
  { label: name, width: 23, align: "left", cell: (item) => ({ text: item.medicine_name }) },
  { label: substance, width: 18, align: "left", cell: (item) => ({ text: item.active_substance ?? "-" }) },
  {
    label: "Bentuk Kekuatan Sediaan",
    width: 17,
    align: "left",
    cell: (item) => ({ text: joined(item.dosage_form, item.strength) ?? "-" }),
  },
  { label: "Satuan", width: 11, align: "left", cell: (item) => ({ text: item.unit, note: item.pack }) },
  { label: "Jumlah", width: 13, align: "left", cell: (item) => ({ text: item.qty_text }) },
  { label: "Keterangan", width: 13, align: "left", cell: (item) => ({ text: item.notes ?? "" }) },
];

interface Template {
  title: string;
  orientation: "portrait" | "landscape";
  goods: string;
  columns: Column[];
}

const TEMPLATES: Record<OrderType, Template> = {
  REGULAR: { title: "Surat Pesanan", orientation: "portrait", goods: "obat/barang", columns: regularColumns },
  PSYCHOTROPIC: {
    title: "Surat Pesanan Obat Mengandung Psikotropika",
    orientation: "landscape",
    goods: "Psikotropika Farmasi",
    columns: controlledColumns("Nama Obat Mengandung Psikotropika Farmasi", "Zat Adiktif Psikotropika Farmasi"),
  },
  OOT: {
    title: "Surat Pesanan Obat Mengandung Obat-Obat Tertentu (OOT)",
    orientation: "landscape",
    goods: "OOT Farmasi",
    columns: controlledColumns("Nama Obat Mengandung OOT Farmasi", "Zat Adiktif OOT Farmasi"),
  },
  PRECURSOR: {
    title: "Surat Pesanan Obat Mengandung Prekursor Farmasi",
    orientation: "landscape",
    goods: "Prekursor Farmasi",
    columns: controlledColumns("Nama Obat Mengandung Prekursor Farmasi", "Zat Adiktif Prekursor Farmasi"),
  },
};

const PHARMACIST = "Apoteker Penanggung Jawab";
const longDate = new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });

/**
 * Surat siap tampil: dipakai apa adanya oleh PDF di server dan pratinjau di layar, jadi keduanya selalu sama.
 * Tanda tangan dan stempel selalu dibiarkan kosong untuk dibubuhkan di atas kertas.
 */
export function buildLetter({ pharmacy, supplier, order, items }: LetterContent, state: LetterState) {
  const { title, orientation, goods, columns } = TEMPLATES[order.order_type];
  const isRegular = order.order_type === "REGULAR";
  const [watermark, note] = state === "FINAL" ? [null, null] : MARKS[state];
  const recipient: [string, string | null][] = [
    ["Nama PBF", supplier.name],
    ["Alamat", supplier.address],
    ["Telp", supplier.phone],
  ];
  return {
    order_type: order.order_type,
    order_no: order.order_no,
    revision: order.revision,
    title,
    orientation,
    watermark,
    note,
    pharmacy,
    parties: isRegular
      ? [
          {
            heading: "Kepada",
            fields: [
              ["Yth", supplier.name],
              ["Di.", supplier.address],
            ] as [string, string | null][],
          },
        ]
      : [
          {
            heading: "Yang bertanda tangan dibawah ini :",
            fields: [
              ["Nama", pharmacy.pharmacist_name],
              ["Jabatan", PHARMACIST],
              ["No.SIPA", pharmacy.sipa_no],
            ] as [string, string | null][],
          },
          { heading: `Mengajukan Pesanan Obat mengandung ${goods} Kepada :`, fields: recipient },
        ],
    intro: isRegular ? null : `Jenis obat mengandung ${goods} yang di pesan adalah :`,
    columns: columns.map(({ label, width, align }) => ({ label, width, align })),
    rows: items.map((item, index) => columns.map(({ cell }) => cell(item, index))),
    purpose: isRegular
      ? null
      : {
          heading: "Obat tersebut akan digunakan memenuhi kebutuhan :",
          fields: [
            ["Nama Sarana", pharmacy.pharmacy_name],
            ["Alamat", pharmacy.address],
            ["SIA", pharmacy.sia_no],
          ] as [string, string | null][],
        },
    notes: order.notes,
    place_date: `${pharmacy.city ?? "...................."}, ${longDate.format(new Date(`${order.order_date}T00:00:00Z`))}`,
    signature: {
      role: isRegular ? PHARMACIST : null,
      name: pharmacy.pharmacist_name,
      license: pharmacy.sipa_no && `SIPA : ${pharmacy.sipa_no}`,
    },
  };
}

export type OrderLetter = ReturnType<typeof buildLetter>;

const sampleItem = (name: string, substance: string, form: string, strength: string, qty: bigint, pack: [string, bigint, string], notes: string | null = null): LetterItem => ({
  medicineNameSnapshot: name,
  activeSubstanceSnapshot: substance,
  dosageFormSnapshot: form,
  strengthSnapshot: strength,
  qty: qty * 1000n,
  unitLabelSnapshot: pack[0],
  toBaseFactor: pack[1] * 1000n,
  baseUnitLabelSnapshot: pack[2],
  notes,
});

/** Nama obat dan zat aktifnya sengaja bukan obat sungguhan. */
const SAMPLE_ITEMS: LetterItem[] = [
  sampleItem("Obat Contoh A 10 mg", "Zat Contoh A", "Tablet", "10 mg", 5n, ["Box", 100n, "Tab"]),
  sampleItem("Obat Contoh B dengan Nama Panjang untuk Memeriksa Pemenggalan Baris 250 mg", "Zat Contoh B", "Kapsul", "250 mg", 12n, ["Box", 30n, "Kap"], "Kemasan strip"),
  sampleItem("Obat Contoh C 60 mL", "Zat Contoh C", "Sirup", "5 mg/5 mL", 24n, ["Btl", 1n, "Btl"]),
];

/** Contoh sebuah format dengan identitas apotek yang sebenarnya, supaya apoteker bisa memeriksa keduanya. */
export const sampleLetter = (settings: PharmacySettings, orderType: OrderType, today: string) =>
  buildLetter(
    letterContent({
      settings,
      supplier: { name: "PBF Contoh", address: "Jl. Contoh No. 2, Kota Contoh", phone: "0800-0000-0000" },
      order: { orderNo: "CONTOH", orderType, orderDate: today, revision: 0, notes: null },
      items: SAMPLE_ITEMS,
    }),
    "TEMPLATE",
  );
