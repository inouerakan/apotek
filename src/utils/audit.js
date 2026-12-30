import { formatDateWIB, formatTimestampWIB } from "./dates";
import { formatRupiah } from "./format";
import { ADJUSTMENT_STATUS, BATCH_STATUS, ORDER_SOURCES, ORDER_STATUS, ORDER_TYPES, PAYMENT_METHODS, ROLES, SALE_TYPES } from "./labels";

/** Tindakan yang dicatat server, dikelompokkan per jenis objek supaya bisa dipakai sebagai saringan. */
export const AUDIT_ENTITIES = {
  sale: "Penjualan",
  dispensing_event: "Penyerahan resep",
  prescription: "Resep",
  patient: "Pasien",
  medicine: "Obat",
  medicine_price: "Harga obat",
  inventory_batch: "Batch",
  inventory_adjustment: "Penyesuaian stok",
  purchase_invoice: "Faktur pembelian",
  purchase_order: "Surat pesanan",
  supplier: "Supplier",
  unit: "Satuan",
  doctor: "Dokter",
  dosage_instruction: "Aturan pakai",
  user: "Akun",
  role: "Hak akses",
  pharmacy_settings: "Profil apotek",
  export: "Ekspor",
  backup: "Backup",
  restore_drill: "Uji restore",
};

export const AUDIT_ACTIONS = {
  "auth.login": "Masuk",
  "auth.login_failed": "Gagal masuk",
  "auth.logout": "Keluar",
  "auth.logout_all": "Keluar dari semua perangkat",
  "auth.password_changed": "Mengganti kata sandi",
  "auth.refresh_reused": "Sesi lama dipakai ulang, semua perangkat dikeluarkan",
  "backup.create": "Memulai backup",
  "backup.download": "Mengunduh backup",
  "dosage_instruction.create": "Menambah aturan pakai",
  "dosage_instruction.delete": "Menghapus aturan pakai",
  "doctor.create": "Menambah dokter",
  "doctor.update": "Mengubah dokter",
  "export.create": "Meminta ekspor",
  "export.download": "Mengunduh ekspor",
  "inventory.adjustment.cancel": "Membatalkan penyesuaian stok",
  "inventory.adjustment.create": "Membuat penyesuaian stok",
  "inventory.adjustment.post": "Menerapkan penyesuaian stok",
  "inventory.batch.update": "Mengubah batch",
  "medicine.archive": "Mengarsipkan obat",
  "medicine.conversions_changed": "Mengubah konversi satuan",
  "medicine.create": "Menambah obat",
  "medicine.restore": "Memulihkan obat",
  "medicine.update": "Mengubah obat",
  "medicine_price.change": "Mengubah harga",
  "patient.archive": "Mengarsipkan pasien",
  "patient.create": "Menambah pasien",
  "patient.restore": "Memulihkan pasien",
  "patient.update": "Mengubah pasien",
  "prescription.archive": "Mengarsipkan resep",
  "prescription.cancel": "Membatalkan resep",
  "prescription.consultation_fee.update": "Mengubah biaya konsultasi",
  "prescription.consultation_fee.waive": "Membebaskan biaya konsultasi",
  "prescription.create": "Membuat resep",
  "prescription.dispense": "Menyerahkan obat resep",
  "prescription.link_medicine": "Menghubungkan obat resep",
  "prescription.restore": "Memulihkan resep",
  "prescription.update": "Mengubah resep",
  "purchase.create": "Membuat faktur",
  "purchase.link": "Mengubah tautan surat pesanan",
  "purchase.post": "Memposting faktur",
  "purchase.update": "Mengubah faktur",
  "purchase.void": "Membatalkan faktur",
  "purchase_order.approve": "Mengesahkan surat pesanan",
  "purchase_order.attach": "Mengunggah lampiran",
  "purchase_order.cancel": "Membatalkan surat pesanan",
  "purchase_order.create": "Membuat surat pesanan",
  "purchase_order.detach": "Melepas lampiran",
  "purchase_order.order": "Menandai surat sudah dipesan",
  "purchase_order.receive": "Mencatat barang diterima",
  "purchase_order.return": "Mengembalikan surat ke draf",
  "purchase_order.revise": "Membuka revisi surat",
  "purchase_order.submit": "Mengajukan surat pesanan",
  "purchase_order.unreceive": "Menarik penerimaan barang",
  "purchase_order.update": "Mengubah surat pesanan",
  "restore_drill.record": "Mencatat uji restore",
  "role.permissions_changed": "Mengubah hak akses role",
  "sale.create": "Mencatat penjualan",
  "sale.void": "Membatalkan penjualan",
  "settings.consultation_fee_update": "Mengubah tarif konsultasi",
  "settings.order_letters_verify": "Menyatakan format surat pesanan sudah diperiksa",
  "settings.profile_update": "Mengubah profil apotek",
  "supplier.create": "Menambah supplier",
  "supplier.update": "Mengubah supplier",
  "unit.update": "Mengubah satuan",
  "user.create": "Menambah pengguna",
  "user.deactivate": "Menonaktifkan pengguna",
  "user.password_reset": "Membuat kata sandi sementara",
  "user.roles_changed": "Mengubah role pengguna",
  "user.update": "Mengubah pengguna",
};

const FIELDS = {
  active_substance: "Zat aktif",
  address: "Alamat",
  adjustment_no: "Nomor penyesuaian",
  amount: "Nominal",
  amount_paid: "Dibayar",
  approved_at: "Disahkan pada",
  approved_by_name: "Disahkan oleh",
  attachments: "Lampiran",
  barcode: "Barcode",
  base_qty: "Dalam satuan stok",
  base_unit: "Satuan stok",
  batch_no: "Nomor batch",
  birth_date: "Tanggal lahir",
  brand_name: "Merek",
  cancel_reason: "Alasan dibatalkan",
  cancelled_at: "Dibatalkan pada",
  cancelled_by_name: "Dibatalkan oleh",
  cashier_name: "Kasir",
  change_amount: "Kembalian",
  city: "Kota",
  consultation_fee: "Biaya konsultasi",
  consultation_fee_status: "Status biaya konsultasi",
  default_consultation_fee: "Tarif konsultasi",
  discount_amount: "Diskon",
  discount_total: "Total diskon",
  display_name: "Nama lengkap",
  doctor_name: "Dokter",
  dosage_form: "Bentuk sediaan",
  dosage_instruction: "Aturan pakai",
  duration_ms: "Lama (milidetik)",
  effective_from: "Berlaku sejak",
  effective_to: "Berlaku sampai",
  email: "Email",
  expiry_date: "Kedaluwarsa",
  file_name: "Berkas",
  filters: "Saringan",
  format: "Format",
  gender: "Jenis kelamin",
  generic_name: "Nama generik",
  grand_total: "Total",
  grand_total_cost: "Total faktur",
  invoice_no: "Nomor faktur",
  is_active: "Aktif",
  is_archived: "Diarsipkan",
  items: "Rincian",
  license_no: "Nomor SIP",
  line_total: "Jumlah",
  links: "Tautan ke surat pesanan",
  markup_mode: "Cara markup",
  markup_value: "Nilai markup",
  medical_record_no: "Nomor RM",
  medicine_name: "Obat",
  method: "Metode",
  mime_type: "Jenis berkas",
  min_stock: "Stok minimum",
  name: "Nama",
  nik: "NIK",
  notes: "Catatan",
  ok: "Berhasil",
  order_date: "Tanggal surat",
  order_letters_verified_at: "Format surat diperiksa",
  order_no: "Nomor surat",
  order_type: "Jenis surat",
  ordered_at: "Dipesan pada",
  ordered_by_name: "Dipesan oleh",
  patient_name: "Pasien",
  payment_status: "Status pembayaran",
  payments: "Pembayaran",
  period_end: "Akhir periode",
  period_start: "Awal periode",
  permissions: "Hak akses",
  pharmacist_name: "Apoteker penanggung jawab",
  pharmacy_name: "Nama apotek",
  phone: "Telepon",
  prescription_date: "Tanggal resep",
  prescription_no: "Nomor resep",
  purchase_cost: "Harga pokok",
  purchase_date: "Tanggal faktur",
  purchase_order_no: "Surat pesanan",
  purchase_order_type: "Golongan surat pesanan",
  qty: "Jumlah",
  quantity_dispensed: "Diserahkan",
  quantity_prescribed: "Ditulis",
  quantity_remaining: "Sisa",
  reason: "Alasan",
  receipt_footer: "Penutup struk",
  receipt_no: "Nomor struk",
  receipt_paper_width: "Lebar kertas struk",
  received_at: "Diterima",
  received_base_qty: "Sudah diterima",
  remaining_base_qty: "Belum diterima",
  repeat_schedule: "Jadwal",
  revision: "Revisi",
  roles: "Role",
  sale_type: "Jenis",
  selling_price: "Harga jual",
  sha256: "Sidik berkas (SHA-256)",
  sia_no: "Nomor SIA",
  sipa_no: "Nomor SIPA",
  size_bytes: "Ukuran (bita)",
  sku: "SKU",
  sold_at: "Waktu transaksi",
  source: "Sumber",
  started_at: "Dimulai",
  status: "Status",
  steps: "Langkah",
  strength: "Kekuatan",
  subtotal: "Subtotal",
  subtotal_cost: "Subtotal faktur",
  supplier_invoice_no: "Nomor faktur supplier",
  supplier_name: "Supplier",
  tax_id: "NPWP",
  to_base_factor: "Isi per satuan",
  type: "Jenis",
  unit: "Satuan",
  unit_cost: "Harga pokok satuan",
  unit_selling_price: "Harga jual satuan",
  username: "Username",
  valid_until: "Berlaku sampai",
  void_reason: "Alasan dibatalkan",
  voided_at: "Dibatalkan pada",
};

const labelsOf = (map) => Object.fromEntries(Object.entries(map).map(([code, { label }]) => [code, label]));
const CODES = {
  ...labelsOf(BATCH_STATUS),
  ...labelsOf(ADJUSTMENT_STATUS),
  ...labelsOf(ORDER_STATUS),
  ...ORDER_TYPES,
  ...ORDER_SOURCES,
  ...PAYMENT_METHODS,
  ...SALE_TYPES,
  ...ROLES,
  ARCHIVED: "Arsip",
  COMPLETED: "Selesai",
  FEMALE: "Perempuan",
  MALE: "Laki-laki",
  MONTHLY: "Bulanan",
  NOMINAL: "Nominal",
  ONCE: "Sekali",
  PAID: "Lunas",
  PARTIALLY_DISPENSED: "Diambil sebagian",
  PERCENT: "Persen",
  UNPAID: "Belum dibayar",
  WAIVED: "Dibebaskan",
};

/** Kunci teknis yang tidak berarti bagi pembaca; isinya selalu ada di database. */
const HIDDEN = /^(id|version|currency|created_at|created_by|created_by_name|updated_at|updated_by|has_continuation|recorded_at)$|_id$/;
const MONEY = /(^|_)(cost|price|amount|fee|total|subtotal|paid)$/;

const snake = (key) => key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
const labelOf = (key) => FIELDS[key] ?? key.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());

function text(key, value) {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "boolean") return value ? "Ya" : "Tidak";
  if (Array.isArray(value)) return value.length === 0 ? "-" : value.map((item) => text(key, item)).join(typeof value[0] === "object" ? "\n" : ", ");
  if (typeof value === "object") {
    return fieldsOf(value)
      .filter(([, inner]) => inner !== null && inner !== "")
      .map(([name, inner]) => `${labelOf(name)}: ${text(name, inner)}`)
      .join(", ");
  }
  if (MONEY.test(key) && /^-?\d+$/.test(value)) return formatRupiah(Number(value));
  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return formatTimestampWIB(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDateWIB(value);
  return CODES[value] ?? String(value);
}

const fieldsOf = (record) =>
  Object.entries(record)
    .map(([key, value]) => [snake(key), value])
    .filter(([key]) => !HIDDEN.test(key));

/**
 * Isi jejak audit sebagai baris { label, before, after }. Untuk data baru `before` kosong; untuk perubahan
 * hanya isian yang nilainya berbeda. Daftar (role, hak akses) ditulis sebagai selisihnya dan bertanda `isDifference`:
 * `before` berisi yang dicabut, `after` yang ditambah.
 */
export function auditChanges({ before, after }) {
  const listed = (record) => (Array.isArray(record) ? [["rincian", record]] : fieldsOf(record ?? {}));
  const old = Object.fromEntries(listed(before));
  return listed(after)
    .filter(([key, value]) => (before ? JSON.stringify(old[key]) !== JSON.stringify(value) : value !== null && value !== ""))
    .map(([key, value]) => {
      if (before && Array.isArray(value) && typeof (value[0] ?? old[key]?.[0]) === "string") {
        const had = old[key] ?? [];
        return {
          label: labelOf(key),
          isDifference: true,
          before: text(key, had.filter((item) => !value.includes(item))),
          after: text(key, value.filter((item) => !had.includes(item))),
        };
      }
      return { label: labelOf(key), before: before ? text(key, old[key]) : null, after: text(key, value) };
    });
}
