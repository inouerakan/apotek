# Referensi API

Dibuat otomatis dari kode dengan `npm run docs:api` di folder `server`. Jangan diubah manual.

Bentuk respons, kode error, dan aturan umum ada di [DATA_CONTRACT.md](DATA_CONTRACT.md).

Jumlah endpoint: 133, ditambah `GET /health/live` dan `GET /health/ready` tanpa awalan untuk pemantauan.

## Autentikasi

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `POST /api/v1/auth/login` | publik | Masuk dengan username dan kata sandi |
| `POST /api/v1/auth/refresh` | publik | Menukar refresh token (sekali pakai) dengan sesi baru |
| `POST /api/v1/auth/logout` | publik | Mengakhiri sesi perangkat ini |
| `POST /api/v1/auth/logout-all` | cukup login | Mengakhiri sesi di semua perangkat |
| `GET /api/v1/auth/me` | cukup login | Profil, role, dan permission pengguna |
| `POST /api/v1/auth/change-password` | cukup login | Mengganti kata sandi sendiri |

Body `POST /api/v1/auth/login`

```ts
{
  username: string
  password: string
  deviceLabel?: string | null
}
```

Body `POST /api/v1/auth/refresh`

```ts
{
  refreshToken?: string
}
```

Body `POST /api/v1/auth/logout`

```ts
{
  refreshToken?: string
}
```

Body `POST /api/v1/auth/change-password`

```ts
{
  currentPassword: string
  newPassword: string
}
```

## Pengguna dan role

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `GET /api/v1/users` | `users.read` | Daftar pengguna |
| `POST /api/v1/users` | `users.create` | Menambah pengguna; kata sandi sementara dikembalikan sekali |
| `PATCH /api/v1/users/:id` | `users.update` | Mengubah profil atau mengaktifkan kembali pengguna |
| `POST /api/v1/users/:id/deactivate` | `users.deactivate` | Menonaktifkan pengguna dan mencabut semua sesinya |
| `POST /api/v1/users/:id/reset-password` | `users.update` | Membuat kata sandi sementara baru |
| `PUT /api/v1/users/:id/roles` | `roles.manage` | Mengganti role pengguna |
| `GET /api/v1/roles` | `users.read` | Daftar role beserta permission |
| `GET /api/v1/permissions` | `users.read` | Daftar permission |
| `PUT /api/v1/roles/:code/permissions` | `roles.manage` | Mengganti permission sebuah role (kecuali Admin) |

Query `GET /api/v1/users`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
  search?: string
  active?: "true" | "false"
}
```

Body `POST /api/v1/users`

```ts
{
  username: string
  displayName: string
  email?: string | "" | null
  roles?: ["ADMIN" | "PHARMACIST" | "CASHIER" | "DOCTOR"]
}
```

Body `PATCH /api/v1/users/:id`

```ts
{
  displayName?: string
  email?: string | "" | null
  isActive?: true
}
```

Body `PUT /api/v1/users/:id/roles`

```ts
{
  roles: ["ADMIN" | "PHARMACIST" | "CASHIER" | "DOCTOR"]
}
```

Body `PUT /api/v1/roles/:code/permissions`

```ts
{
  permissions: ["dashboard.read" | "dashboard.finance.read" | "users.read" | "users.create" | "users.update" | "users.deactivate" | "roles.manage" | "patients.read" | "patients.create" | "patients.update" | "patients.archive" | "doctors.read" | "doctors.manage" | "medicines.read" | "medicines.create" | "medicines.update" | "medicines.archive" | "pricing.read" | "pricing.manage" | "pricing.profit.read" | "suppliers.read" | "suppliers.manage" | "purchases.read" | "purchases.create" | "purchases.post" | "purchases.void" | "purchase_orders.read" | "purchase_orders.create" | "purchase_orders.approve" | "inventory.read" | "inventory.adjust" | "inventory.expired.read" | "prescriptions.read.all" | "prescriptions.read.own" | "prescriptions.create" | "prescriptions.update.own" | "prescriptions.update.any" | "prescriptions.archive" | "prescriptions.cancel" | "consultation_fee.waive" | "dispensing.create" | "dispensing.read" | "dispensing.void" | "sales.read" | "sales.create" | "sales.void" | "sales.discount.apply" | "reports.operational.read" | "reports.finance.read" | "reports.export" | "settings.pharmacy.manage" | "settings.consultation_fee.manage" | "backup.read" | "backup.create" | "backup.restore" | "audit.read"]
}
```

## Audit

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `GET /api/v1/audit-logs` | `audit.read` | Jejak audit |

Query `GET /api/v1/audit-logs`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
  dateFrom?: string
  dateTo?: string
  action?: string
  entityType?: string
  entityId?: string
  actorUserId?: uuid
}
```

## Pasien

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `GET /api/v1/patients` | `patients.read` | Cari pasien lewat No. RM, nama, atau telepon |
| `GET /api/v1/patients/:id` | `patients.read` | Detail pasien |
| `POST /api/v1/patients` | `patients.create` | Menambah pasien; No. RM dibuat server bila dikosongkan |
| `PATCH /api/v1/patients/:id` | `patients.update` | Mengubah pasien |
| `POST /api/v1/patients/:id/archive` | `patients.archive` | Mengarsipkan pasien |
| `POST /api/v1/patients/:id/restore` | `patients.archive` | Mengembalikan pasien dari arsip |

Query `GET /api/v1/patients`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
  search?: string
  archived?: "true" | "false"
}
```

Body `POST /api/v1/patients`

```ts
{
  medicalRecordNo?: string | "" | null
  name: string
  nik?: string | "" | null
  birthDate?: string | "" | null
  gender?: "MALE" | "FEMALE" | null
  phone?: string | "" | null
  address?: string | null
  notes?: string | null
}
```

Body `PATCH /api/v1/patients/:id`

```ts
{
  medicalRecordNo?: string
  name?: string
  nik?: string | "" | null
  birthDate?: string | "" | null
  gender?: "MALE" | "FEMALE" | null
  phone?: string | "" | null
  address?: string | null
  notes?: string | null
}
```

## Dokter

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `GET /api/v1/doctors` | `doctors.read` | Daftar dokter |
| `POST /api/v1/doctors` | `doctors.manage` | Menambah dokter |
| `PATCH /api/v1/doctors/:id` | `doctors.manage` | Mengubah dokter atau akun login-nya |

Query `GET /api/v1/doctors`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
  search?: string
  active?: "true" | "false"
}
```

Body `POST /api/v1/doctors`

```ts
{
  name: string
  licenseNo?: string | null
  phone?: string | null
  userId?: uuid | null
}
```

Body `PATCH /api/v1/doctors/:id`

```ts
{
  name?: string
  isActive?: boolean
  licenseNo?: string | null
  phone?: string | null
  userId?: uuid | null
}
```

## Obat

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `GET /api/v1/medicines` | `medicines.read` | Cari obat; field harga mengikuti izin |
| `GET /api/v1/medicines/:id` | `medicines.read` | Detail obat dan konversi satuannya |
| `GET /api/v1/medicines/:id/stock` | `medicines.read` | Stok tersedia |
| `POST /api/v1/medicines` | `medicines.create` | Menambah obat |
| `PATCH /api/v1/medicines/:id` | `medicines.update` | Mengubah obat |
| `PUT /api/v1/medicines/:id/conversions` | `medicines.update` | Mengganti konversi satuan obat |
| `POST /api/v1/medicines/:id/archive` | `medicines.archive` | Mengarsipkan obat yang stoknya sudah habis |
| `POST /api/v1/medicines/:id/restore` | `medicines.archive` | Mengembalikan obat dari arsip |
| `GET /api/v1/medicine-categories` | `medicines.read` | Daftar kategori obat |
| `POST /api/v1/medicine-categories` | `medicines.create` | Menambah kategori |
| `PATCH /api/v1/medicine-categories/:id` | `medicines.update` | Mengubah kategori |
| `GET /api/v1/units` | `medicines.read` | Daftar satuan |
| `POST /api/v1/units` | `medicines.create` | Menambah satuan |
| `PATCH /api/v1/units/:id` | `medicines.update` | Mengubah nama atau presisi satuan |

Query `GET /api/v1/medicines`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
  search?: string
  availability?: "ALL" | "AVAILABLE" | "OUT_OF_STOCK" | "LOW_STOCK" | "EXPIRED"  // bawaan "ALL"
  categoryId?: uuid
  orderType?: "REGULAR" | "PSYCHOTROPIC" | "OOT" | "PRECURSOR" | "NONE"
  archived?: "true" | "false"
}
```

Body `POST /api/v1/medicines`

```ts
{
  name: string
  baseUnitId: uuid
  purchaseOrderType: "REGULAR" | "PSYCHOTROPIC" | "OOT" | "PRECURSOR"
  sku?: string | null
  genericName?: string | null
  brandName?: string | null
  categoryId?: uuid | null
  dosageForm?: string | null
  strength?: string | null
  barcode?: string | null
  minStock?: string,number
}
```

Body `PATCH /api/v1/medicines/:id`

```ts
{
  name?: string
  baseUnitId?: uuid
  purchaseOrderType?: "REGULAR" | "PSYCHOTROPIC" | "OOT" | "PRECURSOR"
  sku?: string | null
  genericName?: string | null
  brandName?: string | null
  categoryId?: uuid | null
  dosageForm?: string | null
  strength?: string | null
  barcode?: string | null
  minStock?: string,number
}
```

Body `PUT /api/v1/medicines/:id/conversions`

```ts
{
  conversions: [{
    unitId: uuid
    toBaseFactor: string,number
  }]
}
```

Body `POST /api/v1/medicine-categories`

```ts
{
  name: string
}
```

Body `PATCH /api/v1/medicine-categories/:id`

```ts
{
  name?: string
  isActive?: boolean
}
```

Body `POST /api/v1/units`

```ts
{
  code: string
  name: string
  precisionScale?: integer  // bawaan 0
}
```

Body `PATCH /api/v1/units/:id`

```ts
{
  name?: string
  precisionScale?: integer
}
```

## Harga

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `GET /api/v1/medicines/:id/pricing` | `pricing.read` | Harga aktif dan harga beli terakhir |
| `PATCH /api/v1/medicines/:id/pricing` | `pricing.manage` | Membuat versi harga baru |
| `GET /api/v1/medicines/:id/price-history` | `pricing.read` | Riwayat harga |
| `POST /api/v1/pricing/preview` | `pricing.profit.read` | Menghitung harga jual, laba, dan margin tanpa menyimpan |

Body `PATCH /api/v1/medicines/:id/pricing`

```ts
{
  purchaseCost: integer
  markupMode: "PERCENT" | "NOMINAL"
  markupValue: number,string
}
```

Query `GET /api/v1/medicines/:id/price-history`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
}
```

Body `POST /api/v1/pricing/preview`

```ts
{
  purchaseCost: integer
  markupMode: "PERCENT" | "NOMINAL"
  markupValue: number,string
}
```

## Supplier

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `GET /api/v1/suppliers` | `suppliers.read` | Daftar supplier |
| `POST /api/v1/suppliers` | `suppliers.manage` | Menambah supplier |
| `PATCH /api/v1/suppliers/:id` | `suppliers.manage` | Mengubah atau menonaktifkan supplier |

Query `GET /api/v1/suppliers`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
  search?: string
  active?: "true" | "false"
}
```

Body `POST /api/v1/suppliers`

```ts
{
  name: string
  phone?: string | null
  email?: string | "" | null
  address?: string | null
  taxId?: string | null
}
```

Body `PATCH /api/v1/suppliers/:id`

```ts
{
  name?: string
  isActive?: boolean
  phone?: string | null
  email?: string | "" | null
  address?: string | null
  taxId?: string | null
}
```

## Surat pesanan

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `GET /api/v1/purchase-orders` | `purchase_orders.read` | Daftar surat pesanan digital dan manual |
| `GET /api/v1/purchase-orders/:id` | `purchase_orders.read` | Detail surat: baris, jumlah diterima, lampiran, revisi, dan faktur yang ditautkan |
| `GET /api/v1/purchase-orders/:id/history` | `purchase_orders.read` | Riwayat perubahan satu surat |
| `POST /api/v1/purchase-orders` | `purchase_orders.create` | Membuat draf surat digital, atau mencatat surat manual; stok tidak berubah. Wajib `Idempotency-Key` |
| `PATCH /api/v1/purchase-orders/:id` | `purchase_orders.create` | Mengganti isi surat yang belum diajukan atau belum diverifikasi |
| `POST /api/v1/purchase-orders/:id/submit` | `purchase_orders.create` | Mengajukan draf untuk disahkan; isinya terkunci |
| `POST /api/v1/purchase-orders/:id/return` | `purchase_orders.create` atau `purchase_orders.approve` | Mengembalikan surat yang diajukan menjadi draf |
| `POST /api/v1/purchase-orders/:id/approve` | `purchase_orders.approve` | Mengesahkan surat digital, atau memverifikasi surat manual terhadap lampirannya |
| `POST /api/v1/purchase-orders/:id/order` | `purchase_orders.create` | Menandai surat sudah dikirim ke PBF |
| `POST /api/v1/purchase-orders/:id/revise` | `purchase_orders.approve` | Membuka surat yang sudah disahkan sebagai revisi baru; isi lama tetap tersimpan |
| `POST /api/v1/purchase-orders/:id/cancel` | `purchase_orders.create` atau `purchase_orders.approve` | Membatalkan surat yang belum menerima barang; surat yang sudah disahkan butuh hak mengesahkan |
| `GET /api/v1/purchase-orders/:id/letter` | `purchase_orders.read` | Isi surat digital untuk pratinjau dan cetak |
| `GET /api/v1/purchase-orders/:id/letter-pdf` | `purchase_orders.read` | Surat digital sebagai PDF A4 |
| `POST /api/v1/purchase-orders/:id/attachments` | `purchase_orders.create` | Mengunggah foto atau PDF surat; berkas asli disimpan tanpa diubah |
| `GET /api/v1/purchase-orders/:id/attachments/:attachmentId` | `purchase_orders.read` | Mengunduh berkas asli sebuah lampiran |
| `POST /api/v1/purchase-orders/:id/attachments/:attachmentId/remove` | `purchase_orders.create` | Melepas lampiran yang salah unggah; isinya tetap tersimpan |
| `GET /api/v1/purchase-order-templates/:type` | `purchase_orders.read` | Contoh satu format surat dengan identitas apotek dan data fiktif |
| `GET /api/v1/purchase-order-templates/:type/pdf` | `purchase_orders.read` | Contoh format surat sebagai PDF bertanda SAMPLE |

Query `GET /api/v1/purchase-orders`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
  dateFrom?: string
  dateTo?: string
  search?: string
  type?: "REGULAR" | "PSYCHOTROPIC" | "OOT" | "PRECURSOR"
  source?: "DIGITAL" | "MANUAL"
  status?: "DRAFT" | "IN_REVIEW" | "APPROVED" | "RECORDED" | "VERIFIED" | "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED"
  supplierId?: uuid
  receivable?: "true" | "false"
}
```

Body `POST /api/v1/purchase-orders`

```ts
{
  source: "DIGITAL" | "MANUAL"
  orderType: "REGULAR" | "PSYCHOTROPIC" | "OOT" | "PRECURSOR"
  orderNo?: string | null
  supplierId: uuid
  orderDate: string
  notes?: string | null
  items: [{
    medicineId: uuid
    unitId?: uuid | null
    quantity: string,number
    notes?: string | null
  }]
}
```

Body `PATCH /api/v1/purchase-orders/:id`

```ts
{
  expectedVersion: integer
  orderNo?: string | null
  supplierId: uuid
  orderDate: string
  notes?: string | null
  items: [{
    medicineId: uuid
    unitId?: uuid | null
    quantity: string,number
    notes?: string | null
  }]
}
```

Body `POST /api/v1/purchase-orders/:id/submit`

```ts
{
  expectedVersion: integer
}
```

Body `POST /api/v1/purchase-orders/:id/return`

```ts
{
  expectedVersion: integer
  reason: string
}
```

Body `POST /api/v1/purchase-orders/:id/approve`

```ts
{
  expectedVersion: integer
}
```

Body `POST /api/v1/purchase-orders/:id/order`

```ts
{
  expectedVersion: integer
}
```

Body `POST /api/v1/purchase-orders/:id/revise`

```ts
{
  expectedVersion: integer
  reason: string
}
```

Body `POST /api/v1/purchase-orders/:id/cancel`

```ts
{
  expectedVersion: integer
  reason: string
}
```

Query `GET /api/v1/purchase-orders/:id/letter`

```ts
{
  revision?: integer
}
```

Query `GET /api/v1/purchase-orders/:id/letter-pdf`

```ts
{
  revision?: integer
}
```

Body `POST /api/v1/purchase-orders/:id/attachments`

```ts
{
  fileName: string
  contentBase64: string
  description?: string | null
}
```

Body `POST /api/v1/purchase-orders/:id/attachments/:attachmentId/remove`

```ts
{
  reason: string
}
```

## Pembelian

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `GET /api/v1/purchase-invoices` | `purchases.read` | Daftar faktur pembelian |
| `GET /api/v1/purchase-invoices/:id` | `purchases.read` | Detail faktur beserta semua barisnya |
| `POST /api/v1/purchase-invoices` | `purchases.create` | Membuat draf faktur; stok belum berubah |
| `PATCH /api/v1/purchase-invoices/:id` | `purchases.create` | Mengganti isi draf faktur |
| `POST /api/v1/purchase-invoices/:id/post` | `purchases.post` | Memposting faktur: semua baris masuk stok sekaligus. Wajib `Idempotency-Key` |
| `POST /api/v1/purchase-invoices/:id/void` | `purchases.create` atau `purchases.void` | Membatalkan draf, atau faktur terposting yang stoknya masih utuh |
| `POST /api/v1/purchase-invoices/:id/order-links` | `purchases.post` | Menautkan baris faktur ke surat pesanan, atau melepasnya; stok tidak berubah |

Query `GET /api/v1/purchase-invoices`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
  dateFrom?: string
  dateTo?: string
  search?: string
  status?: "DRAFT" | "POSTED" | "VOIDED"
  supplierId?: uuid
  medicineId?: uuid
}
```

Body `POST /api/v1/purchase-invoices`

```ts
{
  supplierId?: uuid | null
  supplierInvoiceNo?: string | null
  purchaseDate: string
  discountAmount?: integer
  notes?: string | null
  items: [{
    medicineId: uuid
    unitId?: uuid | null
    quantity: string,number
    unitCost: integer
    lineDiscount?: integer
    batchNo?: string | null
    expiryDate: string
    purchaseOrderItemId: uuid
  }]
}
```

Body `PATCH /api/v1/purchase-invoices/:id`

```ts
{
  expectedVersion: integer
  supplierId?: uuid | null
  supplierInvoiceNo?: string | null
  purchaseDate: string
  discountAmount?: integer
  notes?: string | null
  items: [{
    medicineId: uuid
    unitId?: uuid | null
    quantity: string,number
    unitCost: integer
    lineDiscount?: integer
    batchNo?: string | null
    expiryDate: string
    purchaseOrderItemId: uuid
  }]
}
```

Body `POST /api/v1/purchase-invoices/:id/void`

```ts
{
  reason: string
}
```

Body `POST /api/v1/purchase-invoices/:id/order-links`

```ts
{
  expectedVersion: integer
  links: [{
    invoiceItemId: uuid
    purchaseOrderItemId: uuid | null
  }]
}
```

## Persediaan

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `GET /api/v1/inventory/stock` | `inventory.read` | Stok per obat: tersedia, hampir kedaluwarsa, kedaluwarsa, dan karantina |
| `GET /api/v1/inventory/batches` | `inventory.read` | Daftar batch |
| `PATCH /api/v1/inventory/batches/:id` | `inventory.adjust` | Mengoreksi nomor batch, tanggal kedaluwarsa, atau karantina |
| `GET /api/v1/inventory/movements` | `inventory.read` | Ledger mutasi stok |
| `GET /api/v1/inventory/reconciliation` | `inventory.read` | Mencocokkan sisa setiap batch dengan ledger |
| `GET /api/v1/inventory/adjustments` | `inventory.read` | Daftar penyesuaian stok |
| `GET /api/v1/inventory/adjustments/:id` | `inventory.read` | Detail penyesuaian: jumlah sistem, hasil hitung, dan selisih |
| `POST /api/v1/inventory/adjustments` | `inventory.adjust` | Membuat draf penyesuaian; stok belum berubah |
| `POST /api/v1/inventory/adjustments/:id/post` | `inventory.adjust` | Menerapkan penyesuaian ke stok. Wajib `Idempotency-Key` |
| `POST /api/v1/inventory/adjustments/:id/cancel` | `inventory.adjust` | Membatalkan draf penyesuaian |

Query `GET /api/v1/inventory/stock`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
  search?: string
  availability?: "ALL" | "AVAILABLE" | "OUT_OF_STOCK" | "LOW_STOCK" | "EXPIRED"  // bawaan "ALL"
  expiry?: "ALL" | "SOON" | "EXPIRED"  // bawaan "ALL"
  withinDays?: integer  // bawaan 90
  categoryId?: uuid
  orderType?: "REGULAR" | "PSYCHOTROPIC" | "OOT" | "PRECURSOR" | "NONE"
}
```

Query `GET /api/v1/inventory/batches`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
  search?: string
  medicineId?: uuid
  expiryFrom?: string
  expiryTo?: string
  status?: "IN_STOCK" | "ACTIVE" | "EXPIRED" | "QUARANTINED" | "DEPLETED" | "VOIDED"
}
```

Body `PATCH /api/v1/inventory/batches/:id`

```ts
{
  batchNo?: string | null
  expiryDate?: string | "" | null
  status?: "ACTIVE" | "QUARANTINED"
  reason: string
}
```

Query `GET /api/v1/inventory/movements`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
  dateFrom?: string
  dateTo?: string
  medicineId?: uuid
  batchId?: uuid
  movementType?: "PURCHASE_IN" | "SALE_OUT" | "DISPENSE_OUT" | "RETURN_IN" | "ADJUSTMENT_IN" | "ADJUSTMENT_OUT" | "VOID_REVERSAL" | "OPENING_BALANCE"
}
```

Query `GET /api/v1/inventory/adjustments`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
  dateFrom?: string
  dateTo?: string
  search?: string
  status?: "DRAFT" | "POSTED" | "CANCELLED"
}
```

Body `POST /api/v1/inventory/adjustments`

```ts
{
  type?: "CORRECTION" | "OPENING_BALANCE"  // bawaan "CORRECTION"
  reason: string
  items: [{
    batchId: uuid
    countedQty: string,number
  } | {
    medicineId: uuid
    countedQty: string,number
    unitCost: integer
    batchNo?: string | null
    expiryDate?: string | "" | null
  }]
}
```

## Resep

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `GET /api/v1/prescriptions` | `prescriptions.read.all` atau `prescriptions.read.own` atau `dispensing.create` | Daftar resep sesuai lingkup akses pengguna |
| `GET /api/v1/patients/:id/prescriptions` | `prescriptions.read.all` atau `prescriptions.read.own` atau `dispensing.create` | Riwayat resep seorang pasien |
| `GET /api/v1/prescriptions/:id` | `prescriptions.read.all` atau `prescriptions.read.own` atau `dispensing.create` | Detail resep |
| `POST /api/v1/prescriptions` | `prescriptions.create` | Membuat resep; stok tidak berubah |
| `PATCH /api/v1/prescriptions/:id` | `prescriptions.update.any` atau `prescriptions.update.own` | Mengubah resep dengan pemeriksaan versi |
| `POST /api/v1/prescriptions/:id/items/:itemId/link-medicine` | `prescriptions.update.any` | Menghubungkan obat yang ditulis manual ke master |
| `PATCH /api/v1/prescriptions/:id/consultation-fee` | `consultation_fee.waive` | Mengubah atau membebaskan biaya konsultasi yang belum ditagih |
| `POST /api/v1/prescriptions/:id/archive` | `prescriptions.archive` | Mengarsipkan resep |
| `POST /api/v1/prescriptions/:id/restore` | `prescriptions.archive` | Mengembalikan resep dari arsip |
| `POST /api/v1/prescriptions/:id/cancel` | `prescriptions.cancel` | Membatalkan resep yang obatnya belum diserahkan |
| `GET /api/v1/prescriptions/:id/print-data` | `prescriptions.read.all` atau `prescriptions.read.own` | Data surat resep |
| `GET /api/v1/prescriptions/:id/continuation-suggestions` | `prescriptions.create` | Bahan resep periode berikutnya; tidak membuat resep |
| `GET /api/v1/dosage-instructions/suggestions` | `prescriptions.create` | Saran teks aturan pakai dari daftar global dan riwayat |
| `GET /api/v1/dosage-instructions` | `medicines.read` atau `prescriptions.create` | Daftar global aturan pakai |
| `POST /api/v1/dosage-instructions` | `medicines.create` atau `medicines.update` atau `prescriptions.create` | Menambahkan aturan pakai global |
| `POST /api/v1/dosage-instructions/:id/delete` | `medicines.create` atau `medicines.update` | Menghapus aturan pakai global |

Query `GET /api/v1/prescriptions`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
  dateFrom?: string
  dateTo?: string
  search?: string
  status?: "OPEN" | "DRAFT" | "ACTIVE" | "PARTIALLY_DISPENSED" | "COMPLETED" | "EXPIRED" | "ARCHIVED" | "CANCELLED"
  patientId?: uuid
  doctorId?: uuid
  repeatSchedule?: "ONCE" | "MONTHLY"
  periodEndFrom?: string
  periodEndTo?: string
  needsContinuation?: "true" | "false"
}
```

Query `GET /api/v1/patients/:id/prescriptions`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
}
```

Body `POST /api/v1/prescriptions`

```ts
{
  patientId: uuid
  doctorId?: uuid | null
  prescriptionDate?: string | "" | null
  validUntil?: string | "" | null
  repeatSchedule?: "ONCE" | "MONTHLY"  // bawaan "ONCE"
  periodStart?: string | "" | null
  periodEnd?: string | "" | null
  parentPrescriptionId?: uuid | null
  notes?: string | null
  status?: "DRAFT" | "ACTIVE"  // bawaan "ACTIVE"
  items: [{
    medicineId?: uuid | null
    medicineName?: string | null
    unit?: string | null
    dosageInstruction?: string | null
    quantityPrescribed: string,number
    notes?: string | null
  }]
}
```

Body `PATCH /api/v1/prescriptions/:id`

```ts
{
  expectedVersion: integer
  patientId?: uuid
  prescriptionDate?: string
  validUntil?: string | "" | null
  repeatSchedule?: "ONCE" | "MONTHLY"
  periodStart?: string | "" | null
  periodEnd?: string | "" | null
  notes?: string | null
  status?: "ACTIVE"
  items?: [{
    id?: uuid | null
    medicineId?: uuid | null
    medicineName?: string | null
    unit?: string | null
    dosageInstruction?: string | null
    quantityPrescribed: string,number
    notes?: string | null
  }]
  reason?: string | null
}
```

Body `POST /api/v1/prescriptions/:id/items/:itemId/link-medicine`

```ts
{
  expectedVersion: integer
  medicineId: uuid
  quantityPrescribed?: string,number
}
```

Body `PATCH /api/v1/prescriptions/:id/consultation-fee`

```ts
{
  expectedVersion: integer
  amount?: integer
  waive?: boolean  // bawaan false
  reason: string
}
```

Body `POST /api/v1/prescriptions/:id/cancel`

```ts
{
  reason: string
}
```

Query `GET /api/v1/dosage-instructions/suggestions`

```ts
{
  q?: string
}
```

Query `GET /api/v1/dosage-instructions`

```ts
{
  q?: string
}
```

Body `POST /api/v1/dosage-instructions`

```ts
{
  instructionText: string
}
```

## Kasir

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `POST /api/v1/sales/quote` | `sales.create` | Pratinjau harga dan stok keranjang; tidak mengikat |
| `POST /api/v1/sales` | `sales.create` | Penjualan retail. Wajib `Idempotency-Key` |
| `GET /api/v1/sales` | `sales.read` | Daftar transaksi |
| `GET /api/v1/sales/:id` | `sales.read` | Detail transaksi |
| `GET /api/v1/sales/:id/receipt-data` | `sales.read` | Data struk pembelian |
| `POST /api/v1/sales/:id/void` | `sales.void` | Membatalkan transaksi seutuhnya; penyerahan resep juga butuh izin dispensing.void. Wajib `Idempotency-Key` |

Body `POST /api/v1/sales/quote`

```ts
{
  items: [{
    medicineId: uuid
    quantity: string,number
    discountAmount?: integer
  }]
  discountAmount?: integer
}
```

Body `POST /api/v1/sales`

```ts
{
  patientId?: uuid | null
  items: [{
    medicineId: uuid
    quantity: string,number
    discountAmount?: integer
  }]
  discountAmount?: integer
  payments: [{
    method: "CASH" | "QRIS" | "TRANSFER" | "DEBIT" | "OTHER"
    amount: integer
    referenceNo?: string | null
  }]
  expectedTotal?: integer
  notes?: string | null
}
```

Query `GET /api/v1/sales`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
  dateFrom?: string
  dateTo?: string
  search?: string
  receiptNo?: string
  saleType?: "RETAIL" | "PRESCRIPTION"
  patientId?: uuid
  prescriptionId?: uuid
  doctorId?: uuid
  cashierId?: uuid
  medicineId?: uuid
  paymentMethod?: "CASH" | "QRIS" | "TRANSFER" | "DEBIT" | "OTHER"
  status?: "PAID" | "VOIDED"
}
```

Body `POST /api/v1/sales/:id/void`

```ts
{
  reason: string
}
```

## Penyerahan obat

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `POST /api/v1/prescriptions/:id/dispense-quote` | `dispensing.create` | Usulan jumlah dan pratinjau tagihan penyerahan; tidak mengikat |
| `POST /api/v1/prescriptions/:id/dispense` | `dispensing.create` | Menyerahkan obat resep sekaligus mencatat pembayarannya. Wajib `Idempotency-Key` |
| `GET /api/v1/dispensing-events` | `dispensing.read` | Riwayat penyerahan obat |
| `GET /api/v1/dispensing-events/:id/apograph-data` | `dispensing.read` | Data salinan resep (apograph) |

Body `POST /api/v1/prescriptions/:id/dispense-quote`

```ts
{
  items?: [{
    prescriptionItemId: uuid
    quantity: string,number
    discountAmount?: integer
  }]
  discountAmount?: integer
}
```

Body `POST /api/v1/prescriptions/:id/dispense`

```ts
{
  expectedVersion: integer
  items: [{
    prescriptionItemId: uuid
    quantity: string,number
    discountAmount?: integer
  }]
  discountAmount?: integer
  payments: [{
    method: "CASH" | "QRIS" | "TRANSFER" | "DEBIT" | "OTHER"
    amount: integer
    referenceNo?: string | null
  }]
  expectedTotal?: integer
  notes?: string | null
}
```

Query `GET /api/v1/dispensing-events`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
  dateFrom?: string
  dateTo?: string
  search?: string
  prescriptionId?: uuid
  patientId?: uuid
  status?: "COMPLETED" | "VOIDED"
}
```

## Dokumen cetak

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `GET /api/v1/sales/:id/receipt-pdf` | `sales.read` | Struk sebagai PDF kertas gulung |
| `GET /api/v1/dispensing-events/:id/apograph-pdf` | `dispensing.read` | Salinan resep sebagai PDF A4 |
| `GET /api/v1/prescriptions/:id/print-pdf` | `prescriptions.read.all` atau `prescriptions.read.own` | Surat resep sebagai PDF A4 |
| `POST /api/v1/document-prints` | `sales.read` atau `dispensing.read` atau `prescriptions.read.all` atau `prescriptions.read.own` | Mencatat pencetakan dokumen, sebagai penanda cetak ulang |

Body `POST /api/v1/document-prints`

```ts
{
  documentType: "PRESCRIPTION" | "APOGRAPH" | "RECEIPT"
  referenceId: uuid
}
```

## Ringkasan

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `GET /api/v1/dashboard/summary` | `dashboard.read` | Ringkasan; isi mengikuti izin pengguna |
| `GET /api/v1/dashboard/medicine-trend` | `reports.operational.read` atau `sales.read` | Unit terjual per obat per hari |

Query `GET /api/v1/dashboard/summary`

```ts
{
  range?: "7d" | "30d"  // bawaan "7d"
}
```

Query `GET /api/v1/dashboard/medicine-trend`

```ts
{
  range?: "7d" | "30d"  // bawaan "7d"
  medicineId?: uuid
}
```

## Laporan

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `GET /api/v1/reports/sales` | `reports.operational.read` atau `sales.read` | Penjualan per hari, obat, atau kasir; tanpa izin laporan operasional hanya transaksi sendiri |
| `GET /api/v1/reports/profit` | `reports.finance.read` | Laba kotor obat per hari dan per obat; biaya konsultasi dipisah |
| `GET /api/v1/reports/inventory` | `reports.operational.read` | Saldo awal, mutasi, dan saldo akhir per obat |
| `GET /api/v1/reports/prescriptions` | `prescriptions.read.all` atau `prescriptions.read.own` | Jumlah resep per dokter dan status; dokter hanya melihat miliknya |

Query `GET /api/v1/reports/sales`

```ts
{
  dateFrom?: string
  dateTo?: string
  groupBy?: "day" | "medicine" | "cashier"  // bawaan "day"
  cashierId?: uuid
  medicineId?: uuid
}
```

Query `GET /api/v1/reports/profit`

```ts
{
  dateFrom?: string
  dateTo?: string
  medicineId?: uuid
}
```

Query `GET /api/v1/reports/inventory`

```ts
{
  dateFrom?: string
  dateTo?: string
  medicineId?: uuid
}
```

Query `GET /api/v1/reports/prescriptions`

```ts
{
  dateFrom?: string
  dateTo?: string
  doctorId?: uuid
}
```

## Ekspor

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `POST /api/v1/exports` | `reports.export` | Meminta berkas PDF, XLSX, atau CSV; juga butuh izin membaca datanya |
| `GET /api/v1/exports` | `reports.export` | Ekspor milik sendiri |
| `GET /api/v1/exports/:id` | `reports.export` | Status ekspor |
| `GET /api/v1/exports/:id/download` | `reports.export` | Mengunduh berkas; hanya untuk pembuatnya selama masa simpan |

Body `POST /api/v1/exports`

```ts
{
  type: "SALES"
  format: "PDF" | "XLSX" | "CSV"
  filters?: {
    dateFrom?: string
    dateTo?: string
    search?: string
    receiptNo?: string
    saleType?: "RETAIL" | "PRESCRIPTION"
    patientId?: uuid
    prescriptionId?: uuid
    doctorId?: uuid
    cashierId?: uuid
    medicineId?: uuid
    paymentMethod?: "CASH" | "QRIS" | "TRANSFER" | "DEBIT" | "OTHER"
    status?: "PAID" | "VOIDED"
  }
} | {
  type: "SALE_ITEMS"
  format: "PDF" | "XLSX" | "CSV"
  filters?: {
    dateFrom?: string
    dateTo?: string
    search?: string
    receiptNo?: string
    saleType?: "RETAIL" | "PRESCRIPTION"
    patientId?: uuid
    prescriptionId?: uuid
    doctorId?: uuid
    cashierId?: uuid
    medicineId?: uuid
    paymentMethod?: "CASH" | "QRIS" | "TRANSFER" | "DEBIT" | "OTHER"
    status?: "PAID" | "VOIDED"
  }
} | {
  type: "PROFIT"
  format: "PDF" | "XLSX" | "CSV"
  filters?: {
    dateFrom?: string
    dateTo?: string
    medicineId?: uuid
  }
} | {
  type: "STOCK"
  format: "PDF" | "XLSX" | "CSV"
  filters?: {
    search?: string
    availability?: "ALL" | "AVAILABLE" | "OUT_OF_STOCK" | "LOW_STOCK" | "EXPIRED"  // bawaan "ALL"
    expiry?: "ALL" | "SOON" | "EXPIRED"  // bawaan "ALL"
    withinDays?: integer  // bawaan 90
    categoryId?: uuid
    orderType?: "REGULAR" | "PSYCHOTROPIC" | "OOT" | "PRECURSOR" | "NONE"
  }
} | {
  type: "STOCK_MOVEMENTS"
  format: "PDF" | "XLSX" | "CSV"
  filters?: {
    dateFrom?: string
    dateTo?: string
    medicineId?: uuid
    batchId?: uuid
    movementType?: "PURCHASE_IN" | "SALE_OUT" | "DISPENSE_OUT" | "RETURN_IN" | "ADJUSTMENT_IN" | "ADJUSTMENT_OUT" | "VOID_REVERSAL" | "OPENING_BALANCE"
  }
} | {
  type: "PURCHASES"
  format: "PDF" | "XLSX" | "CSV"
  filters?: {
    dateFrom?: string
    dateTo?: string
    search?: string
    status?: "DRAFT" | "POSTED" | "VOIDED"
    supplierId?: uuid
    medicineId?: uuid
  }
} | {
  type: "PRESCRIPTIONS"
  format: "PDF" | "XLSX" | "CSV"
  filters?: {
    dateFrom?: string
    dateTo?: string
    search?: string
    status?: "OPEN" | "DRAFT" | "ACTIVE" | "PARTIALLY_DISPENSED" | "COMPLETED" | "EXPIRED" | "ARCHIVED" | "CANCELLED"
    patientId?: uuid
    doctorId?: uuid
    repeatSchedule?: "ONCE" | "MONTHLY"
    periodEndFrom?: string
    periodEndTo?: string
    needsContinuation?: "true" | "false"
  }
}
```

Query `GET /api/v1/exports`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
}
```

## Pengaturan apotek

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `GET /api/v1/settings/pharmacy-profile` | cukup login | Profil apotek untuk kop dokumen |
| `PATCH /api/v1/settings/pharmacy-profile` | `settings.pharmacy.manage` | Mengubah profil apotek dan format struk |
| `POST /api/v1/settings/pharmacy-profile/verify-order-letters` | `purchase_orders.approve` | Menyatakan identitas apotek dan format surat pesanan sudah diperiksa apoteker |
| `GET /api/v1/settings/consultation-fee` | cukup login | Tarif konsultasi yang berlaku |
| `PATCH /api/v1/settings/consultation-fee` | `settings.consultation_fee.manage` | Mengubah tarif konsultasi untuk resep berikutnya |

Body `PATCH /api/v1/settings/pharmacy-profile`

```ts
{
  pharmacyName?: string
  address?: string | null
  city?: string | null
  phone?: string | null
  siaNo?: string | null
  pharmacistName?: string | null
  sipaNo?: string | null
  receiptFooter?: string | null
  receiptPaperWidth?: 58 | 80
}
```

Body `POST /api/v1/settings/pharmacy-profile/verify-order-letters`

```ts
{
  expectedUpdatedAt: string
}
```

Body `PATCH /api/v1/settings/consultation-fee`

```ts
{
  amount: integer
}
```

## Backup dan server

| Endpoint | Izin | Keterangan |
| --- | --- | --- |
| `GET /api/v1/admin/backups` | `backup.read` | Riwayat backup |
| `POST /api/v1/admin/backups` | `backup.create` | Membuat backup sekarang |
| `GET /api/v1/admin/backups/:id` | `backup.read` | Status dan manifest backup |
| `GET /api/v1/admin/backups/:id/download` | `backup.read` | Mengunduh arsip backup yang terenkripsi |
| `GET /api/v1/admin/restore-drills` | `backup.read` | Riwayat uji restore |
| `POST /api/v1/admin/restore-drills` | `backup.restore` | Mencatat hasil uji restore yang dijalankan lewat CLI |
| `GET /api/v1/admin/system-status` | `backup.read` | Kesehatan server, database, dan backup beserta peringatannya |

Query `GET /api/v1/admin/backups`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
  type?: "DAILY" | "WEEKLY" | "QUARTERLY" | "MANUAL"
  status?: "PENDING" | "RUNNING" | "SUCCESS" | "FAILED" | "EXPIRED"
}
```

Query `GET /api/v1/admin/restore-drills`

```ts
{
  page?: integer  // bawaan 1
  pageSize?: integer  // bawaan 25
}
```

Body `POST /api/v1/admin/restore-drills`

```ts
{
  backupId: uuid
  fileName: string
  startedAt: string
  durationMs: integer
  ok: boolean
  steps: [{
    name: string
    ok: boolean
    detail: string
    ms: integer
  }]
}
```
