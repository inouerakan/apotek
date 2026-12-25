# Panduan Refactor v1 → v2 (Lanjutan Codebase Eksisting)

> **INSTRUKSI WAJIB UNTUK AI CODING AGENT (ANTIGRAVITY):**
> Ini adalah **REFACTOR TERARAH** dari codebase React + Tauri v2 yang sudah ada di proyek ini — **BUKAN** membangun proyek dari nol.
> Sebelum menulis atau menghapus file apa pun, **audit terlebih dahulu struktur folder `src/` saat ini** untuk memetakan file mana yang dipertahankan, diperbarui, atau dibersihkan.

---

## 1. Apa yang WAJIB Dipertahankan (JANGAN Dibuat Ulang / Dihapus)

1. **Setup & Tooling Proyek:**
   - Struktur Tauri v2 (`src-tauri/`), `package.json`, Tailwind CSS, `lucide-react`, dan font `Plus Jakarta Sans` + `JetBrains Mono`.
2. **Design System & Visual Feel (`DESIGN.md`):**
   - Seluruh palet warna (`#F0F0F0` canvas hangat, `#FFFFFF` kartu, `#F1F1F1` kontrol soft-filled, `#18181A` tombol/pill hitam, skala aksen Terracotta `#A85010` / `#E07028` / `#F8A870`).
   - Utility CSS `.bg-hatch-muted` dan `.bg-hatch-accent`.
   - Tipografi monospace (`tabular-nums`) untuk angka kuota, tanggal, dan jam.
3. **Reusable UI Kit (`src/components/ui/`):**
   - Pertahankan komponen dasar yang sudah ada (`Button`, `Input`, `Select`, `Textarea`, `Stepper`, `SegmentedControl`, `Badge`, `Card`, `Modal/Drawer`, `DatePicker/MinimalCalendar`, `Toast`).
   - Hanya lakukan **penyempurnaan responsif & touch target mobile** (`min-h-[44px]` pada mobile, modal menjadi Bottom Sheet pada layar `< 768px`), bukan menulis ulang desainnya dari nol.

---

## 2. Peta Perubahan Domain (v1 → v2)

| Aspek | Codebase v1 (Lama) | Target Refactor v2 (Baru — Sesuai PRD) | Tindakan Refactor |
| :--- | :--- | :--- | :--- |
| **Fokus Utama** | 5 modul terpisah (Dashboard, Obat & Stok Fisik, Pasien, Resep/Copy `C1`, Histori Keuangan + Split Payment). | Fokus tajam pada **Indeks Resep Pasien, Sisa Limit Obat, Proses Dispensing + Validasi Ketat, dan Histori Pengambilan + Timestamp (WIB) + Void/Koreksi**. | Sederhanakan menu menjadi **3 area utama**: `Resep` (Workspace 2 Kolom utama), `Histori` (Audit Log & Void), dan `Overview` (Ringkasan ringkas). |
| **Model Data** | `medicines` (stok gudang), `patients`, `prescriptions` (biaya konsul), `redemptions` (`payments[]`, `C1-L001`, substitusi merek). | 4 entitas ringkas & presisi: `prescriptions`, `prescription_items` (`initial_limit`, `remaining_limit`), `dispensing_logs` (`dispensed_at`, `status`, `void_reason`), `dispensing_log_items` (`qty_taken`, `remaining_after`). | Refactor `src/mocks/seedData.js` dan `src/services/` agar mengikuti skema baru di `DATA_CONTRACT.md`. Hapus/arsipkan kode yang khusus menangani kasir split payment & master stok gudang. |
| **Validasi & Edge Cases** | Fokus potongan stok gudang + konversi dosis + validasi total bayar. | Validasi ketat `qty_taken > 0 && qty_taken <= remaining_limit`, kunci item jika `remaining_limit === 0`, otomatis ubah status resep ke `Habis` jika semua item `0`, status `Kedaluwarsa`, **Soft Delete/Arsip**, dan **Void / Koreksi** (mengembalikan limit + mencatat alasan). | Implementasikan seluruh aturan validasi di layer `src/services/` agar konsisten di mock maupun saat tersambung ke backend. |
| **Nama Pasien Ganda** | Kode pasien manual `L001`. | Nama pasien + **Identitas Pembeda Opsional** (mis. tanggal lahir atau 4 digit terakhir no. HP) yang selalu tampil di indeks pencarian & detail resep. | Tambahkan field `patient_identifier` dan tampilkan rapi dengan font monospace di daftar pencarian. |
| **Tata Letak Utama** | Halaman terpisah dengan tabel penuh. | **Desktop (`>= 1024px`):** Layout **2 kolom** — Kiri Indeks Resep (cari `< 3 detik` + daftar), Kanan Detail Sisa Limit + Form Dispensing + Panel/Tab Bawah Histori Pengambilan. **Mobile (`< 768px`):** Master-Detail 1 kolom + Bottom Navigation. | Refactor layout halaman `Resep` menjadi Master-Detail adaptif. |
| **Arsitektur Sync & Platform** | Mock + rencana Tauri `invoke()` lokal. | **Desktop (Windows/Linux) & Mobile (Android/iOS) terhubung ke Backend bersama.** | Buat `src/services/apiClient.js` yang **transport-agnostic** (`MOCK` / `HTTP` / `TAURI`), dukung `version` / concurrency error (`409 Conflict`), dan siapkan UI responsif + Safe Area. |

---

## 3. Checklist Kesiapan Export Desktop (Windows/Linux) & Mobile (Android/iOS)

Agar nanti saat export ke `.exe`/`.msi`, Linux, maupun `.apk`/iOS tidak perlu merombak frontend lagi, pastikan seluruh poin ini diterapkan selama refactor:

1. **Viewport & Safe Area (`index.html` & `src/index.css`):**
   - Pastikan `<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />` ada di `index.html`.
   - Tambahkan utility padding safe-area (`env(safe-area-inset-top)` dan `env(safe-area-inset-bottom)`) pada Header Mobile dan Bottom Navigation Bar.
2. **Tanpa Fitur "Hover-Only":**
   - Jangan menyembunyikan tombol Edit, Ambil Obat, atau Void di balik `opacity-0 group-hover:opacity-100` pada layar sentuh/mobile. Gunakan tombol yang selalu mudah dijangkau atau menu aksi (`...`).
3. **Touch Target & Scroll Hygiene:**
   - Pada mobile (`< 768px`), seluruh tombol aksi, item daftar, input, dan stepper `-`/`+` wajib memiliki tinggi/area klik minimal `44px`.
   - Tidak boleh ada `overflow-x` (scroll horizontal tak sengaja) pada lebar layar `360px`–`430px`.
4. **Transport-Agnostic Services (`src/services/`):**
   - Komponen React **dilarang** memanggil `fetch()` atau `invoke()` langsung.
   - Seluruh operasi data wajib melalui `src/services/` yang dikontrol satu switch `DATA_DRIVER` di `src/services/config.js` (`MOCK` untuk development sekarang, `HTTP` saat backend terpusat Desktop+Mobile sudah jalan).
5. **Abstraksi Platform (`src/utils/platform.js`):**
   - Jangan hardcode path OS (`/home/...` atau `C:\...`) dan jangan mengandalkan `window.print()` tanpa fallback rapi. Bungkus fitur Export CSV dan Cetak Bukti Ringkas di `src/utils/platform.js`.
6. **Konfigurasi Dev Host (`vite.config.js`):**
   - Pastikan konfigurasi Vite mendukung `TAURI_DEV_HOST` (standar Tauri v2 mobile dev) tanpa merusak `npm run dev` maupun `npm run tauri dev`.
