# SOFTWARE DESIGN DOCUMENT (SDD)
# APOTEK MANDALA MEDIKA — BACKEND, DATA, INTEGRATION, DEPLOYMENT

**Dokumen:** SDD-BACKEND.md  
**Versi:** 1.0 — Implementation Baseline  
**Tanggal:** 28 Desember 2026  
**Repository:** `https://github.com/inouerakan/apotek`  
**Target implementor:** Claude Code  
**Product owner:** Apotek Mandala Medika  
**Status:** Baseline implementasi; keputusan operasional yang belum dikonfirmasi ditandai `ASSUMPTION` dan wajib dicatat, bukan ditebak diam-diam.

---

## 0. Instruksi utama untuk Claude Code

Anda bertindak sebagai **lead implementor** untuk menyelesaikan backend dan integrasi aplikasi Apotek Mandala Medika sampai siap UAT. Dokumen ini adalah kontrak implementasi. Jangan berhenti pada scaffold, mock endpoint, atau dokumentasi saja. Implementasikan, jalankan migration, test, integrasikan frontend, siapkan deployment, backup/restore, dan dokumentasikan cara menjalankan semuanya.

### 0.1 Aturan kerja wajib

1. **Audit sebelum mengubah.** Baca `README.md`, seluruh `docs/`, `src/services/`, `src/pages/`, komponen resep/obat/struk, `src-tauri/`, `package.json`, dan konfigurasi yang relevan. Petakan fitur yang sudah ada, kontrak service, komponen cetak, serta perubahan minimum yang diperlukan.
2. **Jangan merusak frontend yang sudah ada.** Pertahankan React + Vite + Tailwind + Tauri v2 dan visual yang sudah dibuat. Refactor hanya bila dibutuhkan untuk menghubungkan API atau menambah kebutuhan yang disepakati.
3. **Buat branch kerja baru** dari `main`, gunakan nama `feature/backend-pharmacy-system`. Jangan commit langsung ke `main`, jangan push, merge, deploy, atau mengubah production tanpa persetujuan owner.
4. **Backend menjadi sumber kebenaran.** Semua perhitungan uang, stok, batch, limit resep, status pembayaran, role/permission, dan nomor dokumen wajib divalidasi/dihitung server-side. Client tidak boleh menjadi sumber kebenaran transaksi.
5. **Gunakan modular monolith**, bukan microservices. Jangan menambah Redis, message broker, Kubernetes, atau layanan berbayar yang belum diperlukan.
6. **Tidak ada data pasien asli di seed, test, screenshot, fixture, atau log.** Gunakan data fiktif. Jangan commit `.env`, token, credential, backup database, atau data produksi.
7. **Jangan mengarang keputusan klinis.** Aplikasi mencatat instruksi dokter; tidak memberi rekomendasi dosis, substitusi, diagnosis, atau keputusan terapi otomatis.
8. **No silent delete.** Transaksi finansial, resep, stok, dan audit tidak dihapus permanen lewat UI/API normal. Gunakan void, reversal, archive, atau correction dengan alasan dan audit trail.
9. **Setiap milestone harus punya bukti.** Jalankan formatter/linter, typecheck, unit/integration tests, migration test, build, dan smoke test yang relevan. Catat command dan hasil sebenarnya. Jangan mengklaim lulus jika belum dijalankan.
10. **Jangan menandai selesai hanya karena build berhasil.** Uji alur end-to-end, konflik multi-device, double submit, stok habis, void, backup, dan restore.
11. **Jika spesifikasi belum pasti:** terapkan asumsi aman yang ditulis di dokumen ini, tandai sebagai `ASSUMPTION` di `docs/DECISIONS.md`, dan minta owner mengonfirmasi sebelum production/UAT. Jangan memblokir implementasi seluruh modul karena satu pertanyaan yang dapat dikonfigurasi.
12. **Jaga kompatibilitas kontrak.** Frontend saat ini menggunakan wrapper `{ ok: true, data }` dan `{ ok: false, code, error }`. Pertahankan wrapper tersebut.

### 0.2 Definisi selesai

Implementasi baru boleh disebut **UAT-ready** bila:

- Backend berjalan pada lingkungan staging dengan PostgreSQL.
- Migration dari database kosong berhasil dan dapat diulang secara aman.
- Login, refresh session, logout, RBAC, dan audit log berfungsi.
- Modul pasien/No. RM, obat, harga, supplier, pembelian, batch stok, resep berkala, konsultasi, POS, struk, salinan resep, laporan, export, dan backup telah terintegrasi.
- Tidak ada transaksi yang dapat membuat stok atau limit resep negatif.
- Idempotency dan row locking terbukti melalui tes konkuren.
- Dokter tidak dapat memperoleh harga modal, margin, laba, atau endpoint keuangan meskipun memanggil API secara langsung.
- Desktop dan Android dapat mengakses data server yang sama melalui HTTPS.
- Backup terenkripsi berhasil dibuat dan **restore drill** berhasil ke database terpisah.
- Semua acceptance test pada bagian 17 lulus.
- Dokumentasi `.env.example`, deployment, operator, backup, restore, dan troubleshooting tersedia.

---

## 1. Ringkasan sistem

Apotek Mandala Medika membutuhkan aplikasi operasional apotek lintas perangkat untuk mengelola pasien berdasarkan Nomor Rekam Medis, resep dokter, pengambilan obat, katalog obat, stok per batch, pembelian berdasarkan faktur, harga jual dan margin internal, POS, biaya konsultasi, struk, salinan resep, laporan, serta backup.

### 1.1 Platform

- **Frontend:** React 19 + Vite + Tailwind CSS; pertahankan codebase saat ini.
- **Desktop:** Tauri 2, target utama Windows `.exe`/installer.
- **Android:** Tauri 2 Android `.apk`.
- **Web preview/admin:** Vite build yang sama dapat diakses lewat browser jika tetap diperlukan.
- **Backend:** Node.js LTS + TypeScript + Fastify.
- **Database:** PostgreSQL.
- **ORM/migrations:** Drizzle ORM + Drizzle Kit.
- **Validation:** Zod.
- **Deployment:** Linux VPS, Nginx reverse proxy, HTTPS.
- **Timezone operasional:** `Asia/Jakarta`; simpan timestamp sebagai `timestamptz` UTC di database dan tampilkan dalam WIB.

### 1.2 Arsitektur tingkat tinggi

```mermaid
flowchart TB
  subgraph Clients[Client Applications]
    WEB[Web Preview]
    DESKTOP[Tauri Desktop Windows]
    ANDROID[Tauri Android]
  end
  WEB --> HTTPS[HTTPS REST API]
  DESKTOP --> HTTPS
  ANDROID --> HTTPS
  HTTPS --> API[Fastify Modular Monolith]
  API --> AUTH[Auth and RBAC]
  API --> DOMAIN[Domain Services]
  DOMAIN --> DB[(PostgreSQL)]
  DOMAIN --> FILES[Private File Storage]
  API --> JOBS[Scheduled Jobs]
  JOBS --> BACKUP[Encrypted Backup]
  BACKUP --> DRIVE[Google Drive Offsite]
  BACKUP --> LOCAL[Admin Offline Download]
```

### 1.3 Prinsip arsitektur

- PostgreSQL di VPS adalah database utama tunggal.
- Desktop, Android, dan web menggunakan REST API yang sama.
- Client hanya menyimpan access token/session metadata, preferensi, dan cache baca yang aman. Tidak ada transaksi offline yang otomatis disinkronkan pada MVP.
- Semua write penting melewati domain service dan database transaction.
- Gunakan modular monolith dengan modul domain yang terpisah secara kode, tetapi satu proses deployment.
- Jangan mengakses database langsung dari frontend/Tauri.
- File dokumen yang dapat diregenerasi sebaiknya disimpan sebagai template/snapshot metadata; file export/backup diletakkan di private storage dan memiliki masa retensi.

---

## 2. Kondisi repository dan batas refactor

Repository `inouerakan/apotek` saat audit memiliki:

- React 19, Vite 8, Tailwind CSS 4, Motion, Tauri 2.
- Halaman: `Prescriptions`, `Patients`, `Medicines`, `History`, `Dashboard`.
- Service layer: `config.js`, `apiClient.js`, `patientService.js`, `medicineService.js`, `prescriptionService.js`, `dispensingService.js`, `dashboardService.js`, `pharmacyProfileService.js`, `store.js`.
- Driver `MOCK | HTTP | TAURI`; mode MOCK memakai localStorage.
- Kontrak `docs/DATA_CONTRACT.md` yang sudah mendefinisikan sebagian endpoint pasien, obat, resep, dispensing, histori, dan dashboard.
- Tauri 2 sudah ada di `src-tauri`; backend Rust belum menjadi backend bisnis.
- Komponen salinan resep/apograph sudah ada di `CopyPrescriptionDocument.jsx`.
- `DispensingReceiptModal.jsx` saat ini mencetak salinan resep, bukan struk POS retail.
- `MedicinePurchaseModal.jsx` saat ini mencatat satu obat per submit; perlu diperluas menjadi faktur multi-item.

### 2.1 Strategi kompatibilitas

- Pertahankan service frontend sebagai facade. Implementasikan backend mengikuti endpoint yang sudah ada agar integrasi tidak memerlukan rewrite UI besar.
- Tambahkan service frontend baru untuk auth, pricing, supplier/purchase invoice, inventory, sales/POS, export, dan backup.
- Ganti data driver produksi menjadi `HTTP`; jangan memakai `TAURI` sebagai sumber data pusat.
- `MOCK` tetap tersedia untuk demo/pengembangan UI. Pastikan mode MOCK tidak pernah aktif di build production.
- Jangan menghapus mock sampai semua halaman telah menggunakan HTTP dan tes integrasi selesai.
- Profil apotek default yang ada di `src/services/config.js` hanya boleh menjadi fixture/dev default. Data produksi berasal dari `pharmacy_settings` di server.
- Audit dan hilangkan hardcoded identitas apotek, contoh pasien, nomor izin, dan harga dummy dari produksi.

---

## 3. Keputusan domain dan asumsi operasional

Keputusan yang berasal dari kebutuhan owner:

1. Resep dibuat berdasarkan **No. Rekam Medis (No. RM)** pasien.
2. Tanggal resep dapat diinput/backdate terpisah dari waktu pencatatan aktual.
3. Apotek mengelola harga masuk, margin, dan laba; informasi keuangan internal tidak boleh terlihat role dokter.
4. Margin dapat ditentukan dalam mode persentase atau nominal.
5. Struk pembelian retail dibuat terpisah dari salinan resep.
6. Aturan pakai obat berupa teks bebas dengan histori/saran input, bukan pilihan tetap yang membatasi.
7. Dokter dapat melihat stok obat dan membuat resep untuk pasien tertentu; dokter tidak melihat harga modal/margin/laba.
8. Pembelian obat dicatat per faktur yang berisi beberapa item obat.
9. Filter stok menyediakan pilihan hanya tersedia dan menampilkan habis saat filter dipilih.
10. Biaya konsultasi dapat dikelola dan diubah oleh apotek, disimpan per resep, ditagihkan satu kali untuk resep tersebut saat penyerahan pertama.
11. Data tersimpan online dan dapat dipantau dari desktop maupun HP.
12. Export laporan dapat difilter berdasarkan transaksi/tanggal; backup harus dapat diunduh offline dan disalin ke Google Drive.
13. Arsip backup triwulanan dibutuhkan.
14. Aplikasi desktop dan Android ditargetkan; desktop `.exe`, Android `.apk`.
15. Prioritas utama adalah ketepatan hitung, konsistensi stok, auditability, dan pemulihan data.

### 3.1 ASSUMPTION yang dipakai agar implementasi dapat berjalan

- **A1 — Resep bulanan:** pilihan owner adalah resep berkala bulanan. Dokter membuat resep untuk pasien dengan periode terapi/coverage bulanan. Sistem mendukung `monthly` schedule dan rentang periode. Perpanjangan bulan berikutnya dibuat sebagai periode/resep lanjutan oleh dokter setelah peninjauan; **jangan auto-generate atau auto-dispense obat tanpa tindakan dokter**.
- **A2 — Biaya konsultasi:** satu biaya konsultasi ditagihkan pada transaksi penyerahan pertama yang berhasil untuk satu resep. Pengambilan lanjutan resep yang sama tidak menagih biaya itu lagi. Void transaksi pertama harus membalikkan pembayaran konsultasi sehingga penyerahan valid berikutnya dapat menagih kembali.
- **A3 — Resep dan stok:** resep dokter tidak mengurangi stok saat disimpan. Stok baru berkurang ketika obat benar-benar diserahkan/di-checkout melalui transaksi dispensing/POS.
- **A4 — Satu sumber pengurangan stok:** `sales`/`sale_items` menjadi transaksi finansial; `stock_movements` menjadi ledger stok; `dispensing_events` menghubungkan penyerahan resep dengan item sale. Jangan mengurangi stok dua kali untuk item resep.
- **A5 — Batch:** pembelian menciptakan batch; penjualan/dispensing mengambil batch FEFO. Jika belum ada tanggal kedaluwarsa, batch tetap dapat dicatat dengan `expiry_date = NULL` dan ditandai agar operator dapat melengkapi.
- **A6 — Role:** empat role awal: `ADMIN`, `PHARMACIST`, `CASHIER`, `DOCTOR`. Permission dapat diatur granular; nama role bukan satu-satunya pemeriksaan.
- **A7 — Identitas pasien:** `medical_record_no` unik dan menjadi identifier operasional. NIK opsional, tidak dipakai sebagai primary lookup utama.
- **A8 — Payment:** metode awal `CASH`, `QRIS`, `TRANSFER`, `DEBIT`, `OTHER`. QRIS dicatat sebagai metode pembayaran manual; tidak ada integrasi payment gateway kecuali diminta kemudian.
- **A9 — Satuan:** setiap master obat memiliki base unit stok. Konversi satuan hanya diperbolehkan jika faktor konversi ditentukan dan diuji. Jangan menganggap strip=10 tablet secara otomatis.
- **A10 — Pajak/diskon:** tidak ada aturan pajak otomatis pada MVP. Diskon hanya dapat diberikan oleh role berizin dan dicatat eksplisit.
- **A11 — Offline:** ketika API tidak terjangkau, aplikasi hanya boleh membaca cache yang tersedia; seluruh write transaksi diblokir. Tidak ada offline POS queue pada MVP.
- **A12 — Data retention:** dokumen transaksi dan audit disimpan sesuai kebijakan pemilik/aturan yang berlaku; jangan membuat penghapusan otomatis untuk data klinis/keuangan.

Semua asumsi di atas wajib ditulis ke `docs/DECISIONS.md` dengan status `ASSUMPTION — owner confirmation required`.

---

## 4. Struktur proyek yang dituju

Pertahankan frontend di root dan tambahkan backend dalam folder `server/`.

```text
apotek/
├── docs/
│   ├── PRD.md
│   ├── SDD-BACKEND.md
│   ├── DATA_CONTRACT.md
│   ├── DECISIONS.md
│   ├── API.md
│   ├── DEPLOYMENT.md
│   ├── BACKUP-RESTORE.md
│   └── UAT-CHECKLIST.md
├── server/
│   ├── package.json
│   ├── tsconfig.json
│   ├── drizzle.config.ts
│   ├── .env.example
│   ├── src/
│   │   ├── app.ts
│   │   ├── server.ts
│   │   ├── config/
│   │   ├── db/
│   │   │   ├── client.ts
│   │   │   ├── schema/
│   │   │   ├── migrations/
│   │   │   └── seed.ts
│   │   ├── plugins/             # auth, cors, rate-limit, request-id, error handler
│   │   ├── common/              # errors, money, pagination, date, idempotency
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── users/
│   │   │   ├── patients/
│   │   │   ├── doctors/
│   │   │   ├── medicines/
│   │   │   ├── pricing/
│   │   │   ├── suppliers/
│   │   │   ├── purchases/
│   │   │   ├── inventory/
│   │   │   ├── prescriptions/
│   │   │   ├── dispensing/
│   │   │   ├── sales/
│   │   │   ├── pharmacy-settings/
│   │   │   ├── reports/
│   │   │   ├── exports/
│   │   │   ├── backups/
│   │   │   └── audit/
│   │   ├── jobs/
│   │   └── utils/
│   └── tests/
├── src/                         # existing React frontend
├── src-tauri/                   # existing Tauri wrapper
├── docker-compose.yml            # local PostgreSQL + API optional
├── .env.example
└── package.json
```

Setiap module mengikuti pola:

- `*.routes.ts` — deklarasi route dan schema request/response.
- `*.schemas.ts` — Zod schemas.
- `*.service.ts` — domain logic/transaksi.
- `*.repository.ts` — query database.
- `*.types.ts` — tipe internal bila diperlukan.
- `*.test.ts` — unit/integration tests.

Route tidak boleh berisi business logic kompleks. Service tidak boleh bergantung pada Fastify request object. Repository tidak boleh memutuskan permission bisnis.

---

## 5. Database design

### 5.1 Konvensi database

- Primary key: UUID (`uuid`), kecuali nomor dokumen yang merupakan human-readable unique identifier terpisah.
- Timestamp: `timestamptz`, simpan UTC. UI format `Asia/Jakarta`.
- Tanggal dokumen/period: `date`.
- Rupiah: `bigint` atau `numeric(18,0)`; **jangan gunakan float/double**.
- Kuantitas stok: `numeric(18,3)` untuk mendukung pecahan bila satuan mengizinkan.
- Margin/markup: `numeric(8,4)` untuk persentase.
- Semua tabel transaksi memiliki `created_at`, `created_by`; tabel yang dapat diedit juga `updated_at`, `updated_by`.
- Gunakan foreign key, unique constraint, check constraint, dan index.
- Gunakan soft archive untuk master data; transaksi posted tidak dihapus.
- Tambahkan `version integer NOT NULL DEFAULT 1` pada resep dan entitas yang memerlukan optimistic concurrency.
- Simpan snapshot nama/nomor dokumen di item transaksi agar dokumen lama tidak berubah ketika master berubah.

### 5.2 Daftar tabel

#### Identity, access, audit

**`users`**
- `id`, `username` unique, `email` nullable unique, `password_hash`, `display_name`, `is_active`, `must_change_password`, `last_login_at`, `created_at`, `updated_at`.
- Jangan simpan password plaintext atau refresh token plaintext.

**`roles`**
- `id`, `code` unique (`ADMIN`, `PHARMACIST`, `CASHIER`, `DOCTOR`), `name`.

**`permissions`**
- `id`, `code` unique, `description`.

**`user_roles`**, **`role_permissions`**
- Relasi many-to-many; dukung lebih dari satu role jika diperlukan.

**`refresh_sessions`**
- `id`, `user_id`, `token_hash`, `device_label`, `expires_at`, `revoked_at`, `created_at`, `last_used_at`.
- Simpan hash refresh token, bukan token asli. Rotasi setiap refresh.

**`audit_logs`**
- `id`, `actor_user_id`, `action`, `entity_type`, `entity_id`, `before_json`, `after_json`, `reason`, `request_id`, `ip_address`, `user_agent`, `created_at`.
- Redact credential, password, token, dan data sensitif yang tidak dibutuhkan. Audit append-only untuk role aplikasi.

#### Master data

**`patients`**
- `id`, `medical_record_no` unique, `name`, `nik` nullable, `birth_date` nullable, `gender` nullable, `phone` nullable, `address` nullable, `notes` nullable, `is_archived`, `created_at`, `created_by`, `updated_at`, `updated_by`.
- Pencarian utama: No. RM, nama, nomor HP; NIK opsional.

**`doctors`**
- `id`, `user_id` unique nullable, `name`, `license_no` nullable, `phone` nullable, `is_active`, `created_at`, `updated_at`.
- Hubungkan user login dokter ke profil dokter.

**`medicine_categories`**
- `id`, `name` unique, `is_active`.

**`units`**
- `id`, `code` unique, `name`, `precision_scale`.

**`medicines`**
- `id`, `sku` nullable unique, `name`, `generic_name` nullable, `brand_name` nullable, `category_id` nullable, `dosage_form` nullable, `strength` nullable, `base_unit_id`, `barcode` nullable, `min_stock` numeric, `is_active`, `created_at`, `updated_at`.
- Jangan menyimpan satu `stock_qty` sebagai satu-satunya catatan stok. Saldo harus dapat direkonsiliasi dari batch/movement.

**`medicine_unit_conversions`**
- `id`, `medicine_id`, `from_unit_id`, `to_base_factor numeric(18,3)`, `is_active`.
- Conversion factor harus eksplisit per obat. Jangan global assume.

**`medicine_prices`**
- `id`, `medicine_id`, `purchase_cost` bigint, `selling_price` bigint, `markup_mode` enum `PERCENT|NOMINAL`, `markup_value` numeric, `effective_from`, `effective_to` nullable, `created_by`, `created_at`.
- Harga aktif tidak boleh overlap untuk obat yang sama.

**`medicine_price_history`** dapat diwujudkan sebagai versi immutable di `medicine_prices`; setiap perubahan membuat row baru, tidak overwrite nilai historis.

**`suppliers`**
- `id`, `name`, `phone`, `email`, `address`, `tax_id` nullable, `is_active`, timestamps.

#### Procurement dan inventory

**`purchase_invoices`**
- `id`, `invoice_no`, `supplier_id` nullable, `supplier_invoice_no`, `purchase_date`, `received_at`, `status` (`DRAFT|POSTED|VOIDED`), `subtotal_cost`, `discount_amount`, `grand_total_cost`, `notes`, `posted_at`, `posted_by`, `created_at`, `created_by`.
- `invoice_no` internal unique; supplier invoice number boleh berulang antar supplier, tetapi cegah duplikasi untuk supplier yang sama bila nomor tersedia.

**`purchase_invoice_items`**
- `id`, `purchase_invoice_id`, `medicine_id`, `medicine_name_snapshot`, `unit_id`, `qty`, `unit_cost`, `line_discount`, `line_total`, `batch_no` nullable, `expiry_date` nullable.
- Nama obat dicatat per baris/faktur sebagai snapshot.

**`inventory_batches`**
- `id`, `medicine_id`, `purchase_invoice_item_id` nullable, `batch_no` nullable, `expiry_date` nullable, `received_qty`, `remaining_qty`, `unit_cost`, `status`, timestamps.
- Check `remaining_qty >= 0 AND remaining_qty <= received_qty`.

**`stock_movements`** (append-only ledger)
- `id`, `medicine_id`, `batch_id` nullable, `movement_type` (`PURCHASE_IN|SALE_OUT|DISPENSE_OUT|RETURN_IN|ADJUSTMENT_IN|ADJUSTMENT_OUT|VOID_REVERSAL|OPENING_BALANCE`), `quantity_delta`, `unit_cost_snapshot`, `reference_type`, `reference_id`, `reason`, `actor_user_id`, `created_at`.
- Pergerakan stok yang membalik transaksi harus memiliki referensi reversal yang jelas; jangan menghapus movement lama.

**`inventory_adjustments`**
- `id`, `adjustment_no`, `status`, `reason`, `created_by`, `posted_by`, `posted_at`, timestamps.

**`inventory_adjustment_items`**
- `id`, `adjustment_id`, `medicine_id`, `batch_id` nullable, `system_qty`, `counted_qty`, `delta_qty`.

#### Prescription and dispensing

**`prescriptions`**
- `id`, `prescription_no` unique, `patient_id`, `doctor_id`, `prescription_date date`, `recorded_at timestamptz`, `valid_until date` nullable, `period_start date` nullable, `period_end date` nullable, `repeat_schedule` (`ONCE|MONTHLY`) default `ONCE`, `parent_prescription_id` nullable, `consultation_fee_snapshot` bigint default 0, `consultation_fee_status` (`UNBILLED|BILLED|REVERSED|WAIVED`), `notes`, `status` (`DRAFT|ACTIVE|PARTIALLY_DISPENSED|COMPLETED|EXPIRED|ARCHIVED|CANCELLED`), `version`, `created_by`, timestamps.
- `prescription_date` boleh backdate; `recorded_at` otomatis dan tidak dapat diedit lewat API normal.
- Dokter hanya boleh akses resep miliknya kecuali diberi permission khusus.
- `MONTHLY` menandakan jadwal/periode bulanan; bukan auto-repeat tanpa review dokter.

**`prescription_items`**
- `id`, `prescription_id`, `medicine_id` nullable (untuk input manual/obat belum ada master), `medicine_name_snapshot`, `unit_id` nullable, `unit_label_snapshot`, `dosage_instruction`, `quantity_prescribed numeric(18,3)`, `quantity_dispensed numeric(18,3) default 0`, `quantity_remaining` derived/stored with invariant, `notes`, `sort_order`.
- Check `quantity_prescribed > 0`, `quantity_dispensed >= 0`, `quantity_dispensed <= quantity_prescribed`.
- Untuk dispensing partial, sisa dihitung dari prescribed - dispensed. Semua update tetap di transaction dengan lock.

**`dosage_instruction_history`**
- `id`, `doctor_id` nullable, `instruction_text`, `normalized_text`, `use_count`, `last_used_at`, `created_at`.
- Histori dapat menjadi saran autocomplete. Jangan memaksa dokter memilih template.
- Endpoint suggestion hanya mengembalikan teks instruksi, tidak menyimpulkan dosis.

**`dispensing_events`**
- `id`, `prescription_id`, `sale_id`, `event_no`, `dispensed_at`, `dispensed_by`, `notes`, `status` (`COMPLETED|VOIDED`), `void_reason`, `voided_at`, `voided_by`, `idempotency_key`, `created_at`.
- Satu event mewakili satu kunjungan/penyerahan resep. Bisa sebagian.

**`dispensing_event_items`**
- `id`, `dispensing_event_id`, `prescription_item_id`, `medicine_id` nullable, `qty_dispensed`, `unit_label_snapshot`, `remaining_after`.

#### POS and payment

**`sales`**
- `id`, `receipt_no` unique, `patient_id` nullable, `prescription_id` nullable, `sale_type` (`RETAIL|PRESCRIPTION|MIXED`), `status` (`DRAFT|PAID|VOIDED|REFUNDED`), `sold_at`, `cashier_user_id`, `subtotal`, `discount_total`, `consultation_fee`, `grand_total`, `amount_paid`, `change_amount`, `payment_status`, `notes`, `void_reason`, `voided_at`, `voided_by`, `idempotency_key`, timestamps.
- Semua nilai rupiah integer.
- `grand_total = subtotal - discount_total + consultation_fee` sesuai aturan MVP; pajak tidak dihitung otomatis.
- `amount_paid >= grand_total` untuk CASH; untuk metode non-cash, amount_paid mengikuti nilai yang dikonfirmasi.

**`sale_items`**
- `id`, `sale_id`, `medicine_id`, `medicine_name_snapshot`, `sku_snapshot`, `unit_label_snapshot`, `qty`, `unit_selling_price`, `unit_cost_snapshot`, `line_discount`, `line_total`, `source_prescription_item_id` nullable.
- `unit_cost_snapshot` hanya bisa dibaca role finance/admin/apoteker berizin. Jangan masukkan field ini dalam DTO kasir/dokter.

**`sale_payments`**
- `id`, `sale_id`, `method`, `amount`, `reference_no` nullable, `paid_at`, `created_by`.
- Dukung split payment secara data model, meski UI awal boleh hanya satu metode.

**`sale_voids`**
- `id`, `sale_id`, `reason`, `reversed_amount`, `created_by`, `created_at`.
- Void harus membalikkan stock movements, batch remaining, prescription dispensed qty, dispensing event, dan consultation fee status secara konsisten.

#### Settings, exports, backups

**`pharmacy_settings`**
- Satu row aktif: `pharmacy_name`, `address`, `phone`, `sia_no`, `pharmacist_name`, `sipa_no`, `receipt_footer`, `receipt_paper_width`, `default_consultation_fee`, `currency`, timestamps.
- Nomor izin dan profil harus diisi owner; jangan hardcode contoh palsu sebagai data produksi.

**`consultation_fee_history`** (opsional bila settings versioning tidak cukup)
- `id`, `fee_amount`, `effective_from`, `effective_to`, `created_by`, `created_at`.

**`export_jobs`**
- `id`, `requested_by`, `export_type`, `filters_json`, `format`, `status`, `file_key`, `expires_at`, `created_at`, `completed_at`, `error_message`.

**`backup_runs`**
- `id`, `backup_type` (`DAILY|WEEKLY|QUARTERLY|MANUAL`), `status`, `storage_target`, `file_key`, `checksum_sha256`, `size_bytes`, `started_at`, `completed_at`, `created_by`, `error_message`.

**`idempotency_keys`**
- `id`, `scope`, `key`, `request_hash`, `response_json`, `status_code`, `created_at`, `expires_at`.
- Unique `(scope,key)`. Same key + same request returns response awal; same key + different request returns conflict.

### 5.3 ERD ringkas

```mermaid
erDiagram
  USERS ||--o{ USER_ROLES : has
  ROLES ||--o{ USER_ROLES : assigned
  ROLES ||--o{ ROLE_PERMISSIONS : grants
  PERMISSIONS ||--o{ ROLE_PERMISSIONS : included
  USERS ||--o{ AUDIT_LOGS : performs
  PATIENTS ||--o{ PRESCRIPTIONS : receives
  DOCTORS ||--o{ PRESCRIPTIONS : writes
  PRESCRIPTIONS ||--|{ PRESCRIPTION_ITEMS : contains
  MEDICINES ||--o{ PRESCRIPTION_ITEMS : references
  SUPPLIERS ||--o{ PURCHASE_INVOICES : supplies
  PURCHASE_INVOICES ||--|{ PURCHASE_INVOICE_ITEMS : contains
  MEDICINES ||--o{ PURCHASE_INVOICE_ITEMS : purchased
  PURCHASE_INVOICE_ITEMS ||--o{ INVENTORY_BATCHES : receives
  MEDICINES ||--o{ INVENTORY_BATCHES : stored
  INVENTORY_BATCHES ||--o{ STOCK_MOVEMENTS : movement
  MEDICINES ||--o{ STOCK_MOVEMENTS : ledger
  SALES ||--|{ SALE_ITEMS : contains
  SALES ||--o{ SALE_PAYMENTS : paid_by
  PRESCRIPTIONS ||--o{ DISPENSING_EVENTS : dispensed
  SALES ||--o{ DISPENSING_EVENTS : linked_sale
  DISPENSING_EVENTS ||--|{ DISPENSING_EVENT_ITEMS : contains
  PRESCRIPTION_ITEMS ||--o{ DISPENSING_EVENT_ITEMS : fulfilled
```

---

## 6. Money, pricing, stock and calculation rules

### 6.1 Money

- Gunakan integer rupiah di semua request/response transaksi (`35000`), bukan string berformat `Rp35.000` dan bukan float.
- Format rupiah hanya dilakukan di UI/renderer.
- Backend menghitung ulang semua line total dan grand total; abaikan nominal total yang dikirim client.
- Validasi overflow dan batas nominal.
- Simpan snapshot harga jual dan harga pokok pada sale item.

### 6.2 Pricing

Field `markup_mode`:

- `PERCENT`: markup atas harga pokok, contoh cost 10.000, markup 20% => selling price 12.000.
- `NOMINAL`: tambahan nominal atas harga pokok, contoh cost 10.000, nominal 2.500 => selling price 12.500.

Formula:

```text
PERCENT: selling_price = round_half_up(purchase_cost * (1 + markup_value / 100))
NOMINAL: selling_price = purchase_cost + markup_value
profit_per_unit = selling_price - purchase_cost
 gross_margin_percent = (profit_per_unit / selling_price) * 100
```

- Jelaskan di UI bahwa persentase pada mode pricing adalah **markup**, bukan gross margin.
- `round_half_up` harus eksplisit dan diuji. Jangan gunakan JS floating point untuk final monetary calculation; lakukan di server dengan decimal library atau integer arithmetic yang aman.
- Perubahan harga menciptakan versi harga baru dengan `effective_from`; transaksi lama tetap memakai snapshot.
- Dokter tidak boleh menerima `purchase_cost`, `markup_value`, `profit_per_unit`, `gross_margin_percent`, `unit_cost_snapshot`, atau laporan margin dari API.

### 6.3 Inventory

- Stok dihitung dalam base unit master obat.
- Pembelian yang berstatus DRAFT tidak menambah stok.
- Hanya POST faktur yang mem-posting stock movement `PURCHASE_IN` dan menambah batch.
- Penjualan/dispensing mengambil stok dari batch aktif berdasarkan FEFO: expiry paling dekat lebih dahulu; batch tanpa expiry diprioritaskan setelah batch yang memiliki expiry valid, kecuali owner menyetujui kebijakan berbeda.
- Jangan keluarkan batch yang expired; jika semua batch expired, blokir dan beri error.
- Semua pengurangan batch dilakukan dengan `SELECT ... FOR UPDATE` dalam satu transaction.
- Saldo agregat boleh disediakan melalui query/materialized view/cache, tetapi harus direkonsiliasi dengan `SUM(inventory_batches.remaining_qty)` dan ledger movement.
- Adjustment stok wajib memiliki alasan, pelaku, nilai sistem, hasil hitung fisik, dan approval sesuai permission.
- Void penjualan tidak boleh sekadar menambah angka stok; buat reversal movement yang mengacu pada movement asal dan kembalikan ke batch asal jika aman. Jika batch asal sudah tidak dapat dipulihkan secara valid, gunakan batch return terpisah dan audit.

### 6.4 Sale calculations

```text
line_gross = qty * unit_selling_price
line_total = line_gross - line_discount
subtotal = SUM(line_total)
grand_total = subtotal - discount_total + consultation_fee
change_amount = amount_paid - grand_total
```

- `qty > 0`; discount tidak boleh melebihi nilai baris/subtotal.
- `grand_total >= 0`.
- Untuk CASH, `amount_paid >= grand_total` dan kembalian dihitung backend.
- Untuk QRIS/TRANSFER/DEBIT, pembayaran harus tercatat dan tidak membuat kembalian kecuali konfigurasi metode mengizinkan.
- Tidak menerima harga dari client sebagai otoritas; client mengirim medicine id + qty + diskon yang diminta. Backend mengambil harga aktif dan memvalidasi diskon permission.
- Simpan `receipt_no` dari sequence aman di database, bukan timestamp dari client.

---

## 7. Prescription, monthly cycle, dispensing and consultation logic

### 7.1 Create prescription

- Dokter memilih pasien melalui `medical_record_no` atau pencarian nama.
- Dokter memilih master obat atau menulis item manual jika obat belum ada di master; item manual tidak dapat diproses sebagai stok POS sampai dihubungkan ke master medicine oleh role apotek.
- Dokter mengisi `prescription_date`; default tanggal hari ini WIB, dapat backdate sesuai izin.
- `recorded_at` selalu waktu server dan immutable.
- Dokter mengisi instruksi pemakaian teks bebas.
- Dokter memilih `repeat_schedule=ONCE|MONTHLY` dan period dates bila bulanan.
- Untuk MONTHLY, validasi `period_start <= period_end`; rentang satu periode tidak lebih dari 31 hari kecuali owner menyetujui.
- Resep tidak otomatis mengurangi stok.
- Update resep setelah ada dispensing hanya boleh mengubah field yang aman; item yang sudah diserahkan tidak boleh dihapus atau quantity prescribed diturunkan di bawah quantity dispensed. Perubahan material harus menjadi amendment/version baru dengan audit trail.

### 7.2 Monthly recurrence

- `MONTHLY` menandai terapi/resep berkala bulanan.
- Resep lanjutan bulan berikutnya dibuat dengan `parent_prescription_id` yang menunjuk resep periode sebelumnya.
- Dokter wajib melakukan review dan submit periode baru. Sistem boleh menampilkan reminder/list pasien yang mendekati akhir periode, tetapi tidak auto-create resep.
- Jangan mengartikan `MONTHLY` sebagai kuota jumlah resep dokter per bulan.

### 7.3 Dosage instruction history

- Simpan teks persis yang dimasukkan dokter.
- Saran diurutkan berdasarkan dokter aktif dahulu, lalu penggunaan terbanyak/terakhir dipakai.
- Search autocomplete tidak mengubah nilai sebelum dokter memilih.
- Hindari menyimpan data pasien dalam history; hanya teks instruksi.

### 7.4 Dispensing

Dispensing membuat satu `sales` record dan satu `dispensing_events` record dalam **satu database transaction**.

Flow:

1. Validasi auth, role, patient, prescription status, date validity, dan permission.
2. Cek `Idempotency-Key`.
3. Lock prescription dan prescription items.
4. Pastikan `quantity_remaining >= qty_requested` untuk semua item.
5. Lock inventory batches yang diperlukan dan alokasikan FEFO.
6. Validasi stok cukup untuk semua item sebelum mutasi.
7. Ambil harga jual aktif dari server.
8. Hitung consultation fee: masukkan hanya jika `consultation_fee_status` belum `BILLED` dan transaksi ini adalah penyerahan pertama yang berhasil.
9. Hitung subtotal, total, payment, change.
10. Simpan sale, sale items, payment, dispensing event, event items, stock movements, update batch remaining, prescription dispensed qty/status, consultation fee status.
11. Audit log.
12. Commit.

Jika salah satu item gagal, rollback seluruh transaksi.

### 7.5 Prescription statuses

- `DRAFT`: belum disahkan.
- `ACTIVE`: siap diproses.
- `PARTIALLY_DISPENSED`: sebagian obat sudah diserahkan dan masih ada sisa.
- `COMPLETED`: semua quantity resep telah diserahkan.
- `EXPIRED`: melewati valid_until dan masih ada sisa.
- `ARCHIVED`: diarsipkan oleh role berizin; tidak dapat dispensing.
- `CANCELLED`: dibatalkan dengan alasan dan audit.

Status derived harus dihitung secara konsisten server-side. Jangan mengubah ke `COMPLETED` hanya karena salah satu item habis; semua item yang diwajibkan harus terpenuhi.

### 7.6 Consultation fee

- Nilai default di `pharmacy_settings.default_consultation_fee`.
- Saat resep dibuat, copy nilai ke `prescriptions.consultation_fee_snapshot`.
- Jika tarif berubah kemudian, resep lama tidak ikut berubah.
- Fee ditagihkan pada sale pertama yang berhasil untuk prescription tersebut.
- `consultation_fee_status` berpindah `UNBILLED -> BILLED` pada commit transaksi pertama.
- Void sale pertama mengembalikan status ke `REVERSED`/`UNBILLED` sesuai implementasi; penyerahan berikutnya dapat mengenakan fee kembali.
- `WAIVED` hanya dapat dilakukan role dengan permission khusus dan alasan.

### 7.7 Void and correction

- Void membutuhkan alasan minimal 5 karakter.
- Tidak boleh void dua kali.
- Void sale/dispensing harus satu transaction: status sale/event VOIDED, create sale_void, reverse payment status, reverse stock movements, restore batch quantity, restore prescription dispensed quantity, recalculate prescription status, reverse consultation fee if applicable, audit.
- Jangan menghapus sale, sale item, dispensing event, atau movement asli.
- Refund parsial bukan fitur default MVP; jika dibutuhkan, implementasikan sebagai transaksi refund terpisah, bukan void total.

---

## 8. POS and receipt document design

### 8.1 POS retail

- Kasir dapat mencari obat berdasarkan nama/barcode.
- Hasil pencarian menampilkan nama, satuan, stok tersedia, dan harga jual; tidak menampilkan harga pokok/margin/laba.
- Tambahkan item ke cart; server melakukan final price/stock validation saat checkout.
- Transaksi retail dapat tanpa pasien; transaksi resep harus terhubung ke patient + prescription.
- Pembelian faktur bukan POS sale; pisahkan alurnya.
- Struk retail terpisah dari salinan resep.

### 8.2 Receipt

Template thermal receipt mengikuti foto referensi:

- Kop: logo, nama apotek, alamat, telepon.
- Nomor faktur/struk, tanggal/jam, petugas, pasien jika ada.
- Nama obat **per baris item** (jangan hanya satu nama untuk seluruh faktur).
- Qty, harga satuan, total baris.
- Subtotal, diskon, biaya konsultasi bila ada, grand total.
- Metode pembayaran, uang diterima, kembalian.
- Footer ucapan terima kasih/kebijakan retur dari settings.
- Lebar kertas dapat diatur 58mm atau 80mm.
- Tidak pernah mencetak harga pokok, markup, margin, laba, atau informasi internal.
- Sediakan print CSS dan preview. Jangan menyimpan file PDF wajib untuk setiap transaksi; dokumen dapat dirender ulang dari snapshot transaksi.

### 8.3 Prescription documents

Tiga dokumen terpisah:

1. **Surat Resep:** header apotek/dokter, No. RM, pasien, tanggal resep, item obat, instruksi dokter.
2. **Salinan Resep/Apograph:** menampilkan item lengkap, qty yang sudah diserahkan, sisa yang belum diserahkan, tanggal penyerahan, dan tanda void jika transaksi dibatalkan.
3. **Struk Pembelian:** bukti pembayaran transaksi POS/dispensing.

Dokumen menggunakan snapshot data ketika transaksi/resep dibuat. Profil apotek dapat menggunakan setting aktif saat dokumen dicetak ulang, tetapi data pasien/obat/harga/qty pada transaksi tetap snapshot. Untuk kebutuhan legal dokumen, tampilkan status dan tanggal cetak ulang bila dicetak ulang.

Jangan mengklaim template sebagai format legal final tanpa persetujuan apoteker/kepala apotek. Sediakan template yang dapat disesuaikan dan review owner.

---

## 9. Role-based access control

Gunakan permission codes, bukan hardcoded role checks di route. Seed permission berikut.

### 9.1 Permission groups

- `dashboard.read`, `dashboard.finance.read`
- `users.read`, `users.create`, `users.update`, `users.deactivate`, `roles.manage`
- `patients.read`, `patients.create`, `patients.update`, `patients.archive`
- `doctors.read`, `doctors.manage`
- `medicines.read`, `medicines.create`, `medicines.update`, `medicines.archive`
- `pricing.read`, `pricing.manage`, `pricing.profit.read`
- `suppliers.read`, `suppliers.manage`
- `purchases.read`, `purchases.create`, `purchases.post`, `purchases.void`
- `inventory.read`, `inventory.adjust`, `inventory.expired.read`
- `prescriptions.read.all`, `prescriptions.read.own`, `prescriptions.create`, `prescriptions.update.own`, `prescriptions.update.any`, `prescriptions.archive`, `prescriptions.cancel`
- `dispensing.create`, `dispensing.read`, `dispensing.void`
- `sales.read`, `sales.create`, `sales.void`, `sales.discount.apply`
- `reports.operational.read`, `reports.finance.read`, `reports.export`
- `settings.pharmacy.manage`, `settings.consultation_fee.manage`
- `backup.read`, `backup.create`, `backup.restore`
- `audit.read`

### 9.2 Role defaults

| Permission area | ADMIN | PHARMACIST | CASHIER | DOCTOR |
|---|---:|---:|---:|---:|
| Users/roles/settings | Full | - | - | - |
| Patient data | Full | Full | Read/basic create if permitted | Assigned/needed access |
| Medicine/stocks | Full | Full | Read availability | Read availability only |
| Purchase/supplier | Full | Full | - | - |
| Pricing/cost/profit | Full | Full | No | No |
| Prescription create | Full | Full | - | Own |
| Prescription read | Full | Full | Limited for checkout | Own |
| Prescription edit | Full | Full | - | Own, subject to constraints |
| Dispensing | Full | Full | With checkout permission | - |
| POS | Full | Full | Full | - |
| Void | Full | Permission-gated | - | - |
| Operational reports | Full | Full | Limited | Own prescription list |
| Finance reports | Full | Permission-gated | - | - |
| Backup/restore | Full | - | - | - |
| Audit | Full | Limited | - | - |

**Security rule:** response DTOs must be role-aware. Do not fetch all fields then rely on frontend hiding. Add tests that doctor requests to pricing endpoints return `403` and doctor medicine DTOs do not contain cost/profit fields.

### 9.3 Initial admin

- Do not seed a fixed production password.
- Provide CLI command `npm run admin:create` (or equivalent) that prompts securely for username/password and creates first admin.
- Force password change for bootstrap account if temporary credential mechanism is used.

---

## 10. REST API contract

Base path: `/api/v1`. All endpoints return JSON. Use pagination (`page`, `pageSize` or cursor) for lists. Default page size 25, maximum 100. Use ISO date strings `YYYY-MM-DD`, timestamp ISO-8601, money integer IDR.

### 10.1 Standard response

Success:

```json
{ "ok": true, "data": {}, "meta": { "requestId": "..." } }
```

Error:

```json
{ "ok": false, "code": "INSUFFICIENT_STOCK", "error": "Stok tidak mencukupi.", "details": {}, "meta": { "requestId": "..." } }
```

Maintain compatibility with existing frontend that reads `ok`, `data`, `code`, and `error`. `meta` is additive.

### 10.2 Auth

- `POST /auth/login` — username/password; returns access token and refresh token strategy. Prefer refresh token in secure HttpOnly cookie for web; for Tauri native store refresh token securely using platform secure storage if available. Do not store long-lived token in localStorage.
- `POST /auth/refresh` — rotate refresh session.
- `POST /auth/logout` — revoke current refresh session.
- `POST /auth/logout-all` — revoke all user sessions, permission/own account policy.
- `GET /auth/me` — user profile + role/permission codes.

### 10.3 Users and roles

- `GET /users`, `POST /users`, `PATCH /users/:id`, `POST /users/:id/deactivate`.
- `GET /roles`, `GET /permissions`.
- `PUT /users/:id/roles` restricted to admin.

### 10.4 Patients and doctors

- `GET /patients?search=&page=&pageSize=`.
- `GET /patients/:id`.
- `POST /patients`.
- `PATCH /patients/:id`.
- `POST /patients/:id/archive`.
- `GET /patients/:id/prescriptions`.
- `GET /doctors`, `POST /doctors`, `PATCH /doctors/:id`.

### 10.5 Medicines and pricing

- `GET /medicines?search=&availability=ALL|AVAILABLE|OUT_OF_STOCK&categoryId=`.
- `GET /medicines/:id`.
- `POST /medicines`, `PATCH /medicines/:id`, `POST /medicines/:id/archive`.
- `GET /medicines/:id/pricing` (permission `pricing.read`).
- `PATCH /medicines/:id/pricing` (permission `pricing.manage`).
- `GET /medicines/:id/price-history` (permission `pricing.read`).
- `GET /medicines/:id/stock`.

Medicine list DTO for doctor/cashier includes only: id, name, generic/brand name if applicable, strength, form, base unit, available quantity, availability status, and fields needed to prescribe/sell. It excludes purchase cost, markup, profit, margin, supplier cost, and internal price history.

### 10.6 Suppliers and purchases

- `GET /suppliers`, `POST /suppliers`, `PATCH /suppliers/:id`.
- `GET /purchase-invoices?search=&dateFrom=&dateTo=&status=`.
- `GET /purchase-invoices/:id`.
- `POST /purchase-invoices` creates DRAFT with multiple items.
- `PATCH /purchase-invoices/:id` updates DRAFT only.
- `POST /purchase-invoices/:id/post` atomically receives all items and creates batches/movements.
- `POST /purchase-invoices/:id/void` only if policy allows and stock is still reversible; otherwise adjustment workflow required.

### 10.7 Inventory

- `GET /inventory/stock?search=&availability=&expiry=`.
- `GET /inventory/batches?medicineId=&expiryFrom=&expiryTo=&status=`.
- `GET /inventory/movements?medicineId=&dateFrom=&dateTo=&movementType=`.
- `POST /inventory/adjustments` creates draft.
- `POST /inventory/adjustments/:id/post` applies adjustment atomically with reason and permission.

### 10.8 Prescriptions

- `GET /prescriptions?search=&status=&patientId=&doctorId=&dateFrom=&dateTo=`.
- `GET /prescriptions/:id`.
- `POST /prescriptions`.
- `PATCH /prescriptions/:id` with `expected_version`.
- `POST /prescriptions/:id/archive`.
- `POST /prescriptions/:id/cancel` with reason.
- `GET /prescriptions/:id/print-data`.
- `GET /prescriptions/:id/continuation-suggestions` lists prior monthly prescriptions; does not auto-create.
- `GET /dosage-instructions/suggestions?q=`.

### 10.9 Dispensing and POS

- `POST /prescriptions/:id/dispense` — creates sale + dispensing event in one transaction.
- `GET /dispensing-events?prescriptionId=&patientId=&dateFrom=&dateTo=&status=`.
- `POST /sales/quote` — optional quote endpoint; quote is advisory, checkout recalculates.
- `POST /sales` — retail sale checkout.
- `GET /sales?search=&dateFrom=&dateTo=&status=`.
- `GET /sales/:id`.
- `POST /sales/:id/void` with reason and `Idempotency-Key`.
- `GET /sales/:id/receipt-data`.
- `GET /dispensing-events/:id/apograph-data`.

Checkout body example:

```json
{
  "patientId": null,
  "items": [
    { "medicineId": "uuid", "quantity": "1.000", "discountAmount": 0 }
  ],
  "payments": [
    { "method": "CASH", "amount": 50000 }
  ],
  "notes": null
}
```

Do not accept `grandTotal`, `unitCost`, `profit`, `stockAfter`, or arbitrary selling price as trusted fields.

Dispense body example:

```json
{
  "expectedVersion": 3,
  "items": [
    { "prescriptionItemId": "uuid", "quantity": "10.000" }
  ],
  "payments": [
    { "method": "QRIS", "amount": 43000 }
  ],
  "notes": "Penyerahan sebagian"
}
```

### 10.10 Dashboard, reports, exports, settings

- `GET /dashboard/summary?range=7d|30d` — role-aware fields.
- `GET /reports/sales?dateFrom=&dateTo=&groupBy=day|medicine|cashier`.
- `GET /reports/inventory?dateFrom=&dateTo=&medicineId=`.
- `GET /reports/profit?dateFrom=&dateTo=` permission `reports.finance.read`.
- `GET /reports/prescriptions?dateFrom=&dateTo=&doctorId=`.
- `POST /exports` with type, format, filters; returns job id.
- `GET /exports/:id`, `GET /exports/:id/download` with ownership/permission and expiring signed link or streamed response.
- `GET /settings/pharmacy-profile`, `PATCH /settings/pharmacy-profile`.
- `GET /settings/consultation-fee`, `PATCH /settings/consultation-fee`.

### 10.11 Backups

- `GET /admin/backups`.
- `POST /admin/backups` manual backup.
- `GET /admin/backups/:id` status.
- `GET /admin/backups/:id/download` authenticated admin only.
- Restore must be a **CLI/operations-only procedure**, not an ordinary API action exposed to browser clients. If a protected admin UI is later added, it must not execute restore directly from public HTTP request.

### 10.12 Error codes

At minimum:

- `VALIDATION_ERROR` 422
- `UNAUTHENTICATED` 401
- `FORBIDDEN` 403
- `NOT_FOUND` 404
- `CONFLICT` 409
- `VERSION_CONFLICT` 409
- `IDEMPOTENCY_CONFLICT` 409
- `INSUFFICIENT_STOCK` 409
- `BATCH_EXPIRED` 409
- `LIMIT_EXCEEDED` 409
- `PRESCRIPTION_LOCKED` 409
- `ALREADY_VOIDED` 409
- `DUPLICATE_MEDICAL_RECORD_NO` 409
- `DUPLICATE_INVOICE` 409
- `PAYMENT_INSUFFICIENT` 422
- `NETWORK_ERROR` client-side only
- `INTERNAL_ERROR` 500

Never return SQL, stack traces, password hashes, token hashes, or internal file paths to clients.

---

## 11. Transaction integrity, concurrency, idempotency

### 11.1 Required transaction boundaries

Use PostgreSQL transaction for:

- Posting purchase invoice: invoice + invoice items + batches + stock movements.
- Sale checkout: sale + items + payments + batch allocation + stock movements.
- Prescription dispensing: sale + payments + dispensing event + prescription item updates + batch allocation + stock movements + consultation fee state.
- Void: sale/event status + reversal + stock/batch restoration + prescription restoration + consultation fee reversal.
- Stock adjustment posting.

### 11.2 Locking

- Use `SELECT ... FOR UPDATE` on prescription header/items and selected inventory batches.
- Lock batches in deterministic order (medicine id then expiry then batch id) to reduce deadlocks.
- Validate all requested lines before applying mutations.
- Use a consistent transaction isolation strategy. Start with `READ COMMITTED` + explicit row locks and unique constraints; use `SERIALIZABLE` only for flows where proven necessary and implement retry for serialization failures.
- Handle deadlock/serialization retries a limited number of times with jitter. Do not retry non-idempotent operations without idempotency protection.

### 11.3 Idempotency

- Require `Idempotency-Key` header for `POST /sales`, `POST /prescriptions/:id/dispense`, `POST /sales/:id/void`, and purchase posting.
- Store request hash and result. Same key and same body returns same result; same key with different body returns `IDEMPOTENCY_CONFLICT`.
- Unique DB constraint prevents duplicate operations across simultaneous devices.
- Frontend creates one key per user action and reuses it on network retry; new deliberate action gets a new key.

### 11.4 Optimistic version

- Prescription update/dispense accepts `expectedVersion`.
- If DB version differs, return 409 `VERSION_CONFLICT` with safe message; frontend reloads latest detail.
- Increment version in same transaction as every material prescription change.

---

## 12. Authentication and application security

- Password hash: Argon2id with safe parameters from maintained library.
- Short-lived access token (e.g. 10–15 minutes); refresh token rotation and revocation.
- Prefer secure HttpOnly, SameSite cookies for browser. For native Tauri, use OS secure storage plugin/keystore; do not persist refresh token in localStorage.
- HTTPS only in staging/production.
- Rate limit login and sensitive endpoints.
- CORS allowlist only actual web origins; native app requests should not require wildcard CORS.
- Validate every request with Zod; reject unknown keys on sensitive transaction bodies.
- Add request id and structured logs. Redact auth headers and personal data.
- Use CSRF protection if cookie-authenticated browser writes are cross-site or same-site assumptions require it.
- Protect against brute force, enumeration, injection, mass assignment, IDOR, and privilege escalation.
- Ensure doctor access is scoped by `doctor_id` server-side.
- Add audit events for login failures/success, user changes, price changes, purchase post/void, stock adjustment, prescription create/update/cancel, dispensing, sale/void, export, backup.
- No public bucket for patient/transaction exports. Use private storage and short-lived download authorization.
- Secrets only via environment variables/secret manager. `.env` ignored.
- Database app user must not be superuser. Separate migration/backup credentials where practical.

---

## 13. Export, backup and disaster recovery

### 13.1 Operational exports

Supported formats:

- PDF: printable, consistent typography, page header/footer, page number, filter period, generated timestamp, totals, no clipped columns.
- XLSX: formatted header, freeze panes, filters, widths, date/money formats, totals, separate sheets where appropriate.
- CSV: UTF-8, stable column order, safe escaping, spreadsheet formula injection protection.

Supported report filters:

- Exact transaction/receipt number.
- Date range.
- Medicine.
- Patient/No. RM (restricted by role).
- Supplier/invoice.
- Cashier/operator.
- Prescription/doctor.
- Stock movement type.

Export permission is role-based. Profit/cost columns are omitted entirely for unauthorized users. Exports must record requester, filters, generated time, format, file checksum, and expiry.

### 13.2 Backup policy baseline

- Daily database backup every night (Asia/Jakarta schedule; actual cron uses server timezone explicitly).
- Weekly retention 8 weeks.
- Daily retention 30 days baseline.
- Quarterly archive at least 4 quarters (subject to owner storage budget).
- Manual backup before migrations/releases.
- Offsite copy to Google Drive using a dedicated service account/OAuth connection and least privilege.
- Offline backup download for admin, encrypted before delivery.
- Backup files must not be stored only on the VPS hosting the database.
- Include database, schema version, backup timestamp, checksum, and restore instructions.
- Use `pg_dump` custom format or another verified PostgreSQL-native format. If database grows and point-in-time recovery is required, evaluate WAL archiving separately.
- Encrypt backup using modern authenticated encryption (e.g. age or GPG recipient/key strategy). Encryption key must be stored separately from backup file.
- Do not put Google credentials or encryption keys in repository.

### 13.3 Restore procedure

1. Provision clean PostgreSQL instance/database.
2. Verify backup checksum and decrypt using separately stored key.
3. Restore with `pg_restore` into an isolated database.
4. Run schema/version validation and integrity checks.
5. Verify counts and sample relations (patients, prescriptions, sales, sale items, batches, movements, audit logs).
6. Run application smoke tests against restored DB.
7. Record restore duration and result in `backup_runs`/operations log.
8. Only switch production connection after explicit owner approval.

**Acceptance:** a backup is not `SUCCESS` until file upload and checksum verification pass. Restore drills must be performed at least before production and periodically after launch.

### 13.4 Google Drive

- Implement backup storage adapter interface: `LocalPrivateStorage` and `GoogleDriveStorage`.
- Google Drive is optional integration; backup must still work locally if Drive is unavailable.
- Retry upload safely; do not create duplicate remote files on retry.
- Store remote file id, checksum, size, upload timestamp.
- Alert admin on backup failure; never silently skip.

---

## 14. VPS deployment and operations

### 14.1 Starter VPS sizing

The client is considering a VPS package shown in the supplied screenshot: 1 vCPU, 2 GB RAM, 40 GB NVMe. This can be used for a small pilot if monitored, but it is constrained for API + PostgreSQL + exports + backups concurrently.

- Use one Node process initially; no Kubernetes/microservices.
- Configure PostgreSQL connection pool conservatively (e.g. 5–10 connections for app; tune after measurement).
- Limit Node memory and background export concurrency.
- Run backup/export jobs off peak.
- Store backup offsite; avoid accumulating archives on 40 GB disk.
- Monitor disk, memory, CPU, database size, connections, backup freshness.
- Define upgrade threshold before launch (sustained high memory/CPU, disk >70%, latency, DB connection saturation). Upgrade to 2 vCPU/4 GB or higher when measured need requires it.

### 14.2 Deployment topology

- Nginx listens on 80/443; HTTP redirects to HTTPS.
- Fastify binds to `127.0.0.1` or private interface, not public internet directly.
- PostgreSQL binds private/local interface only.
- Firewall permits SSH restricted by policy and 80/443; DB port is not public.
- Use systemd or Docker Compose; choose one deployment model and document it. For a small VPS, Docker Compose is acceptable if resource use is monitored. Avoid running duplicate database containers.
- Use automatic security updates policy and SSH key auth.
- Set database backup credentials separately.
- Health endpoint `/health/live` and `/health/ready` (ready checks DB).
- Structured logs with rotation.

### 14.3 Environment variables

Provide `server/.env.example` with at least:

```env
NODE_ENV=development
PORT=8080
HOST=127.0.0.1
API_PREFIX=/api/v1
APP_ORIGIN=http://localhost:5173
DATABASE_URL=postgresql://apotek_app:change-me@127.0.0.1:5432/apotek
ACCESS_TOKEN_SECRET=replace-with-strong-random-secret
REFRESH_TOKEN_SECRET=replace-with-strong-random-secret
ACCESS_TOKEN_TTL=15m
REFRESH_TOKEN_TTL=30d
TIMEZONE=Asia/Jakarta
BACKUP_DIR=/var/lib/apotek/backups
BACKUP_ENCRYPTION_RECIPIENT=configure-outside-repo
GOOGLE_DRIVE_ENABLED=false
GOOGLE_DRIVE_FOLDER_ID=
GOOGLE_APPLICATION_CREDENTIALS=
LOG_LEVEL=info
```

Do not use these sample secrets in real environments.

### 14.4 Database migration deployment

- Run migrations as a release step with a dedicated migration role.
- Backup before production migration.
- Migrations must be forward-only in production; rollback strategy is restore or corrective migration.
- Test migration from empty database and from previous schema version.
- Do not run migrations automatically on every API process startup in production.

---

## 15. Frontend integration requirements

### 15.1 Existing API client

Audit and extend `src/services/apiClient.js`:

- Add Authorization handling and refresh flow.
- Ensure concurrent 401 requests share one refresh operation.
- Preserve structured wrapper response.
- Set API URL from `VITE_API_BASE_URL`.
- Handle `401`, `403`, `409`, `422`, `429`, and `5xx` separately.
- Add `Idempotency-Key` for transaction requests.
- Do not log sensitive request bodies.
- Add request timeout and abort handling.
- In production, fail startup/build if `VITE_DATA_DRIVER=MOCK`.

### 15.2 Service modules

Keep components from calling fetch directly. Add/extend service files:

- `authService.js`
- `userService.js`
- `patientService.js` (medical record no)
- `doctorService.js`
- `medicineService.js`
- `pricingService.js`
- `supplierService.js`
- `purchaseService.js`
- `inventoryService.js`
- `prescriptionService.js`
- `dispensingService.js`
- `salesService.js`
- `pharmacyProfileService.js`
- `reportService.js`
- `exportService.js`
- `backupService.js`

### 15.3 Frontend changes

1. Add login/logout and auth guard.
2. Add user/role management for admin.
3. Change patient primary identifier UI to No. RM; keep NIK optional.
4. Add prescription date field separate from server-created timestamp.
5. Add repeat schedule and monthly period UI; continuation requires doctor action.
6. Add dosage history autocomplete (free text remains editable).
7. Add medicine pricing form with markup percent/nominal mode and internal profit preview for authorized roles only.
8. Add multi-line purchase invoice form and batch/expiry fields.
9. Add stock filter `Semua`, `Tersedia`, `Habis`, `Kedaluwarsa`.
10. Add POS cart, checkout, payment method, amount received/change.
11. Add retail receipt component separate from apograph.
12. Retain and adapt `CopyPrescriptionDocument.jsx` for salinan resep.
13. Add surat resep print template.
14. Add consultation fee configuration and display on prescription/first dispensing.
15. Add export filters and export job download UI.
16. Add backup status/manual backup/download UI for admin only; restore remains CLI operations procedure.
17. Ensure doctor UI never receives cost/margin/profit data from server.
18. Show connection state. Offline mode is read-only; disable all write actions and show explicit banner.
19. Keep responsive layouts and Tauri desktop/Android behavior. Test 360px, 390px, 768px, 1280px, 1440px.

### 15.4 Print behavior

- Use dedicated print routes/components with print CSS.
- Thermal receipt supports 58mm and 80mm widths.
- A4 prescription/salinan uses page margins, clear line breaks, no clipped footer, and repeated header where applicable.
- Verify print preview and PDF printer output on desktop browser and Tauri desktop.
- Android print/share behavior may differ; provide PDF share/download fallback if native print is unavailable.

---

## 16. Testing strategy

### 16.1 Tooling

- Unit tests: Vitest (or Node test runner if project standard dictates; choose one and keep consistent).
- API integration: Fastify inject + test PostgreSQL database.
- DB tests: migrations, constraints, transaction rollback, locking.
- Frontend: existing build + service tests + browser E2E (Playwright recommended if compatible).
- Do not use SQLite as a substitute for PostgreSQL concurrency tests.

### 16.2 Unit tests

- Money calculations and rounding.
- Markup percentage and nominal.
- Gross margin calculation.
- Quantity precision and unit conversion.
- Receipt number generation uniqueness.
- Consultation fee first-billing logic.
- Prescription status derivation.
- FEFO batch selection.
- Permission DTO filtering.
- Date handling around midnight WIB.

### 16.3 Integration tests

- Auth login/refresh/revoke.
- RBAC allow/deny for each module.
- Patient No. RM uniqueness.
- Medicine price versioning.
- Purchase invoice draft does not change stock.
- Posting invoice increases stock and creates batches/movements.
- Purchase invoice invalid line rolls back all lines.
- Sale reduces stock and creates receipt data.
- Dispensing reduces prescription remaining and stock exactly once.
- Partial dispensing leaves correct remaining amount.
- Full dispensing changes status to COMPLETED.
- Monthly continuation links parent prescription.
- Consultation fee charged once across multiple dispensing events.
- Void restores stock and prescription quantities and reverses consultation fee if first event.
- Repeated void rejected.
- Duplicate idempotency request returns same sale.
- Same key with changed payload returns conflict.
- Two simultaneous checkout requests cannot oversell final stock.
- Two simultaneous dispensing requests cannot over-dispense same prescription.
- Doctor cannot read pricing/profit endpoints or fields.
- Date filter uses local calendar date correctly.
- Export filters and formatting.
- Backup and restore smoke test.

### 16.4 Concurrency test scenarios

**Stock race:** one medicine has 5 units. Two clients concurrently attempt sale of 5 units. Exactly one succeeds; final stock 0; one sale only per successful idempotency key; no negative batch.

**Prescription race:** prescription remaining quantity 5. Two clients concurrently dispense 5. Exactly one succeeds; remaining 0; status COMPLETED; no duplicate dispensing event.

**Duplicate network retry:** same request and same `Idempotency-Key` sent twice. Exactly one sale and one set of stock movements exist; both responses identify same sale.

### 16.5 Privacy and security tests

- Doctor cannot access another doctor's prescription by changing UUID.
- Cashier cannot access pricing endpoints.
- Doctor medicine response excludes purchase cost, selling margin, profit, and internal price history.
- Unauthorized user cannot download another user's export unless permission permits.
- Refresh token reuse after rotation is rejected/revokes session according to policy.
- Login rate limiting is active.
- Error response does not expose stack trace or SQL.

---

## 17. Acceptance criteria / Definition of Done

### A. Patient and identity

- [ ] No. RM generated or entered according to agreed policy and unique.
- [ ] Patient lookup by No. RM is reliable and fast.
- [ ] Duplicate No. RM rejected with clear message.
- [ ] NIK optional and protected as personal data.

### B. Medicine and pricing

- [ ] Master medicine CRUD works with archive rather than hard delete.
- [ ] Pricing supports markup percent and nominal.
- [ ] Backend calculates selling price and profit exactly.
- [ ] Price changes create history and do not mutate old sale snapshots.
- [ ] Doctor/cashier never receive cost/profit data.
- [ ] Stock filters show available/out-of-stock/expired accurately.

### C. Purchase and inventory

- [ ] One invoice can contain multiple medicine rows.
- [ ] Each row stores medicine name, qty, unit cost, batch, expiry.
- [ ] Draft invoice does not affect stock.
- [ ] Posting invoice updates all rows atomically.
- [ ] FEFO batch allocation works.
- [ ] Stock ledger and batch balances reconcile.
- [ ] Stock adjustment requires reason and audit.

### D. Prescription

- [ ] Prescription uses patient No. RM.
- [ ] Prescription date can be backdated; server `recorded_at` remains actual input timestamp.
- [ ] Doctor can create prescription for assigned/selected patient.
- [ ] Monthly schedule and period dates are stored.
- [ ] Next month continuation requires doctor action and links parent prescription.
- [ ] Dosage input remains free text and offers prior suggestions.
- [ ] Doctor can only access permitted prescriptions.

### E. Dispensing and consultation

- [ ] Partial dispensing works.
- [ ] Remaining quantity cannot become negative.
- [ ] Stock and prescription quantity update in one transaction.
- [ ] Consultation fee is charged once on first successful dispense.
- [ ] Subsequent dispensing of same prescription does not charge consultation again.
- [ ] Void first dispensing reverses consultation fee state correctly.
- [ ] All events are auditable.

### F. POS and documents

- [ ] Retail POS supports multiple items.
- [ ] Backend calculates subtotal, discount, grand total, paid amount, and change.
- [ ] Payment method is stored.
- [ ] Receipt number is unique.
- [ ] Receipt lists each medicine separately with qty/price/line total.
- [ ] Receipt excludes purchase cost, markup, margin, and profit.
- [ ] Surat Resep, Salinan Resep, and Struk Pembelian are three separate templates.
- [ ] Print preview works and layout is clean for thermal/A4.

### G. Security and reliability

- [ ] Authentication and refresh rotation work.
- [ ] RBAC enforced server-side for every protected route.
- [ ] Audit logs cover sensitive operations.
- [ ] Idempotency prevents duplicate transaction on retry.
- [ ] Row locks prevent overselling and over-dispensing.
- [ ] Offline state is read-only.

### H. Export and backup

- [ ] Export by exact transaction and date range works.
- [ ] PDF/XLSX/CSV output is readable and formatted.
- [ ] Unauthorized financial fields are omitted.
- [ ] Daily backup works.
- [ ] Offsite Drive upload works or clearly reports disabled/unconfigured state.
- [ ] Admin can download encrypted offline backup.
- [ ] Quarterly archive job is scheduled.
- [ ] Restore drill succeeds and is documented.

### I. Platform and deployment

- [ ] Desktop app `.exe`/installer can connect to staging API.
- [ ] Android `.apk` can connect to staging API.
- [ ] Both devices see same data after refresh.
- [ ] No write transaction succeeds when server unavailable.
- [ ] Production build cannot run with MOCK driver.
- [ ] VPS health, logs, disk, memory, and backup freshness can be monitored.

---

## 18. Implementation phases and required deliverables

Claude Code must execute these phases sequentially. A phase can overlap only if dependency is satisfied and tests remain isolated.

### Phase 0 — Repository audit and design lock

Deliver:
- `docs/IMPLEMENTATION-PLAN.md` with file-by-file change map.
- `docs/DECISIONS.md` with assumptions and open confirmations.
- Updated `docs/DATA_CONTRACT.md` consistent with this SDD.
- No feature code until audit is documented.

### Phase 1 — Backend foundation

Implement:
- `server/` TypeScript/Fastify project.
- PostgreSQL connection/pool.
- Drizzle schema + migration system.
- Environment validation.
- Standard response/error wrapper.
- Request id, logger, CORS, rate limit, health routes.
- Test database and CI/test scripts.
- Admin bootstrap CLI.

Deliver: server boots, health checks pass, migrations run from empty DB, tests pass.

### Phase 2 — Auth, users, roles, audit

Implement:
- Password hashing, login, refresh rotation, logout, session revoke.
- RBAC permission seed and middleware.
- User/role CRUD.
- Audit log helper and sensitive event coverage.

Deliver: permission matrix tests pass; doctor/cashier restrictions proven.

### Phase 3 — Master data and pricing

Implement:
- Patients with No. RM.
- Doctor profiles.
- Medicine/category/unit.
- Price versions and calculation rules.
- Supplier CRUD.
- Pharmacy settings and consultation fee config.

Deliver: frontend master data pages use HTTP; pricing fields filtered by permission.

### Phase 4 — Procurement and inventory

Implement:
- Multi-line purchase invoice draft/edit/post.
- Batch creation.
- Stock movement ledger.
- FEFO allocation service.
- Inventory views, adjustment workflow, reconciliation report.

Deliver: purchase/stock integration tests and race tests pass.

### Phase 5 — Prescription and monthly cycle

Implement:
- Prescription create/edit/version/archive/cancel.
- Backdated prescription date and immutable recorded_at.
- Monthly schedule, period, continuation link.
- Dosage history autocomplete.
- Print data for surat resep.

Deliver: doctor UI integrated and scope isolation tests pass.

### Phase 6 — POS, dispensing, void, consultation

Implement:
- Retail checkout.
- Prescription dispensing as sale-linked transaction.
- Payment records and change.
- Consultation fee first-dispense logic.
- Atomic stock/batch and prescription quantity updates.
- Void/reversal workflow.
- Receipt and apograph print data.

Deliver: all concurrency, idempotency, and calculation tests pass.

### Phase 7 — Reports and exports

Implement:
- Dashboard role-aware summary.
- Sales, stock, prescription, finance reports.
- PDF/XLSX/CSV export jobs.
- Download authorization and expiry.

Deliver: export fixtures and formatting tests pass.

### Phase 8 — Backup and restore

Implement:
- Backup CLI/job using PostgreSQL native tools.
- Encryption and checksum.
- Daily/weekly/quarterly schedule.
- Google Drive storage adapter.
- Admin manual backup/download.
- Restore script and restore drill.

Deliver: restore test report and `docs/BACKUP-RESTORE.md`.

### Phase 9 — Frontend integration and platform builds

Implement:
- Auth and service integration.
- All modules use HTTP.
- New POS, purchase invoice, pricing, monthly prescription, export/backup UI.
- Print templates.
- Offline read-only state.
- Tauri desktop and Android build config.

Deliver: E2E flows pass on browser, desktop, Android emulator/device where available.

### Phase 10 — Staging, UAT handoff, production readiness

Implement:
- VPS deployment configuration.
- Nginx TLS instructions.
- Migration release procedure.
- Monitoring/health/log rotation.
- Seed only synthetic staging data.
- `docs/DEPLOYMENT.md`, `docs/UAT-CHECKLIST.md`, `docs/OPERATIONS.md`.

Deliver: staging URL/API configured, UAT account setup instructions, unresolved risks list. Do not deploy production or migrate real patient data without explicit owner approval.

---

## 19. Required repository scripts

Root scripts should orchestrate frontend and backend without breaking existing scripts. Backend scripts should include equivalents of:

```json
{
  "dev": "tsx watch src/server.ts",
  "build": "tsc -p tsconfig.build.json",
  "start": "node dist/server.js",
  "typecheck": "tsc --noEmit",
  "lint": "eslint .",
  "test": "vitest run",
  "test:watch": "vitest",
  "db:generate": "drizzle-kit generate",
  "db:migrate": "drizzle-kit migrate",
  "db:seed": "tsx src/db/seed.ts",
  "admin:create": "tsx src/scripts/create-admin.ts",
  "backup": "tsx src/scripts/backup.ts",
  "restore:check": "tsx src/scripts/restore-check.ts"
}
```

Use compatible, maintained package versions at implementation time, pin lockfile, and document Node LTS version. Do not copy outdated package versions blindly.

---

## 20. Operational safeguards and known risks

1. **Clinical/legal document review:** final prescription and apograph templates must be approved by the responsible pharmacist/owner before use as official documents.
2. **Personal data:** patient records and prescriptions are sensitive. Limit access, log access to sensitive records where appropriate, and do not expose them through public exports.
3. **No fabricated defaults:** pharmacy address, SIA, SIPA, pharmacist name, phone, consultation fee, and footer must be entered by the client; example values in current frontend are not production truth.
4. **No automatic therapy refill:** monthly continuation requires doctor action.
5. **Stock unit ambiguity:** define base units and conversion factors with pharmacy before importing inventory. Do not assume pack contents.
6. **Expired stock:** block sale/dispensing of expired batches; quarantine and report them.
7. **Return/refund policy:** MVP supports void with full reversal. Partial refund/return requires separate approved workflow.
8. **VPS resource constraints:** 1 vCPU/2 GB RAM can support a limited pilot but must be load-tested; schedule exports/backups away from peak use and plan upgrade based on metrics.
9. **Google Drive credential:** integration must be configured by owner; do not claim offsite backup active until a real upload and verification succeeds.
10. **Android distribution:** APK signing key and secure storage configuration must be supplied/managed securely by owner; do not commit signing keys.
11. **Data migration:** no real legacy data import until source quality, mapping, duplicate No. RM, medicine units, and opening stock reconciliation are approved.
12. **Backup restore:** backup is not accepted until restored in isolated environment and sample totals/relations verified.

---

## 21. Final instruction to Claude Code

Implement this system end-to-end in the existing repository, preserving current UI wherever possible. Work in the dedicated feature branch. Start with the Phase 0 audit and plan, then continue through all phases. Do not stop after backend endpoints: finish frontend integration, print templates, desktop/Android configuration, deployment documentation, backup/restore, and acceptance tests.

At each phase, report:

- Files created/modified.
- Database migrations added.
- Endpoints implemented.
- Tests run and actual pass/fail counts.
- Build results.
- Known limitations and owner decisions required.
- Whether changes are committed/pushed (default: commit only on feature branch when phase is stable; do not push unless owner authorizes).

At final handoff provide:

1. Branch name and HEAD commit.
2. Architecture and migration summary.
3. `.env.example` and setup instructions.
4. Test matrix with evidence.
5. Desktop and APK build status (do not claim build if unavailable).
6. Staging deployment status.
7. Backup and restore drill evidence.
8. UAT checklist and known risks.
9. Explicit list of items requiring owner confirmation.

**Never claim production-ready if any critical acceptance test, backup restore test, role security test, or transaction concurrency test is missing.**
