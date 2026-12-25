# Component Specifications v2 (Refactor UI Kit — Desktop & Mobile Ready)

> **Instruksi Refactor:** Pertahankan file UI Kit yang sudah ada di `src/components/ui/`. Lakukan upgrade responsif/touch-friendly dan tambahkan komponen spesifik PRD v2 di bawah ini tanpa merombak gaya visual dari Gambar 2 & Gambar 3.

![Referensi Komponen Form](./references/02-components-forms.png)
![Referensi Komponen Taktil](./references/03-components-tactile.png)

---

## 1. Upgrade Komponen UI Kit Eksisting (`src/components/ui/`)

### A. `Button.jsx`
- Pertahankan varian: `primary` (`#18181A`), `secondary` (putih + border `#E3E3E3`), `soft` (`#F1F1F1`), `danger` (`#FEECEC` / `#B91C1C`), dan `icon` (lingkaran).
- **Upgrade Mobile:** Pastikan tinggi default minimal `h-11 md:h-10` (`44px` di mobile, `40px` di desktop) dan tambahkan state `loading` + `disabled` yang jelas (khususnya saat memproses transaksi atomik agar tidak terjadi double-submit).

### B. `Input.jsx` (`PillInput`, `SelectInput`, `Textarea`, `SearchInput`)
- Tetap soft-filled `#F1F1F1` tanpa border idle (`rounded-full` untuk input 1 baris, `rounded-[16px]` untuk textarea).
- **Upgrade Mobile:** Ukuran font input minimal `text-base md:text-sm` (`16px` di mobile) untuk mencegah *auto-zoom* pada WebView iOS/Safari saat mengetik.
- Tambahkan **`SearchInput`** dengan ikon kaca pembesar di kiri, tombol clear `×` saat terisi, dan shortcut hint `/` atau `⌘K` (hanya tampil di desktop `hidden lg:inline-flex`).

### C. `Stepper.jsx` (Sangat Penting untuk Dispensing)
- Pertahankan 2 varian (Compact Pill dari Gambar 2 & Tactile Card dari Gambar 3).
- **Upgrade Validasi Limit:**
  - Menerima props `value`, `min={0}`, `max={remainingLimit}`, `disabled`, dan `onChange`.
  - Mendukung input ketik angka langsung di tengah (penting untuk limit besar seperti `120`) sekaligus tombol `−` dan `+` dengan area sentuh minimal `w-10 h-10` di mobile.
  - Saat `value > max` (jika diketik manual), tampilkan ring merah halus (`ring-2 ring-[#B91C1C]/30 bg-[#FEECEC]`) dan pesan error di bawahnya sesuai kriteria penerimaan PRD (*"Percobaan mengambil 8 saat sisa 7 ditolak dengan pesan error yang jelas"*).
  - Saat `disabled` (mis. `remaining_limit === 0`), tampilkan gaya muted dan ikon gembok/keterangan `Habis`.

### D. `Modal.jsx` (Adaptive Modal ↔ Bottom Sheet)
- **Desktop (`md:`):** Dialog di tengah layar (`rounded-[24px]`, `max-w-lg` atau `max-w-2xl`), backdrop `bg-black/25 backdrop-blur-[2px]`.
- **Mobile (`< 768px`):** Otomatis berubah menjadi **Bottom Sheet** (`items-end`, `w-full rounded-t-[28px] rounded-b-none max-h-[90dvh]`) lengkap dengan *drag handle bar* dekoratif kecil di atas (`w-10 h-1 bg-[#D4D4D8] rounded-full mx-auto`) dan padding bawah safe-area.

### E. `Badge.jsx` (Status Resep & Transaksi PRD v2)
- `ACTIVE` (`Aktif`): `bg-[#EAF7EE] text-[#166534]`
- `EXHAUSTED` (`Habis`): `bg-[#FFF3EB] text-[#A85010]`
- `EXPIRED` (`Kedaluwarsa`): `bg-[#FEECEC] text-[#B91C1C]`
- `ARCHIVED` (`Arsip / Nonaktif`): `bg-[#EFEFEF] text-[#5C5C60]`
- `VOIDED` (`Void / Dibatalkan`): `bg-[#FEECEC] text-[#B91C1C] line-through decoration-1` (pada nominal/label transaksi yang di-void, disertai badge `VOID` tegas).
- **Quota Ratio Pill:** `font-mono text-xs font-medium px-2.5 py-1 rounded-full bg-[#F1F1F1] text-[#141416]` — format `7 / 10` (sisa / awal).

---

## 2. Komponen Domain Baru (`src/components/prescriptions/` & `src/components/dispensing/`)

### A. `PrescriptionIndexList.jsx` (Panel Kiri Desktop / Layar Master Mobile)
- Daftar kartu indeks resep pasien yang sangat cepat dipindai:
  - Baris 1: **Nama Pasien** (`font-medium text-[#141416]`) + **Status Badge** di kanan.
  - Baris 2: **Identitas Pembeda** (`font-mono text-xs text-[#8E8E93]`, mis. `Lahir 14/05/1992` atau `HP •••• 2460`) + No. Resep jika ada.
  - Baris 3: Ringkasan item obat (`3 obat • Sisa 17 tab`) dalam monospace halus.
- Item terpilih pada Desktop mendapat highlight lembut (`bg-[#18181A] text-white` atau `bg-white ring-2 ring-[#18181A]` — pilih yang kontras tinggi namun tetap tenang agar mata cepat menangkap pasien aktif).

### B. `QuotaItemCard.jsx` (Kartu Sisa Limit + Form Ambil per Obat)
Menggabungkan kerapian kartu taktil Gambar 3 dengan kontrol form Gambar 2:
- Menampilkan:
  - Nama Obat + aturan pakai/catatan dosis (opsional) + satuan (`Tab`, `Kapsul`, `Botol`).
  - **Indikator Sisa Limit:** Angka besar monospace `7` dengan subteks `dari 10` (`7/10`) + **Progress Bar horizontal berarsir** (`bg-hatch-accent` warna terracotta `#E07028` untuk porsi tersisa di atas track `bg-hatch-muted`).
  - **Kontrol Pengambilan:** Stepper `qty_taken` di sisi kanan (Desktop) atau bawah (Mobile) + tombol pintas `Ambil Semua Sisa` opsional (jika sisa `> 0`).
  - Preview real-time saat `qty_taken > 0`: teks kecil `Sisa setelah ambil: 4 tab`.
  - Jika `remaining_limit === 0`: kartu tampil lembut (*muted*) dengan label `Limit Habis — Terkunci`.

### C. `DispensingReceiptModal.jsx` (Bukti Ringkas Selesai)
- Muncul setelah transaksi pengambilan berhasil diproses (sesuai langkah terakhir Flowchart PRD: *"Selesai / Cetak atau tampilkan bukti ringkas"*):
  - Menampilkan timestamp WIB lengkap, nama pasien (+ pembeda), daftar obat & jumlah diambil, sisa limit terbaru per item, nama petugas.
  - Tombol `Salin Ringkasan` (clipboard — sangat praktis di mobile/WhatsApp), `Cetak` (Desktop/Web), dan `Selesai`.

### D. `VoidTransactionModal.jsx` (Modal Pembatalan / Koreksi)
- Memperlihatkan ringkasan transaksi yang akan di-void (tanggal/jam, pasien, obat & jumlah yang akan **dikembalikan ke sisa limit**).
- Input **Alasan Koreksi / Void** (wajib diisi minimal 5 karakter).
- Tombol konfirmasi merah halus/tegas: `Konfirmasi Void & Kembalikan Limit`.

### E. `HistoryResponsiveList.jsx` (Tabel Desktop ↔ Kartu Mobile)
- **Desktop (`md:`):** Tabel rapi dengan kolom `Tanggal & Jam (WIB)`, `Pasien`, `Obat & Qty Diambil`, `Sisa Setelah Ambil`, `Petugas`, `Status`, `Aksi (Void)`.
- **Mobile (`< 768px`):** Stacked Tactile Cards (gaya Gambar 3) yang bebas scroll horizontal, menampilkan semua informasi penting secara vertikal dan tombol `Void / Koreksi` yang mudah disentuh.
