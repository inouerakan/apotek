# Data Contract v2 — Cross-Platform Sync (Desktop + Mobile) & Service Architecture

Dokumen ini menjadi **kontrak resmi Frontend (React) ↔ Backend (Rust / HTTP API)** agar:
1. Frontend dapat langsung jalan & diuji menggunakan **Mock Store (`localStorage`)** hari ini,
2. Nantinya dapat langsung dihubungkan ke **satu backend terpusat** yang diakses bersamaan oleh **Desktop (Windows/Linux)** dan **Mobile (Android/iOS)** hanya dengan mengubah 1 baris konfigurasi.

---

## 1. Arsitektur Service Transport-Agnostic (`src/services/`)

### Aturan Wajib
- Komponen React **DILARANG** memanggil `fetch()` atau Tauri `invoke()` secara langsung.
- Seluruh akses data wajib melewati:
  - `src/services/config.js` — Switch driver & konfigurasi URL server
  - `src/services/apiClient.js` — Adapter tunggal (`MOCK` | `HTTP` | `TAURI`)
  - `src/services/prescriptionService.js` — CRUD Indeks Resep & Soft Delete/Arsip
  - `src/services/dispensingService.js` — Proses Dispensing Atomik, Histori, & Void/Koreksi
  - `src/services/dashboardService.js` — Ringkasan KPI & tren harian
- **Semua fungsi service WAJIB `async`** (mengembalikan `Promise`) agar perpindahan dari Mock ke HTTP/Tauri tidak mengubah satu baris pun kode UI.

### Konfigurasi Driver (`src/services/config.js`)
```js
export const APP_CONFIG = {
  // 'MOCK' (default saat fokus frontend) | 'HTTP' (backend terpusat Desktop+Mobile) | 'TAURI' (lokal invoke)
  DATA_DRIVER: import.meta.env.VITE_DATA_DRIVER || 'MOCK',
  API_BASE_URL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080/api/v1',
  TIMEZONE: 'Asia/Jakarta', // WIB
};
```

### Format Respons Standar (Wajib untuk Mock & Backend)
```json
// Sukses
{
  "ok": true,
  "data": {}
}

// Gagal (dengan kode error terstruktur untuk UX yang jelas)
{
  "ok": false,
  "code": "LIMIT_EXCEEDED",
  "error": "Jumlah diambil (8) melebihi sisa limit obat (7)."
}
```

**Kode Error Standar (`code`):**
- `VALIDATION_ERROR` — Input tidak valid (mis. `qty_taken <= 0` atau alasan void kosong)
- `LIMIT_EXCEEDED` — Jumlah diambil melebihi `remaining_limit`
- `PRESCRIPTION_LOCKED` — Resep berstatus `EXHAUSTED`, `EXPIRED`, atau `ARCHIVED`
- `ALREADY_VOIDED` — Transaksi histori sudah pernah di-void
- `VERSION_CONFLICT` (`HTTP 409`) — **Penting untuk Sync Desktop + Mobile!** Terjadi bila perangkat lain (mis. PC kasir & HP) mengubah resep yang sama di saat bersamaan. UI wajib menampilkan pesan *"Data resep baru saja diperbarui dari perangkat lain. Memuat ulang data terbaru..."* lalu otomatis memanggil ulang `getPrescriptionById`.
- `NETWORK_ERROR` — Backend tidak terjangkau (tampilkan banner koneksi offline & tombol Coba Lagi).

---

## 2. Model Data Utama (Sesuai PRD v2)

> **Catatan Privasi:** Seluruh data contoh di bawah dan di `src/mocks/seedData.js` **wajib menggunakan nama & identitas fiktif**, bukan data pasien asli.

### A. Resep / Indeks Pasien (`prescriptions`)
| Field | Tipe | Keterangan |
| :--- | :--- | :--- |
| `id` | `string` (UUID) | ID unik resep |
| `prescription_no` | `string \| null` | Opsional, contoh: `RX-2026-001` |
| `patient_name` | `string` | Nama lengkap pasien (wajib, diindeks untuk pencarian `< 3 detik`) |
| `patient_identifier` | `string \| null` | Pembeda opsional untuk nama ganda (mis. `1992-05-14` atau `HP •••• 2460`) |
| `notes` | `string \| null` | Catatan resep / aturan pakai umum |
| `expires_at` | `string \| null` | Tanggal kedaluwarsa opsional (`YYYY-MM-DD`) |
| `status` | `enum` | `'ACTIVE' \| 'EXHAUSTED' \| 'EXPIRED' \| 'ARCHIVED'` |
| `version` | `number` | Optimistic lock counter (`1, 2, 3...`) untuk mencegah konflik sync Desktop ↔ Mobile |
| `created_at` | `string` (ISO-8601) | Waktu dibuat |
| `updated_at` | `string` (ISO-8601) | Waktu pembaruan terakhir |
| `items` | `PrescriptionItem[]` | Daftar obat beserta limitnya |

### B. Item Obat dalam Resep (`prescription_items`)
| Field | Tipe | Keterangan |
| :--- | :--- | :--- |
| `id` | `string` | ID unik item obat dalam resep |
| `prescription_id` | `string` | Relasi ke `prescriptions.id` |
| `medicine_name` | `string` | Nama obat + kekuatan (contoh: `Paracetamol 500mg`) |
| `unit` | `string` | Satuan (default: `Tab`, bisa `Kapsul`, `Strip`, `Botol`) |
| `dosage_notes` | `string \| null` | Aturan pakai opsional (contoh: `3x1 sesudah makan`) |
| `initial_limit` | `number` (`> 0`) | Batas/kuota awal obat yang diresepkan |
| `remaining_limit` | `number` (`>= 0`) | Sisa limit saat ini (selalu `>= 0` dan `<= initial_limit`) |

**Contoh Payload `Prescription`:**
```json
{
  "id": "rx-001",
  "prescription_no": "RX-2612-001",
  "patient_name": "Budi Santoso",
  "patient_identifier": "HP •••• 0101",
  "notes": "Ambil bertahap sesuai jadwal kontrol bulanan",
  "expires_at": "2027-02-28",
  "status": "ACTIVE",
  "version": 3,
  "created_at": "2026-12-20T09:15:00+07:00",
  "updated_at": "2026-12-24T14:30:00+07:00",
  "items": [
    {
      "id": "rxi-001",
      "prescription_id": "rx-001",
      "medicine_name": "Amlodipine 5mg",
      "unit": "Tab",
      "dosage_notes": "1x1 pagi hari",
      "initial_limit": 30,
      "remaining_limit": 20
    },
    {
      "id": "rxi-002",
      "prescription_id": "rx-001",
      "medicine_name": "Metformin 500mg",
      "unit": "Tab",
      "dosage_notes": "2x1 sesudah makan",
      "initial_limit": 60,
      "remaining_limit": 40
    }
  ]
}
```

### C. Header Histori Pengambilan (`dispensing_logs`) & Rincian (`dispensing_log_items`)
```json
{
  "id": "log-001",
  "prescription_id": "rx-001",
  "prescription_no": "RX-2612-001",
  "patient_name": "Budi Santoso",
  "patient_identifier": "HP •••• 0101",
  "dispensed_at": "2026-12-24T14:30:12+07:00",
  "operator_name": "Apt. Rina",
  "notes": "Diambil langsung oleh pasien",
  "status": "COMPLETED",
  "void_reason": null,
  "voided_at": null,
  "voided_by": null,
  "items": [
    {
      "id": "logi-001",
      "dispensing_log_id": "log-001",
      "prescription_item_id": "rxi-001",
      "medicine_name": "Amlodipine 5mg",
      "unit": "Tab",
      "qty_taken": 10,
      "remaining_after": 20
    }
  ]
}
```

---

## 3. Kontrak Endpoint Backend (REST API untuk Sync Desktop + Mobile) & Padanan Tauri Command

| Operasi Service Frontend | REST API (Utama untuk Sync Desktop & Mobile) | Padanan Tauri Command (Opsional) |
| :--- | :--- | :--- |
| `getPrescriptions({ search, status })` | `GET /prescriptions?search=&status=` | `get_prescriptions` |
| `getPrescriptionById(id)` | `GET /prescriptions/:id` | `get_prescription_by_id` |
| `createPrescription(payload)` | `POST /prescriptions` | `create_prescription` |
| `updatePrescription(id, payload)` | `PATCH /prescriptions/:id` | `update_prescription` |
| `archivePrescription(id)` | `POST /prescriptions/:id/archive` | `archive_prescription` |
| `dispensePrescription(prescriptionId, payload)` | `POST /prescriptions/:id/dispense` | `dispense_prescription` |
| `getDispensingLogs({ prescriptionId, search, medicine, dateFrom, dateTo, status })` | `GET /dispensing-logs?...` | `get_dispensing_logs` |
| `voidDispensingLog(logId, { reason, operator_name })` | `POST /dispensing-logs/:id/void` | `void_dispensing_log` |
| `getDashboardSummary({ range })` | `GET /dashboard/summary?range=7d` | `get_dashboard_summary` |

### Payload `dispensePrescription` (Atomik + Optimistic Lock)
```json
{
  "expected_version": 3,
  "operator_name": "Apt. Rina",
  "notes": "Pengambilan rutin",
  "items": [
    { "prescription_item_id": "rxi-001", "qty_taken": 3 }
  ]
}
```

---

## 4. Aturan Logika di Mock Service (Wajib Identik dengan Backend)
1. **Validasi `dispensePrescription`:**
   - Cek status resep harus `'ACTIVE'` dan belum melewati `expires_at`.
   - Cek `expected_version === prescription.version` (jika tidak cocok → kembalikan `code: 'VERSION_CONFLICT'`).
   - Minimal 1 item dipilih dengan `qty_taken > 0`.
   - Untuk setiap item: pastikan `Number.isInteger(qty_taken)` dan `qty_taken <= item.remaining_limit`. Jika ada 1 saja item yang melanggar, **batalkan seluruh transaksi** (prinsip atomik — jangan mengurangi sebagian!).
   - Jika semua valid: kurangi `remaining_limit`, naikkan `version += 1`, perbarui `updated_at`, buat 1 `dispensing_logs` dengan timestamp `new Date().toISOString()`, dan jika seluruh item pada resep memiliki `remaining_limit === 0`, ubah `status` menjadi `'EXHAUSTED'`.
2. **Validasi `voidDispensingLog`:**
   - Wajib memiliki `reason` (minimal 5 karakter).
   - Cek log belum berstatus `'VOIDED'`.
   - Ubah status log menjadi `'VOIDED'`, isi `void_reason`, `voided_at`, `voided_by`.
   - Kembalikan `remaining_limit` pada setiap `prescription_item` sebesar `qty_taken` (dibatasi tidak melebihi `initial_limit`), naikkan `prescription.version += 1`.
   - Jika status resep sebelumnya `'EXHAUSTED'` dan belum kedaluwarsa/diarsipkan, kembalikan status resep ke `'ACTIVE'`.
3. **Evaluasi Kedaluwarsa Otomatis:**
   - Saat membaca daftar/detail resep, jika `expires_at` sudah lebih kecil dari tanggal hari ini dan status masih `'ACTIVE'`, tampilkan/set sebagai `'EXPIRED'` sehingga dispensing otomatis terkunci.

---

## 5. Seed Mock Data Baru (`src/mocks/seedData.js`)
Buat data fiktif yang langsung menguji seluruh kriteria penerimaan PRD v2:
- **8–10 Resep Pasien Fiktif**, termasuk:
  - **2 pasien dengan nama sama** (mis. dua orang bernama `Andi Pratama`) tetapi berbeda `patient_identifier` (`Lahir 12/03/1990` vs `HP •••• 8841`) untuk menguji pembeda nama ganda.
  - **Resep Aktif** dengan beberapa obat (salah satu item sudah `remaining_limit = 0` sementara item lain masih bersisa, untuk menguji penguncian per item).
  - **Resep dengan sisa limit 7 dari 10** (siap langsung menguji acceptance criteria: ambil 3 → sisa 4, coba ambil 8 → ditolak!).
  - **1 Resep Berstatus `EXHAUSTED` (Habis)** di mana semua item `remaining_limit === 0`.
  - **1 Resep Berstatus `EXPIRED` (Kedaluwarsa)** untuk menguji penguncian dispensing.
  - **1 Resep Berstatus `ARCHIVED` (Arsip/Nonaktif)** yang masih memiliki histori pengambilan lama.
- **10–12 Entri `dispensing_logs`** lintas beberapa hari lengkap dengan timestamp WIB, termasuk **1 entri berstatus `VOIDED`** lengkap dengan alasan koreksi.

---

## 6. Pembaruan Revisi v2.1 — Entitas Baru, Relasi Stok Atomik, Kopi Resep & Tren Per Obat

Storage key mock lokal diperbarui ke `apotek_v2_1_store` (dengan `apotek_v2_pharmacy_profile` terpisah untuk profil kop surat apotek).

### Kode Error Tambahan (`ERROR_CODES`)
- `DUPLICATE_NIK` — NIK / identitas pasien sudah terdaftar pada pasien lain (`createPatient` / `updatePatient`).
- `INSUFFICIENT_STOCK` — Stok obat master (`medicines.stock_qty`) tidak mencukupi untuk memenuhi jumlah pengambilan (`dispensePrescription`).

### A. Indeks Pasien (`patients`)
| Field | Tipe | Keterangan |
| :--- | :--- | :--- |
| `id` | `string` (UUID) | ID unik pasien |
| `nik` | `string` (unik) | 16 digit NIK atau string identitas unik |
| `name` | `string` | Nama lengkap pasien |
| `birth_date` | `string \| null` | Tanggal lahir opsional (`YYYY-MM-DD`) |
| `phone` | `string \| null` | Nomor telepon opsional |
| `address` | `string \| null` | Alamat opsional |
| `created_at` | `string` (ISO-8601) | Waktu dibuat (WIB) |
| `updated_at` | `string` (ISO-8601) | Waktu pembaruan terakhir (WIB) |

### B. Indeks Obat (`medicines`) & Faktur Pembelian (`medicine_purchases`)
| Entitas | Field | Tipe | Keterangan |
| :--- | :--- | :--- | :--- |
| `medicines` | `id`, `name`, `unit`, `stock_qty` (`>= 0`), `updated_at` | object | Katalog master obat & saldo stok terkini |
| `medicine_purchases` | `id`, `medicine_id`, `medicine_name`, `invoice_no`, `qty` (`> 0`), `purchase_date` (`YYYY-MM-DD`), `created_at` | object | Histori faktur pembelian masuk; otomatis menambah `stock_qty` atau membuat obat baru bila belum ada |

### C. Profil Apotek (`pharmacy_profile`)
Dipakai sebagai kop resmi **Kopi Resep**:
```json
{
  "pharmacy_name": "Apotek Sehat Sentosa",
  "address": "Jl. Diponegoro No. 48, Bandung 40115",
  "phone": "(022) 555-0194",
  "sia_no": "SIA 442/0182/DINKES/2026",
  "pharmacist_name": "Apt. Rina Kusuma, S.Farm.",
  "sipa_no": "SIPA 19910514/2026/0419"
}
```

### D. Relasi Tambahan & Aturan Atomik v2.1
- `prescriptions` menambahkan `patient_id` (`string | null`) dan `patient_nik` (`string | null`). Pencarian resep ikut mencocokkan `patient_nik`.
- `prescription_items` dan `dispensing_log_items` menambahkan `medicine_id` (`string | null`, opsional).
- `dispensing_logs` menambahkan `patient_id` (`string | null`) dan `patient_nik` (`string | null`).
- **`dispensePrescription`:** selain memvalidasi dan mengurangi `remaining_limit` resep, wajib memvalidasi `stock_qty >= qty_taken` (jika obat terhubung di `medicines`) dan mengurangi `stock_qty` secara atomik agar tidak pernah negatif. Bila gagal karena `INSUFFICIENT_STOCK`, seluruh transaksi dibatalkan tanpa mutasi sebagian.
- **`voidDispensingLog`:** mengembalikan `remaining_limit` resep **sekaligus** mengembalikan `stock_qty` pada obat terkait di `medicines`.
- **`updatePatient`:** menjaga sinkronisasi `patient_name` dan `patient_nik` di header `prescriptions` terkait tanpa mengubah snapshot historis `dispensing_logs`.

### E. Endpoint REST & Padanan Tauri Command Tambahan (v2.1)
| Operasi Service Frontend | REST API | Padanan Tauri Command |
| :--- | :--- | :--- |
| `getPatients({ search })` | `GET /patients?search=` | `get_patients` |
| `getPatientById(id)` | `GET /patients/:id` | `get_patient_by_id` |
| `createPatient(payload)` | `POST /patients` | `create_patient` |
| `updatePatient(id, payload)` | `PATCH /patients/:id` | `update_patient` |
| `getMedicines({ search })` | `GET /medicines?search=` | `get_medicines` |
| `addMedicinePurchase(payload)` | `POST /medicine-purchases` | `add_medicine_purchase` |
| `getMedicinePurchases({ medicineId, search })` | `GET /medicine-purchases?medicineId=&search=` | `get_medicine_purchases` |
| `getPharmacyProfile()` | `GET /settings/pharmacy-profile` | `get_pharmacy_profile` |
| `updatePharmacyProfile(payload)` | `PATCH /settings/pharmacy-profile` | `update_pharmacy_profile` |
| `getMedicineTrend({ range, medicineId, limit })` | `GET /dashboard/medicine-trend?range=7d&medicineId=` | `get_medicine_trend` |

### F. Response `GET /dashboard/medicine-trend`
```json
{
  "ok": true,
  "data": {
    "range": "7d",
    "startDate": "2026-12-21",
    "endDate": "2026-12-27",
    "dates": [{ "date": "2026-12-21", "label": "21 Des", "weekday": "Sen" }],
    "availableMedicines": [{ "id": "med-003", "name": "Paracetamol 500mg", "unit": "Tab", "total_units": 3 }],
    "series": [
      {
        "medicine_id": "med-003",
        "medicine_name": "Paracetamol 500mg",
        "unit": "Tab",
        "total_units": 3,
        "data": [0, 0, 0, 0, 0, 0, 3]
      }
    ]
  }
}
```
Hanya menghitung transaksi berstatus `COMPLETED` (`VOIDED` dikecualikan).
