/** Label Indonesia untuk kode dari server. Kode lengkapnya ada di docs/DATA_CONTRACT.md. */
export const PAYMENT_METHODS = { CASH: "Tunai", QRIS: "QRIS", TRANSFER: "Transfer", DEBIT: "Debit", OTHER: "Lainnya" };

export const SALE_TYPES = { RETAIL: "Retail", PRESCRIPTION: "Resep" };

export const AVAILABILITY = {
  AVAILABLE: { label: "Tersedia", tone: "success" },
  LOW_STOCK: { label: "Menipis", tone: "warning" },
  OUT_OF_STOCK: { label: "Habis", tone: "muted" },
  EXPIRED: { label: "Kedaluwarsa", tone: "danger" },
};

export const PURCHASE_STATUS = {
  DRAFT: { label: "Draf", tone: "neutral" },
  POSTED: { label: "Terposting", tone: "success" },
  VOIDED: { label: "Dibatalkan", tone: "danger" },
};

/** Jenis surat pesanan, sekaligus golongan yang ditetapkan apoteker untuk setiap obat. */
export const ORDER_TYPES = {
  REGULAR: "Reguler",
  PSYCHOTROPIC: "Psikotropika",
  OOT: "Obat-obat tertentu",
  PRECURSOR: "Prekursor farmasi",
};

export const ORDER_SOURCES = { DIGITAL: "Digital", MANUAL: "Manual" };

export const ORDER_STATUS = {
  DRAFT: { label: "Draf", tone: "neutral" },
  IN_REVIEW: { label: "Perlu disahkan", tone: "warning" },
  APPROVED: { label: "Disahkan", tone: "success" },
  RECORDED: { label: "Dicatat", tone: "neutral" },
  VERIFIED: { label: "Terverifikasi", tone: "success" },
  ORDERED: { label: "Sudah dipesan", tone: "warning" },
  PARTIALLY_RECEIVED: { label: "Diterima sebagian", tone: "warning" },
  RECEIVED: { label: "Diterima lengkap", tone: "success" },
  CANCELLED: { label: "Dibatalkan", tone: "danger" },
};

export const ADJUSTMENT_STATUS = {
  DRAFT: { label: "Draf", tone: "neutral" },
  POSTED: { label: "Diterapkan", tone: "success" },
  CANCELLED: { label: "Dibatalkan", tone: "danger" },
};

export const BATCH_STATUS = {
  ACTIVE: { label: "Aktif", tone: "success" },
  EXPIRED: { label: "Kedaluwarsa", tone: "danger" },
  QUARANTINED: { label: "Karantina", tone: "warning" },
  DEPLETED: { label: "Habis", tone: "muted" },
  VOIDED: { label: "Dibatalkan", tone: "danger" },
};

export const MOVEMENT_TYPES = {
  PURCHASE_IN: "Pembelian",
  SALE_OUT: "Penjualan",
  DISPENSE_OUT: "Penyerahan resep",
  RETURN_IN: "Retur masuk",
  ADJUSTMENT_IN: "Penyesuaian masuk",
  ADJUSTMENT_OUT: "Penyesuaian keluar",
  VOID_REVERSAL: "Pembatalan",
  OPENING_BALANCE: "Saldo awal",
};

/** Data yang bisa diekspor, beserta izin membacanya. */
export const EXPORT_TYPES = {
  SALES: { label: "Penjualan per transaksi", permission: "sales.read" },
  SALE_ITEMS: { label: "Rincian obat terjual", permission: "sales.read" },
  PROFIT: { label: "Laba obat", permission: "reports.finance.read" },
  STOCK: { label: "Stok saat ini", permission: "inventory.read" },
  STOCK_MOVEMENTS: { label: "Mutasi stok", permission: "inventory.read" },
  PURCHASES: { label: "Faktur pembelian", permission: "purchases.read" },
  PRESCRIPTIONS: { label: "Resep", permission: ["prescriptions.read.all", "prescriptions.read.own"] },
};

export const EXPORT_STATUS = {
  PENDING: { label: "Menunggu", tone: "neutral" },
  RUNNING: { label: "Disusun", tone: "warning" },
  SUCCESS: { label: "Siap", tone: "success" },
  FAILED: { label: "Gagal", tone: "danger" },
  EXPIRED: { label: "Sudah dihapus", tone: "muted" },
};

export const ROLES = { ADMIN: "Admin", PHARMACIST: "Apoteker", CASHIER: "Kasir", DOCTOR: "Dokter" };

export const roleNames = (roles = []) => roles.map((role) => ROLES[role] ?? role).join(", ");
