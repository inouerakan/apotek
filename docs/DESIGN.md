# Design System v2 — Apotek Desktop & Mobile UI

> **Status:** Lanjutan dari Design System v1 — **PERTAHANKAN** seluruh palet warna, tipografi, radius, dan tekstur diagonal hatch yang sudah dibuat di proyek, lalu **TERAPKAN** aturan responsif Desktop/Mobile di bawah ini.

---

## 1. Referensi Visual (Wajib Diikuti)

> **Catatan untuk AI Coding Agent:** Pertahankan kesetiaan visual terhadap ketiga gambar di `./references/`.

### A. Atmosfer & Tata Letak Utama
![Referensi 1 — Full-Page Layout & Visual Feel](./references/01-layout-fullpage.png)
- Canvas luar warm light gray (`#F0F0F0`), kartu putih bersih (`#FFFFFF`) sudut membulat besar (`20px–24px`), tanpa border berat atau drop shadow kasar.
- Aksen **Terracotta / Burnt Orange** (`#A85010`, `#E07028`, `#F8A870`) + tekstur arsiran diagonal halus (`.bg-hatch-muted` & `.bg-hatch-accent`) untuk progress bar sisa limit dan grafik.

### B. Gaya Komponen Form & Kontrol
![Referensi 2 — Form Inputs, Chips, Steppers, Segmented Controls](./references/02-components-forms.png)
- Soft-filled inputs (`#F1F1F1`) tanpa border idle, radius pill (`9999px`) untuk single-line & `16px` untuk textarea, segmented control pill putih di atas track abu, tombol utama hitam pekat (`#18181A`) dan tombol sekunder putih (`#FFFFFF` + border `#E3E3E3`).

### C. Gaya Komponen Taktil & Tipografi Monospace
![Referensi 3 — Tactile Cards, Monospace Metrics, Calendar, Steppers](./references/03-components-tactile.png)
- Angka limit (`7/10`), identitas pembeda (`• 1993` / `• 2460`), no. resep, tanggal, dan jam (`14:32 WIB`) memakai **font monospace (`tabular-nums`)**.
- Kartu daftar bertumpuk dengan divider hairline `#EFEFEF`, stepper taktil `-` / `+`, dan kalender minimalis dengan lingkaran hitam solid pada tanggal terpilih.

---

## 2. Token Warna (Tetap Sama dengan v1 — Jangan Ubah)

```css
:root {
  --bg-canvas: #F0F0F0;
  --bg-surface: #FFFFFF;
  --bg-surface-soft: #F9F9F9;
  --bg-control: #F1F1F1;
  --bg-control-hover: #E8E8E8;

  --border-subtle: #E3E3E3;
  --border-hairline: #EFEFEF;
  --border-focus: #A3A3A3;

  --ink-primary: #141416;
  --ink-secondary: #5C5C60;
  --ink-muted: #8E8E93;
  --ink-inverse: #FFFFFF;

  --action-primary: #18181A;
  --action-primary-hover: #000000;

  --accent-deep: #A85010;
  --accent-primary: #E07028;
  --accent-soft: #F8A870;
  --accent-tint: #FFF3EB;

  --status-success-text: #166534;
  --status-success-bg: #EAF7EE;
  --status-warning-text: #A85010;
  --status-warning-bg: #FFF3EB;
  --status-danger-text: #B91C1C;
  --status-danger-bg: #FEECEC;
  --status-muted-text: #5C5C60;
  --status-muted-bg: #EFEFEF;
}
```

---

## 3. Arsitektur Layout Adaptif (Desktop, Tablet, & Mobile)

Aplikasi harus tampil tajam dan ergonomis saat dijalankan di **Desktop (Tauri Windows/Linux)** maupun **Mobile (Tauri Android/iOS)**.

### Breakpoints Standar
| Breakpoint | Rentang Lebar | Target Perangkat | Pola Navigasi | Pola Workspace `Resep` |
| :--- | :--- | :--- | :--- | :--- |
| **Mobile** | `< 768px` (`default`) | HP Android / iOS (`360px–430px`) | Compact Top Header + **Bottom Pill Nav Bar** | **Master-Detail 1 Kolom** (Indeks dulu → tap pasien → layar Detail + tombol `← Kembali`) |
| **Tablet** | `768px–1023px` (`md:`) | Tablet kasir apotek | Compact Top Pill Nav (tanpa left rail) | **2 Kolom Kompak** (Kiri `300px`, Kanan `flex-1`) |
| **Desktop** | `>= 1024px` (`lg:`) | PC / Laptop Kasir | **Top Pill Nav** + **Slim Left Floating Rail** (gaya Gambar 1) | **2 Kolom Lega** (Kiri `360px–380px`, Kanan `flex-1` + Panel Bawah Histori) |

### Detail Shell Desktop (`lg:`)
- **Top Bar (`h-16`):** Logo `Apotek` di kiri, 3 navigasi utama pill di tengah (`Resep`, `Histori`, `Overview` — menu aktif berupa pill hitam `#18181A`, menu lain tombol putih), jam real-time + indikator status sync + avatar petugas di kanan.
- **Slim Left Floating Rail (`w-12`):** Tombol lingkaran putih `40px` untuk aksi cepat:
  1. Fokus pencarian pasien (`Ctrl+K` / `/`)
  2. `+ Resep Baru`
  3. Refresh / Sync Data (menunjukkan status sinkronisasi backend)
  4. Pengaturan Petugas & Koneksi

### Detail Shell Mobile (`< 768px`)
- **Compact Top Bar:**
  - Padding atas menghormati notch/status bar: `pt-[max(12px,env(safe-area-inset-top))]`.
  - Menampilkan judul halaman aktif (atau tombol `← Kembali` + nama pasien saat berada di layar Detail Resep), serta tombol aksi cepat (`+ Resep` atau Avatar/Pengaturan).
- **Bottom Pill Navigation Bar:**
  - Posisi fixed di bawah dengan margin & safe area: `pb-[max(12px,env(safe-area-inset-bottom))]`.
  - Kapsul mengambang putih (`bg-white/95 backdrop-blur-md rounded-full shadow-[0_8px_24px_rgba(0,0,0,0.08)] border border-[#EFEFEF]`) berisi 3 tab (`Resep`, `Histori`, `Overview`), tab aktif berupa pill hitam `#18181A` teks putih (konsisten dengan Top Nav di Gambar 1!).
  - Area konten utama wajib memiliki `pb-24` pada mobile agar konten paling bawah tidak tertutup Bottom Navigation Bar.

---

## 4. Aturan Ergonomi Cross-Platform (Desktop + Touch Mobile)
1. **Minimum Touch Target `44px`:** Di mobile, seluruh tombol, tab, stepper `-`/`+`, dan item daftar resep minimal tinggi `44px` agar nyaman ditekan ibu jari tanpa salah pencet.
2. **Dilarang Aksi Hover-Only:** Semua aksi penting (`Edit`, `Arsip`, `Void / Koreksi`, `Tebus`) harus selalu terlihat atau mudah diakses lewat tap (tidak boleh tersembunyi sampai kursor di-hover).
3. **Adaptive Modals (Modal ↔ Bottom Sheet):**
   - Desktop (`md:` ke atas): Dialog terpusat `rounded-[24px]` dengan max-width proporsional (`max-w-lg` / `max-w-2xl`).
   - Mobile (`< 768px`): **Bottom Sheet** menempel di bawah (`rounded-t-[28px]`, max-height `90dvh`, konten scrollable, footer tombol aksi menempel di bawah + `pb-[env(safe-area-inset-bottom)]`) agar nyaman saat keyboard virtual muncul.
4. **Zero Horizontal Overflow:** Tidak boleh ada elemen dengan fixed `min-w` besar yang membuat layar `360px` bergeser ke samping. Tabel histori di Desktop otomatis berubah menjadi **Tactile Stacked Cards** di Mobile (`< 768px`).
5. **Tipografi Numerik Wajib Sejajar:** Semua `initial_limit`, `remaining_limit`, `qty_taken`, `remaining_after`, dan `timestamp` wajib memakai `font-mono tabular-nums`.
