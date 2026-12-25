# Panduan Prompt Refactor v2 untuk Antigravity (Bertahap)

> **ATURAN EMAS:** Mulai **chat baru** di Antigravity agar konteks v1 tidak mengganggu, lalu kirim prompt di bawah **satu per satu secara berurutan**. Setiap prompt sudah didesain agar AI **melanjutkan & me-refactor** proyek yang ada (bukan menghapus desain atau membuat ulang dari nol).

---

## Tahap 1 — Audit Codebase Eksisting + Refactor Data Layer & Arsitektur Cross-Platform
**Lampirkan gambar (opsional di tahap ini, wajib di Tahap 2):** *(tidak wajib di Tahap 1 karena fokus ke data & arsitektur)*

```text
PENTING: Ini adalah proyek REFACTOR LANJUTAN (v1 -> v2), BUKAN proyek baru dari nol.

Baca seluruh dokumen berikut secara teliti:
- docs/REFACTOR_GUIDE.md
- docs/PRD.md
- docs/DATA_CONTRACT.md

Langkah kerja TAHAP 1 ini:
1. AUDIT dulu seluruh file yang saat ini ada di folder `src/` dan catat apa saja yang sudah dibangun di v1 (terutama `src/components/ui/`, CSS tokens di `src/index.css`, `src/services/`, `src/mocks/`, dan halaman yang sudah ada).
2. JANGAN hapus atau ubah design tokens di `src/index.css` maupun komponen dasar di `src/components/ui/`.
3. Refactor layer data sesuai `docs/DATA_CONTRACT.md`:
   - Buat `src/services/config.js` (dengan switch `DATA_DRIVER`: `MOCK` | `HTTP` | `TAURI`, default `MOCK`) dan `src/services/apiClient.js` (siap untuk HTTP REST terpusat Desktop + Mobile termasuk penanganan error `VERSION_CONFLICT` / `NETWORK_ERROR`).
   - Refactor `src/mocks/seedData.js` ke model data v2 (`prescriptions`, `prescription_items`, `dispensing_logs`, `dispensing_log_items`) dengan seluruh skenario uji (termasuk 2 pasien bernama sama dengan `patient_identifier` berbeda, item sisa 0, resep `EXHAUSTED`, resep `EXPIRED`, resep `ARCHIVED`, dan 1 log `VOIDED`).
   - Refactor `src/services/prescriptionService.js`, `src/services/dispensingService.js`, dan `src/services/dashboardService.js` (semua async, persist ke `localStorage` dengan key versi baru mis. `apotek_v2_store`, validasi atomik ketat `qty_taken > 0 && qty_taken <= remaining_limit`, soft delete/archive, dan fitur `voidDispensingLog` yang mengembalikan limit).
   - Buat `src/utils/platform.js` (helper format timestamp WIB, deteksi viewport/platform, dan fungsi export CSV yang aman lintas Desktop/Mobile) serta pastikan `index.html` sudah memakai `viewport-fit=cover` dan `vite.config.js` siap untuk `TAURI_DEV_HOST`.
4. Bersihkan service/mock lama v1 yang tidak dipakai lagi (mis. master stok gudang / split payment) agar codebase bersih.
5. Jangan ubah halaman UI besar dulu selain memastikan aplikasi tetap bisa compile tanpa error (buat placeholder sementara jika perlu). Laporkan ringkasan file yang dipertahankan, diubah, dan dihapus.
```

---

## Tahap 2 — Upgrade App Shell & UI Kit agar Adaptif Desktop + Mobile
**Lampirkan gambar:** `docs/references/01-layout-fullpage.png`, `docs/references/02-components-forms.png`, `docs/references/03-components-tactile.png`

```text
Lanjutkan refactor v2 ini mengacu pada:
- docs/REFACTOR_GUIDE.md
- docs/DESIGN.md
- docs/COMPONENT_SPECS.md

Perhatikan ketiga gambar referensi yang saya lampirkan agar gaya visual v1 (Warm Gray #F0F0F0, kartu putih #FFFFFF, soft-filled input #F1F1F1, tombol hitam #18181A, aksen terracotta berarsir, angka monospace) tetap terjaga 100%.

Untuk TAHAP 2 ini, kerjakan:
1. Upgrade komponen eksisting di `src/components/ui/` agar ramah sentuhan Mobile & Desktop sesuai `COMPONENT_SPECS.md`:
   - `Button` (touch target min 44px di mobile, state loading/disabled)
   - `Input` / `SearchInput` (font 16px di mobile agar tidak auto-zoom, tombol clear)
   - `Stepper` (dukung validasi batas `max={remainingLimit}`, pesan error bila melebihi limit, state terkunci saat sisa 0)
   - `Modal` (otomatis jadi Dialog terpusat di Desktop `md:` dan **Bottom Sheet** dengan safe-area di Mobile `< 768px`)
   - `Badge` (status v2: `Aktif`, `Habis`, `Kedaluwarsa`, `Arsip`, `Void`, dan Quota Ratio Pill monospace)
2. Refactor **App Shell** menjadi navigasi 3 menu utama (`Resep` sebagai halaman default, `Histori`, `Overview`):
   - **Desktop (`lg:`):** Top Pill Navigation + Slim Left Floating Quick Rail (gaya `01-layout-fullpage.png`).
   - **Tablet (`md:`):** Top Pill Navigation kompak.
   - **Mobile (`< 768px`):** Compact Top Header (dengan safe-area top) + **Floating Bottom Pill Navigation Bar** (dengan safe-area bottom) dan tanpa scroll horizontal.
3. Tambahkan Modal/Drawer **Pengaturan Petugas & Koneksi** (dibuka dari avatar kanan atas) untuk mengganti Nama Petugas aktif, melihat mode koneksi (`MOCK` / `HTTP`), dan tombol Reset Data Simulasi.
```

---

## Tahap 3 — Workspace Utama `Resep`: Layout 2 Kolom (Desktop) & Master-Detail (Mobile) + Dispensing
**Lampirkan gambar:** `docs/references/02-components-forms.png`, `docs/references/03-components-tactile.png`

```text
Lanjutkan refactor v2 ini mengacu pada `docs/PRD.md`, `docs/DESIGN.md`, `docs/COMPONENT_SPECS.md`, dan `docs/DATA_CONTRACT.md`.

Bangun halaman utama **Resep (Indeks Pasien & Pengambilan Obat)** dengan pola adaptif:
- **Desktop (`>= 1024px`) & Tablet (`md:`):** Layout **2 Kolom** — Kiri: Indeks Resep Pasien (pencarian instan < 3 detik + filter status + tombol `+ Resep Baru` + daftar kartu pasien), Kanan: Detail Resep & Sisa Limit + Form Dispensing + Tab/Panel Bawah Histori Resep tersebut.
- **Mobile (`< 768px`):** Pola **Master-Detail 1 Kolom** — tampilkan Indeks Resep dulu; saat pasien diketuk, masuk ke layar Detail dengan tombol `← Kembali` dan Segmented Control (`Sisa Limit & Ambil` | `Histori Resep`).

Fitur yang wajib berfungsi penuh terhadap `prescriptionService.js` & `dispensingService.js`:
1. **CRUD Resep (Modal / Bottom Sheet):**
   - Buat Resep Baru & Edit Resep (Nama Pasien, Identitas Pembeda opsional, No. Resep opsional, Tanggal Kedaluwarsa opsional dengan MinimalCalendar, Catatan, serta tambah/edit/hapus multi-item obat & limit awal).
   - Aksi **Arsipkan / Nonaktifkan Resep** (soft delete dengan konfirmasi, tidak menghapus histori).
2. **Detail Sisa Limit & Proses Dispensing (`QuotaItemCard`):**
   - Menampilkan tiap item obat: Limit Awal, Sisa Limit Saat Ini (`remaining / initial` monospace), progress bar berarsir terracotta, dan Stepper jumlah diambil.
   - Validasi ketat real-time & saat submit: tolak `qty <= 0` atau `qty > remaining_limit` dengan pesan error jelas; kunci item bila sisa 0; kunci seluruh form bila resep `Habis`, `Kedaluwarsa`, atau `Arsip`.
   - Setelah klik **Proses Pengambilan**, sisa limit langsung berkurang atomik, status resep otomatis berubah ke `Habis` jika semua item 0, histori baru tercatat dengan timestamp WIB, dan munculkan `DispensingReceiptModal` (bukti ringkas + tombol salin ringkasan).
3. **Panel Bawah Histori Resep Ini + Void/Koreksi:**
   - Menampilkan riwayat pengambilan khusus resep terpilih lengkap dengan tanggal & jam WIB, obat diambil, `remaining_after`, nama petugas, dan tombol **Void / Koreksi** (`VoidTransactionModal`) yang wajib mengisi alasan koreksi dan langsung mengembalikan sisa limit.
```

---

## Tahap 4 — Halaman `Histori` (Audit Global + Void + Export) & Refactor `Overview`
**Lampirkan gambar:** `docs/references/01-layout-fullpage.png`

```text
Lanjutkan refactor v2 ini mengacu pada `docs/PRD.md`, `docs/DESIGN.md`, `docs/COMPONENT_SPECS.md`, dan `docs/DATA_CONTRACT.md`.

Kerjakan 2 halaman tersisa agar konsisten dengan workspace Resep:
1. **Halaman `Histori` (Histori Pengambilan Global):**
   - Filter pencarian (nama pasien / identitas pembeda / nama obat), filter rentang tanggal (MinimalCalendar), dan filter status (`Semua`, `Valid`, `Void`).
   - Tampilan responsif (`HistoryResponsiveList`): Tabel rapi di Desktop (`md:`), berubah menjadi **Tactile Stacked Cards** di Mobile (`< 768px`) tanpa overflow horizontal.
   - Menampilkan timestamp WIB lengkap, rincian obat & qty diambil, `remaining_after`, nama petugas, status (`Valid` / `Void` beserta alasan void jika dibatalkan).
   - Tombol **Void / Koreksi** langsung dari baris/kartu histori yang terhubung ke `VoidTransactionModal` + tombol **Export CSV** menggunakan `src/utils/platform.js`.
2. **Refactor Halaman `Overview` (Ringkasan Ringkas):**
   - Pertahankan proporsi & feel `01-layout-fullpage.png` (KPI strip di atas canvas hangat, grafik batang tren pengambilan harian berarsir terracotta, segmented bar status resep `Aktif / Habis / Kedaluwarsa`, dan kartu aktivitas pengambilan terbaru).
   - Hapus metrik keuangan/stok gudang lama v1; klik pada aktivitas terbaru langsung membuka resep pasien tersebut di halaman `Resep`.
```

---

## Tahap 5 — Audit Responsif Mobile/Desktop, Edge Cases, & Kesiapan Export Tauri v2

```text
Lakukan audit menyeluruh untuk memastikan hasil refactor v2 benar-benar siap pakai di Desktop (Windows/Linux) dan Mobile (Android/iOS):
1. Uji & perbaiki seluruh layout pada viewport **Mobile (`375×812`)**, **Tablet (`768×1024`)**, dan **Desktop (`1440×900`)**: pastikan nol horizontal overflow, semua touch target mobile >= 44px, tidak ada tombol penting yang hanya muncul saat hover, dan Bottom Navigation Bar tidak menutupi konten/tombol simpan.
2. Verifikasi seluruh Acceptance Criteria dari `docs/PRD.md`:
   - Pencarian indeks resep instan (< 3 detik) termasuk membedakan 2 pasien bernama sama.
   - Ambil 3 dari limit 10 -> sisa jadi 7 + tercatat 1 baris histori dengan tanggal & jam WIB valid.
   - Coba ambil 8 saat sisa 7 -> ditolak dengan pesan error jelas tanpa mengubah data.
   - Ambil sisa terakhir hingga semua item 0 -> status resep otomatis jadi `Habis`.
   - Void transaksi -> status jadi `VOIDED` dengan alasan tercatat, limit kembali, status resep `Habis` kembali jadi `Aktif`.
3. Pastikan simulasi konflik sync (`VERSION_CONFLICT`) menampilkan toast/alert yang rapi dan memicu refresh data otomatis.
4. Bersihkan semua import, komponen, atau file v1 yang sudah tidak terpakai (*dead code*) dan pastikan `npm run build` berjalan bersih tanpa error maupun warning penting.
```
