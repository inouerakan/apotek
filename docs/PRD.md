# PRD v2 (REFACTOR) — Aplikasi Indeks Resep & Limit Pengambilan Obat Apotek

> **Status:** Spesifikasi v2 (menggantikan cakupan v1). Proyek ini adalah **refactor lanjutan** di atas codebase frontend React + Tauri v2 yang sudah ada.

---

## 1. Ringkasan Produk
Aplikasi internal apotek lintas platform (**Desktop Windows/Linux & Mobile Android/iOS**) yang terhubung ke satu backend bersama untuk:
1. Mengelola **indeks resep per pasien** (pencarian instan `< 3 detik`),
2. Membatasi **kuota/limit pengambilan obat** secara presisi agar tidak terjadi *over-dispensing* atau salah hitung sisa obat, dan
3. Mencatat **riwayat (histori) setiap transaksi pengambilan obat** lengkap dengan **timestamp (tanggal & jam WIB/zona lokal)** serta jejak audit **Void / Koreksi**.

---

## 2. Pengguna (Persona)
- **Penjaga Apotek / Apoteker (Operator):** Mencari indeks pasien, membuat/mengedit resep, memproses pengambilan obat (*dispensing*), melihat sisa limit, dan mengecek histori pengambilan.
- **Admin / Supervisor (Opsional / Fase Lanjut):** Audit histori global, melakukan pembatalan/koreksi transaksi (*Void*), ekspor laporan CSV, dan pengaturan koneksi/petugas (arsitektur siap dikembangkan ke login petugas).

---

## 3. Alur Operasional Utama (User Flow)

1. Pasien datang ke apotek.
2. Petugas membuka aplikasi dan **mencari nama pasien** di Indeks Resep (pencarian cepat `< 3 detik`; tampilkan identitas pembeda opsional seperti tgl lahir / 4 digit akhir no. HP untuk mencegah salah pilih nama ganda).
3. **Jika resep belum ada:** Petugas klik `+ Resep Baru` → isi Nama Pasien, Identitas Pembeda (opsional), No. Resep (opsional), Tanggal Kedaluwarsa (opsional), Catatan/Aturan Pakai (opsional), dan Daftar Item Obat beserta **Jumlah Limit Awal (`initial_limit`)** → Simpan.
4. **Jika resep ditemukan:** Aplikasi menampilkan **Detail Resep & Sisa Limit** tiap obat (`remaining_limit` dari `initial_limit`) beserta Status resep (`Aktif`, `Habis`, `Kedaluwarsa`, `Nonaktif`).
5. Pasien menyebutkan obat dan jumlah yang ingin diambil.
6. Petugas menginput jumlah pengambilan (`qty_taken`) pada satu atau beberapa item obat yang ingin diambil sekaligus dalam kunjungan tersebut.
7. **Validasi Otomatis:**
   - `qty_taken` wajib `> 0` dan `<= remaining_limit`.
   - Jika melampaui sisa limit (misal meminta 8 saat sisa 7) atau input tidak valid → tampilkan peringatan error yang jelas dan blokir penyimpanan.
   - Item dengan `remaining_limit === 0` tombol/input ambilnya dikunci (*disabled*).
8. **Eksekusi Atomik & Update Status:**
   - Sisa limit berkurang secara atomik (`remaining_limit = remaining_limit - qty_taken`).
   - Otomatis membuat 1 entri **Histori Pengambilan** lengkap dengan **tanggal & jam lokal (WIB)**, daftar obat & jumlah diambil, nama petugas (opsional), catatan, serta **sisa limit setelah transaksi (`remaining_after`)**.
   - Jika seluruh item obat pada resep mencapai `remaining_limit === 0` → status resep otomatis berubah menjadi **`Habis`** (`EXHAUSTED`). Jika masih ada yang `> 0` → tetap **`Aktif`** (`ACTIVE`).
9. **Selesai / Bukti Ringkas:** Tampilkan kartu ringkasan transaksi selesai (beserta tombol salin ringkasan / cetak struk ringkas bila diperlukan).

---

## 4. Ruang Lingkup Fitur (MVP v2)

### A. Modul 1 — Indeks Resep & Pengambilan Obat (`Resep` — Halaman Default Utama)
Mengikuti rekomendasi teknis PRD baru:
- **Desktop (`>= 1024px`) — Layout 2 Kolom:**
  - **Kolom Kiri (Indeks Resep Pasien, lebar `340px–380px`):**
    - Search bar pill instan (cari berdasarkan nama pasien, identitas pembeda, no. resep, atau nama obat).
    - Filter Segmented Control / pill status: `Semua`, `Aktif`, `Habis`, `Kedaluwarsa`, `Arsip`.
    - Tombol `+ Resep Baru`.
    - Daftar kartu indeks resep pasien (menampilkan nama pasien, identitas pembeda monospace, jumlah item obat + total sisa limit, dan badge status).
  - **Kolom Kanan (Detail Sisa Limit + Form Dispensing + Histori Resep):**
    - **Header Detail Resep:** Nama Pasien, Identitas Pembeda, No. Resep, Tanggal Dibuat & Kedaluwarsa, Catatan/Aturan Pakai, Badge Status, serta tombol `Edit Resep` dan `Arsipkan / Nonaktifkan` (soft delete).
    - **Kartu Item Obat & Form Pengambilan (Dispensing):**
      - Menampilkan setiap item obat: Nama Obat, aturan pakai/satuan, Limit Awal, **Sisa Limit Saat Ini** (`remaining / initial` monospace + progress bar), dan **Stepper / Input Jumlah Diambil (`qty_taken`)**.
      - Item dengan `remaining_limit === 0` tampil terkunci dengan badge `Habis`.
      - Jika resep berstatus `Kedaluwarsa` atau `Nonaktif/Arsip`, seluruh form dispensing dikunci dengan banner informasi yang jelas.
      - Input opsional: Catatan kunjungan & Nama Petugas (default terisi dari profil petugas aktif).
      - Tombol utama hitam: **`Proses Pengambilan`** → memunculkan ringkasan konfirmasi / bukti ringkas selesai.
    - **Panel / Tab Bawah (Histori Pengambilan Resep Ini):**
      - Daftar kronologis pengambilan khusus resep terpilih lengkap dengan tanggal & jam (`DD MMM YYYY • HH:mm WIB`), rincian obat & qty diambil, `remaining_after`, nama petugas, dan tombol **`Void / Koreksi`** pada transaksi yang berstatus valid.
- **Mobile (`< 768px`) — Pola Master-Detail 1 Kolom:**
  - Layar awal menampilkan **Indeks Resep Pasien** (pencarian + filter + daftar).
  - Saat petugas mengetuk satu pasien, tampilan beralih mulus ke layar **Detail Resep** dengan tombol `← Kembali` di atas.
  - Di layar Detail Mobile, gunakan Segmented Control (`Sisa Limit & Ambil` | `Histori Resep`) agar halaman tidak terlalu panjang ke bawah.

### B. Modul 2 — Histori Pengambilan Global (`Histori`)
- Log audit seluruh transaksi pengambilan lintas semua pasien.
- Menampilkan: Timestamp (`Tanggal & Jam WIB`), Nama Pasien (+ identitas pembeda), Daftar Obat & Jumlah Diambil, Sisa Limit Setelah Transaksi, Nama Petugas, dan Status (`Valid` / `Void`).
- Filter:
  - Pencarian berdasarkan **Nama Pasien** atau **Nama Obat**,
  - Filter **Rentang Tanggal** (menggunakan `MinimalCalendar`),
  - Filter status transaksi (`Semua`, `Valid`, `Void`).
- Aksi:
  - **Detail & Void / Koreksi Transaksi:** Membuka modal/bottom sheet konfirmasi Void yang **mewajibkan alasan koreksi** (contoh: *"Salah input jumlah, seharusnya 3 bukan 5"*). Transaksi tidak dihapus, melainkan ditandai `VOIDED`, limit obat otomatis dikembalikan ke resep terkait, dan status resep kembali `Aktif` jika sebelumnya `Habis`.
  - **Export CSV:** Mengunduh rekap histori sesuai filter aktif.

### C. Modul 3 — Ringkasan Operasional (`Overview` — Ringan)
- Mempertahankan atmosfer bersih dari referensi dashboard (`01-layout-fullpage.png`) namun disederhanakan agar fokus 100% pada metrik resep & dispensing:
  - **KPI Strip:** `Resep Aktif`, `Pengambilan Hari Ini`, `Resep Hampir Habis / Habis`, `Koreksi (Void)`.
  - **Grafik Tren Pengambilan Harian** (7 hari / 30 hari, aksen terracotta berarsir).
  - **Ringkasan Status Resep** (segmented bar berarsir: `Aktif`, `Habis`, `Kedaluwarsa`).
  - **Aktivitas Pengambilan Terakhir** (klik item langsung melompat ke detail resep pasien tersebut di halaman `Resep`).

### D. Pengaturan Ringan & Profil Petugas (Modal / Drawer dari Avatar Kanan Atas)
- Mengatur **Nama Petugas Aktif** (otomatis terisi saat memproses pengambilan atau Void).
- Menampilkan **Mode Koneksi & Status Sinkronisasi** (`Mode Mock Lokal` vs `Backend Server URL`), siap digunakan saat backend terpusat Desktop + Mobile aktif.
- Tombol **Reset Data Simulasi** (khusus saat `DATA_DRIVER === 'MOCK'`) agar mudah menguji ulang seluruh skenario.

---

## 5. Aturan Bisnis & Kriteria Penerimaan (Acceptance Criteria)
1. **Kecepatan Pencarian:** Penjaga apotek dapat menemukan resep pasien dalam `< 3 detik` lewat pencarian nama atau identitas pembeda (client-side instant filter / debounced server search).
2. **Kalkulasi Presisi:** Saat `3` tablet diambil dari limit `10`, `remaining_limit` langsung menjadi `7` dan tercatat tepat `1` baris histori baru dengan tanggal & jam valid serta `remaining_after = 7`.
3. **Penolakan Over-Dispensing:** Percobaan mengambil `8` tablet saat sisa `7` (atau mengambil `0` / angka negatif) wajib ditolak dengan pesan error yang jelas di UI dan di layer service.
4. **Penguncian Otomatis:** Item dengan `remaining_limit === 0` tidak bisa diambil lagi; jika semua item dalam resep menjadi `0`, status resep otomatis berubah ke `Habis`.
5. **Audit-Safe (No Silent Delete):**
   - Menghapus resep menggunakan **Soft Delete / Arsip** (`status = 'ARCHIVED'`) sehingga histori pengambilan lama tetap utuh.
   - Membatalkan salah input menggunakan **Void / Koreksi** yang mengembalikan limit dan mencatat `void_reason`, `voided_at`, serta `voided_by`.

---

## 6. Revisi v2.1 — Tambahan Cakupan Operasional
1. **Indeks Pasien (berbasis NIK unik):**
   - Data pasien mencakup `nik` (unik), `name`, `birth_date` (opsional), `phone` (opsional), dan `address` (opsional).
   - Mendukung pencarian instan berdasarkan NIK maupun Nama untuk mencegah salah pilih pada nama pasien ganda.
   - Terhubung ke resep lewat `patient_id` & `patient_nik`.
2. **Indeks Obat & Faktur Pembelian:**
   - Mencatat katalog master obat (`name`, `unit`, `stock_qty`) serta histori faktur pembelian masuk (`invoice_no`, `qty`, `purchase_date`).
   - Saat mencatat faktur pembelian: bila nama obat sudah ada → `stock_qty` bertambah; bila belum ada → otomatis membuat entri obat baru.
   - **Sinkronisasi Atomik dengan Dispensing & Void:** saat obat diambil di resep, `remaining_limit` resep **dan** `stock_qty` obat berkurang bersamaan (diblokir dengan pesan jelas bila stok tidak mencukupi). Saat transaksi di-void, keduanya otomatis dikembalikan.
3. **Profil Apotek (Kop Kopi Resep):**
   - Pengaturan menyimpan `pharmacy_name`, `address`, `phone`, `sia_no`, `pharmacist_name`, dan `sipa_no` sebagai kop resmi cetakan/salinan Kopi Resep.
4. **Tren Pengambilan Per Obat (Overview):**
   - Grafik garis tren 7 hari / 30 hari per obat (agregasi dari log `COMPLETED`) untuk memantau obat yang paling sering diambil.
