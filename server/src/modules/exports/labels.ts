/** Istilah yang dipakai di berkas ekspor; sama dengan yang tampil di aplikasi. */
export const PAYMENT_METHOD: Record<string, string> = {
  CASH: "Tunai",
  QRIS: "QRIS",
  TRANSFER: "Transfer",
  DEBIT: "Debit",
  OTHER: "Lainnya",
};

export const SALE_TYPE: Record<string, string> = { RETAIL: "Retail", PRESCRIPTION: "Resep", MIXED: "Campuran" };
export const SALE_STATUS: Record<string, string> = { PAID: "Lunas", VOIDED: "Dibatalkan" };
export const INVOICE_STATUS: Record<string, string> = { DRAFT: "Draf", POSTED: "Diposting", VOIDED: "Dibatalkan" };

export const ORDER_TYPE: Record<string, string> = {
  REGULAR: "Reguler",
  PSYCHOTROPIC: "Psikotropika",
  OOT: "Obat-obat tertentu",
  PRECURSOR: "Prekursor farmasi",
};
export const ORDER_STATUS: Record<string, string> = {
  DRAFT: "Draf",
  IN_REVIEW: "Menunggu pengesahan",
  APPROVED: "Disahkan",
  RECORDED: "Dicatat",
  VERIFIED: "Terverifikasi",
  ORDERED: "Sudah dipesan",
  PARTIALLY_RECEIVED: "Diterima sebagian",
  RECEIVED: "Diterima lengkap",
  CANCELLED: "Dibatalkan",
};

export const PRESCRIPTION_STATUS: Record<string, string> = {
  OPEN: "Bisa diserahkan",
  DRAFT: "Draf",
  ACTIVE: "Aktif",
  PARTIALLY_DISPENSED: "Diambil sebagian",
  COMPLETED: "Selesai",
  EXPIRED: "Kedaluwarsa",
  ARCHIVED: "Arsip",
  CANCELLED: "Dibatalkan",
};
export const REPEAT_SCHEDULE: Record<string, string> = { ONCE: "Sekali", MONTHLY: "Bulanan" };

export const BATCH_STATUS: Record<string, string> = {
  ACTIVE: "Layak jual",
  EXPIRED: "Kedaluwarsa",
  QUARANTINED: "Karantina",
  DEPLETED: "Habis",
  VOIDED: "Dibatalkan",
};
export const AVAILABILITY: Record<string, string> = {
  AVAILABLE: "Tersedia",
  OUT_OF_STOCK: "Habis",
  LOW_STOCK: "Menipis",
  EXPIRED: "Kedaluwarsa",
};
export const EXPIRY: Record<string, string> = { SOON: "Segera kedaluwarsa", EXPIRED: "Sudah kedaluwarsa" };

export const MOVEMENT_TYPE: Record<string, string> = {
  PURCHASE_IN: "Pembelian",
  SALE_OUT: "Penjualan",
  DISPENSE_OUT: "Penyerahan resep",
  RETURN_IN: "Retur masuk",
  ADJUSTMENT_IN: "Penyesuaian tambah",
  ADJUSTMENT_OUT: "Penyesuaian kurang",
  VOID_REVERSAL: "Pembatalan",
  OPENING_BALANCE: "Stok awal",
};

/** Kode baru yang belum punya label tetap tampil apa adanya. */
export const label = (labels: Record<string, string>, code: string) => labels[code] ?? code;
