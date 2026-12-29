# Kontrak Data v3: Frontend ↔ Backend

Kontrak resmi antara React (`src/services/`) dan REST API (`server/`). Menggantikan v2.1; versi lama ada di riwayat git. Daftar endpoint lengkap beserta permission-nya: [API.md](API.md).

---

## 1. Aturan umum

| Hal | Aturan |
| :-- | :-- |
| Base URL | `VITE_API_BASE_URL`, contoh `https://api.contoh.id/api/v1` |
| Akses data | Komponen React dilarang memanggil `fetch()` atau `invoke()`; semua lewat `src/services/` |
| Body request | `camelCase`. Padanan `snake_case` (mis. `expected_version`) juga diterima. Field yang tidak dikenal ditolak |
| Query string | `camelCase`: `dateFrom`, `dateTo`, `page`, `pageSize`, `patientId` |
| Respons | `snake_case` |
| Uang | Bilangan bulat rupiah: `35000`. Tidak pernah string berformat atau desimal |
| Jumlah obat | Respons: angka, maksimal 3 desimal. Request: string `"10.000"` (disarankan) atau angka |
| Tanggal | `YYYY-MM-DD`, kalender WIB |
| Waktu | ISO-8601 UTC, ditampilkan sebagai WIB |
| Daftar | `data` berupa array; `meta` memuat `page`, `pageSize`, `total`, `totalPages`. Default 25, maksimal 100 |

### Bentuk respons

```json
{ "ok": true, "data": {}, "meta": { "requestId": "..." } }
```

```json
{
  "ok": false,
  "code": "INSUFFICIENT_STOCK",
  "error": "Stok Paracetamol 500 mg tidak mencukupi. Tersedia 4, diminta 5.",
  "details": {},
  "meta": { "requestId": "..." }
}
```

### Kode error

| Kode | HTTP | Arti untuk UI |
| :-- | :-: | :-- |
| `VALIDATION_ERROR` | 422 | Tampilkan pesan; `details.fields` berisi pesan per field |
| `PAYMENT_INSUFFICIENT` | 422 | Uang diterima kurang |
| `UNAUTHENTICATED` | 401 | Refresh sesi sekali, lalu ke halaman masuk |
| `PASSWORD_CHANGE_REQUIRED` | 403 | Arahkan ke ganti kata sandi |
| `FORBIDDEN` | 403 | Tidak punya izin |
| `NOT_FOUND` | 404 | Data tidak ada atau di luar akses pengguna |
| `VERSION_CONFLICT` | 409 | Muat ulang data; perangkat lain sudah mengubahnya |
| `IDEMPOTENCY_CONFLICT` | 409 | Kunci sama dipakai untuk isi berbeda |
| `INSUFFICIENT_STOCK`, `BATCH_EXPIRED` | 409 | Stok kurang, atau yang tersisa sudah kedaluwarsa |
| `PRICE_NOT_SET` | 409 | Obat belum punya harga aktif |
| `LIMIT_EXCEEDED` | 409 | Melebihi sisa resep |
| `PRESCRIPTION_LOCKED` | 409 | Status resep tidak mengizinkan aksi |
| `ALREADY_VOIDED` | 409 | Transaksi sudah di-void |
| `DUPLICATE_MEDICAL_RECORD_NO`, `DUPLICATE_INVOICE` | 409 | Nomor sudah terpakai |
| `CONFLICT` | 409 | Bentrok lain; pesan menjelaskan |
| `RATE_LIMITED` | 429 | Terlalu banyak percobaan; tunggu |
| `INTERNAL_ERROR` | 500 | Kesalahan server; sebutkan `requestId` ke admin |
| `SERVICE_UNAVAILABLE` | 503 | Database tidak terjangkau. Client memperlakukannya seperti `NETWORK_ERROR`: mode baca, dan hasil transaksi belum pasti |
| `NETWORK_ERROR` | - | Dibuat client: server tidak terjangkau |

### Idempotency

Header `Idempotency-Key` wajib untuk `POST /sales`, `POST /prescriptions/:id/dispense`, `POST /sales/:id/void`, `POST /purchase-invoices/:id/post`, `POST /inventory/adjustments/:id/post`, dan `POST /purchase-orders`.

- Satu aksi pengguna = satu kunci. Kirim ulang karena jaringan memakai kunci yang **sama**.
- Isi sama → hasil yang sama, tanpa transaksi baru. Isi berbeda → `IDEMPOTENCY_CONFLICT`.

---

## 2. Data yang dibedakan menurut izin

Server tidak pernah mengirim field yang tidak boleh dilihat; frontend tidak bertugas menyembunyikannya.

| Field | Hanya dikirim bila punya |
| :-- | :-- |
| `nik`, `address`, `notes` pasien (selain itu hanya `nik_masked`) | `patients.update` |
| `selling_price` pada obat | `sales.create` atau `pricing.read` |
| `purchase_cost`, `markup_mode`, `markup_value`, riwayat harga | `pricing.read` |
| `profit_per_unit`, `gross_margin_percent` | `pricing.profit.read` |
| `unit_cost`, `unit_cost_snapshot` pada batch, ledger, faktur | `purchases.read` atau `pricing.read` |
| KPI dan laporan laba | `dashboard.finance.read`, `reports.finance.read` |

Dokter hanya menerima resep miliknya. Kasir hanya menerima resep yang siap diserahkan. Surat pesanan beserta lampirannya hanya untuk `purchase_orders.read`.

---

## 3. Bentuk data utama

### Pasien

`id`, `medical_record_no`, `name`, `nik_masked`, `birth_date`, `gender` (`MALE`|`FEMALE`), `phone`, `is_archived`, `created_at`, `updated_at`, dan field terbatas pada §2.

### Obat

`id`, `sku`, `name`, `generic_name`, `brand_name`, `category_id`, `category_name`, `dosage_form`, `strength`, `unit_id`, `unit`, `unit_precision`, `barcode`, `min_stock`, `stock_qty`, `availability` (`AVAILABLE`|`OUT_OF_STOCK`), `is_active`, `updated_at`.

`stock_qty` adalah stok yang **boleh dikeluarkan**: batch aktif yang belum kedaluwarsa.

`purchase_order_type` adalah golongan surat pesanan: `REGULAR`, `PSYCHOTROPIC`, `OOT`, `PRECURSOR`, atau `null` bila apoteker belum menetapkannya. Jangan mengisinya dari nama obat.

### Persediaan

- **Batch**: `id`, `medicine_id`, `medicine_name`, `unit`, `batch_no`, `expiry_date`, `days_to_expiry`, `received_qty`, `remaining_qty`, `status`, `source`, `purchase_invoice_no`, `supplier_name`. `status`: `ACTIVE`, `EXPIRED`, `QUARANTINED`, `DEPLETED`, `VOIDED`.
- **Mutasi**: `movement_type`, `quantity_delta` (keluar bernilai negatif), `reference_type`, `reference_no`, `reversal_of_id`, `reason`, `actor_name`.
- **Penyesuaian**: `adjustment_no`, `type` (`CORRECTION`|`OPENING_BALANCE`), `status` (`DRAFT`|`POSTED`|`CANCELLED`), `reason`, `items[]` berisi `system_qty`, `counted_qty`, `delta_qty`.
- **Faktur pembelian**: `invoice_no`, `supplier_name`, `supplier_invoice_no`, `purchase_date`, `status` (`DRAFT`|`POSTED`|`VOIDED`), `subtotal_cost`, `discount_amount`, `grand_total_cost`, `version`, `items[]` berisi `medicine_name`, `unit`, `qty`, `unit_cost`, `line_discount`, `line_total`, `base_qty`, `batch_no`, `expiry_date`, serta `purchase_order_id`, `purchase_order_no`, dan `purchase_order_item_id` (`null` bila tidak tertaut). Saat mengubah draf, kirim ulang `purchaseOrderItemId` tiap baris; baris yang dikirim tanpanya lepas dari suratnya.

### Surat pesanan

| Field | Keterangan |
| :-- | :-- |
| `order_no`, `order_date` | Nomor surat digital dari server; nomor surat manual disalin dari suratnya |
| `order_type` | `REGULAR`, `PSYCHOTROPIC`, `OOT`, atau `PRECURSOR` |
| `source` | `DIGITAL` atau `MANUAL` |
| `status` | Lihat di bawah |
| `supplier_id`, `supplier_name` | PBF |
| `revision` | 0 untuk surat pertama |
| `version` | Kirim balik sebagai `expectedVersion` saat mengubah isi atau status |
| `items[]` | `qty` dalam `unit`. `base_qty`, `received_base_qty`, dan `remaining_base_qty` dalam `base_unit` |
| `attachments[]` | `file_name`, `mime_type`, `size_bytes`, `sha256`. Isinya diunduh terpisah |
| `revisions[]` | Isi yang pernah disahkan: `revision`, `is_sample`, `approved_at`, `approved_by_name` |
| `receipts[]` | Baris faktur yang tertaut, termasuk faktur draf dan batal; lihat `invoice_status` |

| Status | Label UI | Isi bisa diubah | Barang bisa diterima |
| :-- | :-- | :-: | :-: |
| `DRAFT` | Draf | Ya | Tidak |
| `IN_REVIEW` | Perlu disahkan | Tidak | Tidak |
| `APPROVED` | Disahkan | Tidak | Tidak |
| `RECORDED` | Dicatat | Ya | Tidak |
| `VERIFIED` | Terverifikasi | Tidak | Tidak |
| `ORDERED` | Sudah dipesan | Tidak | Ya |
| `PARTIALLY_RECEIVED` | Diterima sebagian | Tidak | Ya |
| `RECEIVED` | Diterima lengkap | Tidak | Tidak |
| `CANCELLED` | Dibatalkan | Tidak | Tidak |

`GET /purchase-orders/:id/letter` memberi isi surat yang siap ditampilkan. PDF-nya memakai isi yang sama, jadi client tidak menyusun surat sendiri. Lampiran diunggah sebagai JSON berisi `fileName` dan `contentBase64`, maksimal 8 MB sebelum dikodekan.

### Resep

| Field | Keterangan |
| :-- | :-- |
| `prescription_no` | Dari server |
| `patient_id`, `patient_name`, `medical_record_no` | Pasien |
| `doctor_id`, `doctor_name` | Dokter penulis |
| `prescription_date` | Tanggal resep, boleh mundur |
| `recorded_at` | Waktu server saat dicatat; tidak bisa diubah |
| `valid_until` | Opsional; setelah lewat, resep `EXPIRED` |
| `repeat_schedule`, `period_start`, `period_end` | `ONCE` atau `MONTHLY` beserta periodenya (maksimal 31 hari) |
| `parent_prescription_id`, `parent_prescription_no` | Resep periode sebelumnya |
| `consultation_fee`, `consultation_fee_status` | `UNBILLED`, `BILLED`, `REVERSED`, `WAIVED` |
| `status` | Lihat di bawah |
| `version` | Kirim balik sebagai `expectedVersion` saat mengubah atau menyerahkan |
| `items[]` | `id`, `medicine_id`, `medicine_name`, `unit`, `unit_precision` (kosong untuk obat tanpa master), `dosage_instruction`, `quantity_prescribed`, `quantity_dispensed`, `quantity_remaining`, `notes` |

| Status | Label UI | Bisa diserahkan |
| :-- | :-- | :-: |
| `DRAFT` | Draf | Tidak |
| `ACTIVE` | Aktif | Ya |
| `PARTIALLY_DISPENSED` | Diambil sebagian | Ya |
| `COMPLETED` | Selesai | Tidak |
| `EXPIRED` | Kedaluwarsa | Tidak |
| `ARCHIVED` | Arsip | Tidak |
| `CANCELLED` | Dibatalkan | Tidak |

Item dengan `medicine_id: null` adalah obat tulisan manual. Item ini baru bisa diserahkan setelah petugas apotek menghubungkannya ke master obat.

### Penjualan

`id`, `receipt_no`, `sale_type`, `status` (`PAID`|`VOIDED`), `sold_at`, `cashier_name`, `patient_name`, `medical_record_no`, `prescription_no`, `subtotal`, `discount_total`, `consultation_fee`, `grand_total`, `amount_paid`, `change_amount`, `items[]`, `payments[]`, `void_reason`, `voided_at`.

```text
nilai baris  = bulatkan(qty × harga jual) − diskon baris
subtotal     = jumlah nilai baris
grand_total  = subtotal − discount_total + consultation_fee
kembalian    = uang diterima − grand_total      (hanya dari pembayaran CASH)
```

Client hanya mengirim obat, jumlah, diskon yang diminta, dan pembayaran. Harga dan total dihitung server.

`expectedTotal` (opsional) adalah total yang tampil di layar. Bila berbeda dari hitungan server, transaksi ditolak dengan `CONFLICT` agar petugas memeriksa ulang.

**Pratinjau** (`POST /sales/quote`, `POST /prescriptions/:id/dispense-quote`) memberi total yang sama dengan checkout, `can_checkout`, dan `issue` per baris: `INSUFFICIENT_STOCK`, `BATCH_EXPIRED`, `PRICE_NOT_SET`, `INACTIVE`.

### Penyerahan dan dokumen

- `POST /prescriptions/:id/dispense` menjawab `sale`, `dispensing_event_id`, `event_no`, dan `prescription` (`status`, `version`, sisa per item).
- **Struk** (`/sales/:id/receipt-data`), **salinan resep** (`/dispensing-events/:id/apograph-data`), dan **surat resep** (`/prescriptions/:id/print-data`) menyertakan `pharmacy`, `previous_prints`, dan `printed_at`. Setelah mencetak, client memanggil `POST /document-prints` dengan `documentType` `RECEIPT`, `APOGRAPH`, atau `PRESCRIPTION`.

### Ringkasan dan laporan

- `GET /dashboard/summary` hanya memuat bagian yang boleh dilihat pengguna. Bagian lain **tidak ada** di respons: `sales`, `recent_sales` (`sales.read`), `prescriptions`, `attention_prescriptions` (hak baca resep), `finance` (`dashboard.finance.read`), `medicines`, `patients`. `trend[]` berisi satu baris per hari WIB, termasuk hari kosong.
- `sales.scope` dan `sales_scope`: `ALL`, atau `OWN` bila pengguna tidak punya `reports.operational.read` (hanya transaksinya sendiri).
- Transaksi `VOIDED` tidak masuk angka penjualan; ditampilkan sebagai `voided_count` dan `voided_total`.
- `payments[]` adalah uang bersih per metode: kembalian sudah dikurangkan dari `CASH`, sehingga jumlahnya sama dengan `grand_total`.

```text
laba kotor obat = (subtotal − diskon transaksi) − harga pokok saat terjual
biaya konsultasi  tidak masuk laba obat; dilaporkan di consultation_fee
laba per obat     belum dikurangi diskon transaksi; selisihnya = transaction_discount
```

### Ekspor

`POST /exports` dengan `type`, `format` (`PDF`|`XLSX`|`CSV`), dan `filters` yang sama dengan query daftarnya. Jawabannya `202` berisi pekerjaan; tanyakan `GET /exports/:id` sampai `status` menjadi `SUCCESS` atau `FAILED`, lalu ambil `GET /exports/:id/download`.

- `status`: `PENDING`, `RUNNING`, `SUCCESS`, `FAILED` (lihat `error_message`), `EXPIRED`.
- Berkas hanya bisa diunduh pembuatnya, selama `expires_at` belum lewat dan izinnya masih berlaku.
- Kolom harga pokok dan laba tidak ada di berkas bila pembuatnya tidak berhak.
- CSV memuat tabel pertama saja, tanpa judul dan total.

---

### Backup dan status sistem

Hanya untuk izin `backup.*` (admin). Tidak ada endpoint restore; lihat `BACKUP-RESTORE.md`.

- `GET /admin/system-status` → `alerts[{level: critical|warning, code, message}]`, `database`, `disk`, `memory`, `cpu`, `backup{configured, scheduler_enabled, offsite_enabled, last_status, last_success_at, last_restore_drill_at}`. Tampilkan `alerts` apa adanya; pesannya sudah siap dibaca.
- `POST /admin/backups` → `202` dengan status `RUNNING`; pantau lewat `GET /admin/backups/:id`. `CONFLICT` bila masih ada yang berjalan atau server belum dikonfigurasi.
- Baris backup: `type` `DAILY|WEEKLY|QUARTERLY|MANUAL`, `status` `RUNNING|SUCCESS|FAILED`, `offsite_status` `DISABLED|PENDING|UPLOADED|FAILED`, `can_download`, `error_message`.
- `GET /admin/backups/:id/download` → berkas `.tar` terenkripsi.
- `POST /admin/restore-drills` menerima isi berkas `--report` dari `npm run restore:check` tanpa diubah.

## 4. Contoh request

### Penjualan retail: `POST /sales`

```json
{
  "patientId": null,
  "items": [{ "medicineId": "uuid", "quantity": "1.000", "discountAmount": 0 }],
  "payments": [{ "method": "CASH", "amount": 50000 }],
  "notes": null
}
```

### Penyerahan resep: `POST /prescriptions/:id/dispense`

```json
{
  "expectedVersion": 3,
  "items": [{ "prescriptionItemId": "uuid", "quantity": "10.000" }],
  "payments": [{ "method": "QRIS", "amount": 43000 }],
  "notes": "Penyerahan sebagian"
}
```

### Void: `POST /sales/:id/void`

```json
{ "reason": "Salah input jumlah obat" }
```

---

## 5. Driver data frontend

| Driver | Kegunaan |
| :-- | :-- |
| `HTTP` | Default. Satu-satunya driver yang boleh dipakai build production |
| `MOCK` | Demo tampilan tanpa server (`VITE_DATA_DRIVER=MOCK npm run dev`). Hanya mencakup resep, pasien, obat, histori, dan ringkasan |
| `TAURI` | Tidak dipakai sebagai sumber data |

Data MOCK wajib fiktif. Saat server tidak terjangkau, frontend hanya menampilkan data yang sudah dimuat dan memblokir semua aksi tulis.
