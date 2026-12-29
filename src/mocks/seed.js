import { getWibTodayISO, monthPeriodEnd, shiftISODate } from "../utils/dates";

/** Jam contoh untuk hari ini tidak boleh mendahului jam sekarang. */
const at = (date, time) => {
  const moment = `${date}T${time}:00+07:00`;
  return Date.parse(moment) > Date.now() ? new Date().toISOString() : moment;
};

const PATIENTS = ["Adi", "Bela", "Candra", "Dina", "Eko", "Fitri", "Gilang", "Hana", "Indra", "Joko"].map((name, index) => {
  const no = index + 1;
  return {
    id: `mock-pasien-${no}`,
    medical_record_no: `RM-${String(no).padStart(6, "0")}`,
    name: `${name} Contoh ${String(no).padStart(2, "0")}`,
    // Bukan NIK sungguhan: kode wilayah 0000 tidak pernah diterbitkan.
    nik: String(no).padStart(16, "0"),
    birth_date: `${1950 + index * 5}-0${(index % 9) + 1}-15`,
    gender: index % 2 ? "FEMALE" : "MALE",
    phone: `0800-0000-${1000 + no}`,
    address: `Jl. Contoh No. ${no}, Kota Contoh`,
    notes: "",
    is_archived: false,
  };
});

const DOCTORS = [
  { id: "mock-dokter-1", name: "dr. Contoh Satu", license_no: "SIP-DATA-UJI-1", phone: "0800-0000-2001", is_active: true },
  { id: "mock-dokter-2", name: "dr. Contoh Dua", license_no: "SIP-DATA-UJI-2", phone: "0800-0000-2002", is_active: true },
];

export const UNITS = [
  { id: "mock-satuan-1", code: "Tab", name: "Tablet", precision_scale: 0 },
  { id: "mock-satuan-2", code: "Kap", name: "Kapsul", precision_scale: 0 },
  { id: "mock-satuan-3", code: "Btl", name: "Botol", precision_scale: 0 },
];
export const CATEGORIES = ["Analgesik", "Antibiotik", "Batuk dan flu", "Diabetes", "Hipertensi"].map((name, index) => ({
  id: `mock-kategori-${index + 1}`,
  name,
  is_active: true,
}));

/** [nama, kekuatan, satuan, kategori, harga jual, stok, stok minimum] */
const MEDICINES = [
  ["Paracetamol", "500 mg", 0, 0, 500, 1860, 100],
  ["Ibuprofen", "400 mg", 0, 0, 900, 40, 50],
  ["Amoxicillin", "500 mg", 1, 1, 1200, 420, 100],
  ["Cefixime", "100 mg", 1, 1, 3900, 0, 50],
  ["Ambroxol", "30 mg", 0, 2, 600, 380, 50],
  ["Obat Batuk Hitam", "100 ml", 2, 2, 12500, 24, 10],
  ["Metformin", "500 mg", 0, 3, 595, 1680, 200],
  ["Glimepiride", "2 mg", 0, 3, 1100, 300, 100],
  ["Amlodipine", "5 mg", 0, 4, 700, 900, 100],
  ["Captopril", "25 mg", 0, 4, 450, 60, 100],
].map(([name, strength, unit, category, price, stock, minimum], index) => ({
  id: `mock-obat-${index + 1}`,
  sku: `OBT-${String(index + 1).padStart(4, "0")}`,
  name,
  strength,
  generic_name: null,
  brand_name: null,
  dosage_form: UNITS[unit].name,
  barcode: null,
  unit_id: UNITS[unit].id,
  unit: UNITS[unit].code,
  unit_precision: 0,
  category_id: CATEGORIES[category].id,
  category_name: CATEGORIES[category].name,
  selling_price: price,
  stock_qty: stock,
  min_stock: minimum,
  is_active: true,
}));

/** Isi awal dan transaksi yang harus dijalankan di atasnya, semuanya relatif terhadap hari ini. */
export function buildSeed() {
  const today = getWibTodayISO();
  const day = (offset) => shiftISODate(today, offset);
  const prescription = (patient, doctor, date, items, extra = {}) => ({
    body: {
      patientId: `mock-pasien-${patient}`,
      doctorId: `mock-dokter-${doctor}`,
      prescriptionDate: day(date),
      items: items.map(([medicine, quantity, dosage]) => ({ medicineId: `mock-obat-${medicine}`, quantityPrescribed: quantity, dosageInstruction: dosage })),
      ...extra,
    },
    at: at(day(date), "09:30"),
  });
  const monthly = (start) => ({ repeatSchedule: "MONTHLY", periodStart: day(start), periodEnd: monthPeriodEnd(day(start)) });

  return {
    data: { patients: PATIENTS, doctors: DOCTORS, medicines: MEDICINES, prescriptions: [], events: [], sales: [] },
    prescriptions: [
      prescription(1, 1, -27, [[7, 60, "2 x 1 sesudah makan"], [9, 30, "1 x 1 pagi"]], monthly(-27)),
      prescription(2, 2, -10, [[8, 30, "1 x 1 sebelum makan pagi"]], monthly(-10)),
      prescription(3, 1, -6, [[3, 15, "3 x 1 dihabiskan"], [1, 10, "3 x 1 bila demam"]]),
      prescription(4, 2, -3, [[5, 10, "3 x 1 sesudah makan"], [6, 1, "3 x 1 sendok takar"]]),
      prescription(5, 1, 0, [[1, 10, "3 x 1 sesudah makan"], [4, 10, "2 x 1 dihabiskan"]]),
      prescription(6, 1, -20, [[2, 10, "3 x 1 sesudah makan"]], { validUntil: day(-5) }),
      prescription(7, 2, 0, [[9, 30, "1 x 1 pagi"]], { status: "DRAFT" }),
    ],
    /** [urutan resep, hari, jam, jumlah per obat] */
    dispensings: [
      [0, -27, "10:05", [60, 15]],
      [1, -10, "11:20", [30]],
      [2, -6, "13:45", [15, 5]],
      [3, -3, "16:10", [10, 1]],
    ],
    /** [hari, jam, obat, jumlah, metode] */
    retail: [
      [-6, "09:12", 1, 20, "CASH"],
      [-5, "14:40", 2, 10, "QRIS"],
      [-4, "10:03", 6, 1, "CASH"],
      [-2, "17:25", 1, 10, "CASH"],
      [-1, "08:51", 5, 10, "DEBIT"],
      [0, "08:20", 1, 10, "CASH"],
    ].map(([offset, time, medicine, qty, method]) => ({ at: at(day(offset), time), medicineId: `mock-obat-${medicine}`, qty, method })),
    dayTime: (offset, time) => at(day(offset), time),
  };
}
