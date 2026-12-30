# Gerbang Mutu Antarmuka

Pemeriksaan akhir antarmuka sebelum diserahkan. Setiap butir punya bukti yang bisa diulang. Arah desainnya adalah [DESIGN.md](DESIGN.md), yang sudah ada sebelum pengerjaan ini.

**Pembacaan desain:** aplikasi kerja harian untuk kasir, apoteker, dan dokter, bergaya taktil yang tenang: kanvas abu hangat, kartu putih, angka monospace. Dial: **ENERGY 1, RHYTHM 2, MOTION 1**. Baris ini baru ditulis saat pemeriksaan akhir; keputusan desainnya sendiri mengikuti DESIGN.md sejak awal.

## 1. Syarat mutlak

| Butir | Hasil | Bukti |
| :-- | :-- | :-- |
| Teks (R-02) | PASS | Pindaian seluruh kode, teks antarmuka, dan pesan server: 0 em dash |
| Ponsel (R-03) | PASS | 18 pasangan akun dan halaman di 360, 390, 768, 1280, 1440 px: tidak ada yang melebar. Tombol yang berdiri sendiri paling kecil 44 px. Judul baris pada daftar tingginya 38 sampai 42 px (satu 22 px), tetapi seluruh kartunya, paling kecil 328 x 123 px, membuka baris yang sama; dibuktikan dengan menyentuh sudut kartu |
| Angka dan testimoni (R-17, R-18, R-36) | PASS | Semua angka berasal dari server. Tidak ada klaim, testimoni, atau statistik pemasaran |
| Aset (R-23) | PASS | Logo memakai `src/assets/images/logo.jpg` yang sudah ada; ikon aplikasi dibuat dari logo itu. Tidak ada foto atau avatar buatan |
| Navigasi (R-24) | PASS | Menu disusun dari daftar rute dan izin akun; setiap tujuan dibuka satu per satu oleh pengujian klik |
| Kontras (R-25) | PASS | axe WCAG 2.2 AA: 0 pelanggaran di 18 halaman (360 dan 1280 px), layar masuk, dan dialog utama |
| Kontrol berfungsi (R-26, R-35) | PASS | 1.503 kontrol ditekan satu per satu, 0 kontrol mati, 0 error JavaScript (rincian di bagian 5) |
| Kosong, memuat, gagal (R-27) | PASS | Setiap daftar punya kerangka muat, keadaan kosong dengan langkah berikutnya, dan pesan gagal dengan "Coba lagi". Jaringan putus dan server mati dites di `e2e/resilience.spec.js` |
| FAQ (R-28) | PASS | Tidak ada bagian FAQ |
| Papan ketik (R-32) | PASS | Satu penjualan utuh diselesaikan tanpa mouse (`e2e/layout.spec.js`). Penanda fokus 2 px berlaku untuk semua kontrol |
| Tanpa skrip penambal (R-33) | PASS | Fitur ditulis langsung di sumbernya; tidak ada skrip pengubah CSS di repository |
| Tema (R-34, R-21) | PASS | Satu tema terang sesuai DESIGN.md; dipakai di ruang apotek yang terang. Tidak ada tombol tema |
| Arah desain dan isi nyata (R-37, R-38) | PASS | DESIGN.md menjadi acuan. Data contoh hanya ada di server uji dan bertanda fiktif |
| Semantik (R-39) | PASS | `lang="id"`, judul, landmark, zoom tidak dikunci, nama aksesibel diperiksa pada setiap kontrol, kursor sesuai fungsi, gerak berhenti bila pengguna meminta gerak dikurangi |
| Kinerja (R-40) | PASS | Semua gambar punya ukuran, tidak ada skrip pihak ketiga, font ikut dibundel. Skor Lighthouse dan Core Web Vitals tidak diukur |

## 2. Teknik yang butuh alasan

| Butir | Hasil | Alasan atau bukti |
| :-- | :-- | :-- |
| Gradien (R-01) | PASS | Hanya arsiran diagonal dari DESIGN.md, dipakai pada bilah sisa obat dan grafik supaya bagian terpakai tidak dibedakan warna saja |
| Ikon (R-04) | PASS | Set yang sudah dipakai proyek. Setiap ikon mewakili bendanya: barcode, kotak obat, truk faktur, resep. Tidak ada ikon hiasan |
| Huruf (R-06) | PASS | Plus Jakarta Sans untuk teks. Monospace hanya untuk angka, nomor struk, dan No. RM supaya sejajar dan mudah dibandingkan |
| Latar (R-07) | PASS | Polos; arsiran tidak dipakai sebagai latar halaman |
| Panah (R-08) | PASS | Hanya pada tombol kembali dan pindah halaman |
| Lencana (R-09) | PASS | Hanya status nyata: Aktif, Sebagian, Selesai, Batal, Menipis, Kedaluwarsa |
| Kaca buram dan cahaya (R-10, R-13) | PASS | Tidak dipakai |
| Bayangan (R-12) | PASS | Kuat hanya pada lapisan mengambang (menu, dialog, bilah bayar) untuk menandai urutan tumpukan |
| Kartu seragam (R-14) | PASS | Tidak ada kartu fitur; ukuran kartu mengikuti isi |
| Gerak (R-19) | PASS | Hanya dialog, laci, dan umpan balik tekan, sesuai MOTION 1 |
| Ilustrasi (R-22) | PASS | Tidak dipakai |

## 3. Watak

| Butir | Hasil | Bukti |
| :-- | :-- | :-- |
| Dial dinyatakan dan dipatuhi | PASS | Tenang, beberapa ragam susunan, gerak seperlunya |
| Satu titik fokus tiap layar | PASS | Kasir: total dan Bayar. Resep: sisa obat dan Serahkan. Obat: daftar stok. Ringkasan: angka hari ini |
| Ruang kosong membentuk struktur | PASS | Dua kolom di desktop, satu kolom bertahap di ponsel |
| Satu aksen | PASS | Terakota untuk sisa obat, grafik, dan peringatan; tombol utama tetap hitam |
| Motif identitas | PASS | Arsiran diagonal, angka monospace, dan kapsul hitam pada menu aktif |
| Pembacaan desain dinyatakan | PASS | Di awal dokumen ini, dengan catatan waktunya |

## 4. Kerapian dan konsistensi

| Butir | Hasil | Bukti |
| :-- | :-- | :-- |
| C-1, R-31 alasan setiap keputusan | PASS | DESIGN.md dan [DECISIONS.md](DECISIONS.md) |
| C-2 kontrol lengkap | PASS | Lihat bagian 5 |
| C-3, R-05 susunan mengikuti isi | PASS | Tidak ada pola halaman pemasaran; setiap halaman mengikuti alur kerja petugas |
| C-4 tahan banting | PASS | Tes jaringan putus, server mati, halaman gagal diunduh, layar 360 px, keyboard ponsel terbuka |
| C-5 bukti | PASS | Tidak ada angka atau klaim tanpa sumber |
| R-11 sudut | PASS | Kapsul untuk isian dan tombol, 20 sampai 24 px untuk kartu, 28 px untuk laci, sesuai DESIGN.md |
| R-15, R-16 label dan kata | PASS | Label menyebut tindakannya: Bayar, Serahkan, Posting ke stok, Batalkan transaksi |
| R-20, R-30 identitas | PASS | Mengikuti tiga gambar acuan proyek, bukan tiruan produk lain |
| R-29 palet | PASS | Hitam, putih, abu hangat, satu aksen terakota; hijau dan merah hanya untuk status |

## 5. Pengujian klik

Setiap kontrol ditekan dari keadaan bersih, lalu akibatnya diperiksa: pindah halaman, dialog terbuka, data diminta, berkas terunduh, pencetakan, atau nilai berubah. Dialog dan laci yang terbuka ikut ditelusuri. Kontrol yang namanya hanya beda angka cukup sekali. Pengukuran memakai build produksi dan data uji.

| Akun | Layar | Halaman | Kontrol | Dialog dan laci |
| :-- | :-- | :-- | --: | --: |
| Admin | Desktop 1280 px | Ringkasan, Kasir, Resep, Data Pasien, Data Obat, Pembelian, Histori, Laporan, enam tab Pengaturan | 841 | 63 |
| Admin | Ponsel 360 px | Ringkasan, Pembelian, Laporan | 68 | 3 |
| Apoteker | Ponsel 360 px | Data Obat, Histori | 282 | 29 |
| Dokter | Desktop 1280 px | Ringkasan, Resep, Data Pasien | 133 | 17 |
| Dokter | Ponsel 360 px | Resep, Data Obat | 94 | 27 |
| Kasir | Desktop 1280 px | Kasir | 13 | 0 |
| Kasir | Ponsel 360 px | Kasir, Resep, Data Pasien | 72 | 15 |
| **Jumlah** | | | **1.503** | **154** |

Hasilnya: 0 kontrol tanpa akibat dan 0 error JavaScript. Dua catatan dari proses itu:

- Satu tombol "Tutup" melewati batas waktu skrip. Tombol itu ditekan ulang langsung 12 kali dan 12 kali menutup.
- Satu pesan 409 muncul di konsol karena server uji otomatis sengaja tidak diberi kunci backup. Layar menampilkan "Backup belum dikonfigurasi di server", sesuai harapan. Backup yang berhasil diuji di server staging uji.

"Keluar" tidak ditekan oleh perayap karena mengakhiri sesinya sendiri; tombol itu diuji di E2E.
