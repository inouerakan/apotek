# Dokumentasi Frontend v2 (REFACTOR) — Aplikasi Apotek Desktop & Mobile (`com.rakkun.apotek`)

> **STATUS PROYEK: REFACTOR LANJUTAN (BUKAN PENGEMBANGAN DARI NOL)**
> Proyek `~/Code/apotek` **sudah memiliki** fondasi React, Tailwind CSS, design tokens, komponen UI di `src/components/ui/`, serta kode v1 sebelumnya. Seluruh dokumen di folder `docs/` ini adalah **spesifikasi v2 untuk me-refactor codebase eksisting** agar sesuai dengan PRD terbaru (Indeks Resep, Limit Pengambilan, Histori + Timestamp, Void/Koreksi) sekaligus siap diekspor ke **Desktop (Windows/Linux)** dan **Mobile (Android/iOS)** dengan backend terpusat yang saling terhubung.

---

## Peta File Dokumentasi

| File | Fungsi Utama |
| :--- | :--- |
| `REFACTOR_GUIDE.md` | **BACA PERTAMA!** Peta perubahan dari codebase v1 -> v2: apa yang wajib dipertahankan, apa yang dihapus/disederhanakan, dan checklist kesiapan export Desktop + Mobile. |
| `PRD.md` | Spesifikasi produk v2 terbaru: Indeks Resep per Pasien, Sisa Limit Obat, Validasi Dispensing Atomik, Histori + Timestamp (WIB), Void/Koreksi, dan alur kerja 2 kolom (Desktop) / Master-Detail (Mobile). |
| `DESIGN.md` | Sistem desain (tetap mempertahankan palet Warm Gray + White + Charcoal + Terracotta dari v1) + aturan baru **Responsive Desktop/Tablet/Mobile**, Safe Area Insets, Bottom Navigation, dan Touch Targets. |
| `COMPONENT_SPECS.md` | Spesifikasi komponen UI Kit (mempertahankan & menyempurnakan komponen di `src/components/ui/` agar ramah sentuhan mobile dan mendukung Bottom Sheet, Void modal, & Quota Progress). |
| `DATA_CONTRACT.md` | Kontrak data v3 antara frontend dan REST API: format respons, kode error, idempotency, dan field menurut izin. |
| `SDD-BACKEND.md` | Kontrak implementasi backend, integrasi, keamanan, dan deployment. |
| `IMPLEMENTATION-PLAN.md` | Hasil audit, peta perubahan per file, dan catatan hasil tes tiap fase. |
| `DECISIONS.md` | Asumsi yang perlu dikonfirmasi owner dan keputusan teknis. |
| `API.md` | Daftar endpoint, dibuat otomatis dari kode (`npm run docs:api`). |
| `BACKUP-RESTORE.md` | Panduan kunci, jadwal, Google Drive, uji restore, dan pemulihan setelah bencana. |
| `RILIS-1.0.0.md` | Manifest rilis 1.0.0: isi, berkas, pemisahan lingkungan, status gerbang rilis, dan hal yang ditunggu. |
| `DEPLOYMENT.md` | Pemasangan server, HTTPS, web, staging, rilis, rollback, installer Windows, dan APK Android. |
| `OPERATIONS.md` | Pemeriksaan rutin, ambang peringatan, log, penanganan gangguan, dan penggantian rahasia. |
| `PANDUAN-PENGGUNA.md` | Cara memakai aplikasi untuk kasir, dokter, apoteker, dan admin, dengan gambar. |
| `UAT-CHECKLIST.md` | Daftar uji online terakhir untuk rilis 1.0.0, ditandatangani pemilik dan APJ sebelum production. |
| `PROCUREMENT-01.md` | Surat pesanan obat: panduan digital dan manual, aturan, format surat, keputusan yang ditunggu APJ, rancangan, dan bukti uji. |
| `ACCEPTANCE.md` | Bukti tiap kriteria penerimaan, yang belum diuji, dan risiko yang tersisa. |
| `UI-QUALITY-GATE.md` | Hasil pemeriksaan akhir antarmuka: aksesibilitas, ponsel, dan pengujian klik setiap kontrol. |
| `PROMPTS.md` | Kumpulan prompt **Refactor Bertahap (Tahap 1 s/d 5)** siap salin ke Antigravity agar AI melanjutkan codebase eksisting tanpa merusak desain yang sudah rapi. |
| `references/01-layout-fullpage.png` | Referensi gaya layout & warna utama (Warm Gray canvas, pill nav, kartu rounded besar, aksen terracotta berarsir). |
| `references/02-components-forms.png` | Referensi gaya komponen form (soft-filled pill input, chip, stepper, segmented control, tombol hitam/putih). |
| `references/03-components-tactile.png` | Referensi gaya komponen taktil & tipografi angka monospace (`12/34`, stepper bulat, kalender dot hitam). |

---

## Cara Menggunakan di Antigravity (Lanjutan / Refactor)

1. **Timpa folder `docs/` lama** di root proyek `~/Code/apotek/` dengan isi ZIP ini:
   ```bash
   rm -rf ~/Code/apotek/docs
   unzip apotek-docs-v2.zip -d ~/Code/apotek/
   ```
   *(Menghapus folder `docs/` lama sebelum ekstrak memastikan tidak ada file lama yang tersisa dan membingungkan AI.)*
2. **Buka `~/Code/apotek` di Antigravity** (atau jalankan `Developer: Reload Window` jika editor sudah terbuka agar indeks file `docs/` terbaru terbaca).
3. **Mulai sesi chat baru di Antigravity** agar konteks v1 yang lama tidak bercampur dengan spesifikasi v2, lalu salin **Tahap 1** dari `docs/PROMPTS.md`.
4. **Lampirkan juga gambar referensi** (`docs/references/01-layout-fullpage.png`, `02-components-forms.png`, `03-components-tactile.png`) saat mengirim Tahap 1 dan Tahap 2 agar gaya visual tetap terjaga selama refactor.
5. **Verifikasi di dua ukuran layar** setiap selesai 1 tahap:
   - **Mode Desktop** (`1280px+`): pastikan layout 2 kolom (Indeks Resep kiri + Detail & Dispensing kanan) dan Top Pill Nav tampil lega.
   - **Mode Mobile** (buka DevTools browser -> Toggle Device Toolbar `390×844` iPhone / Android): pastikan tidak ada scroll horizontal, navigasi pindah ke Bottom Bar, dan alur klik pasien masuk ke layar Detail dengan tombol Kembali.
