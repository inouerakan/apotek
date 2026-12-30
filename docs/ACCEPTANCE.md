# Kriteria Penerimaan, Bukti, dan Risiko

Keadaan 30 Desember 2026, untuk pemilik apotek dan pengembang. Kriterianya dari `SDD-BACKEND.md` bagian 17.

**Kesimpulan:** semua kriteria terpenuhi di lingkungan uji, dan uji restore berhasil. Dua kemampuan hanya tersedia di server, tidak di aplikasi 1.0.0: penjualan tanpa resep dan resep bulanan. Aplikasi **belum siap production**. Status rilisnya ada di [RILIS-1.0.0.md](RILIS-1.0.0.md).

## 1. Belum pernah diuji pada keadaan sungguhan

| Hal | Yang sudah terbukti | Yang belum |
| :-- | :-- | :-- |
| Server publik | Panduan pemasangan dijalankan dari awal sampai akhir di Ubuntu 24.04 pada komputer pengembangan | VPS dan domain milik apotek, serta sertifikat Let's Encrypt asli |
| Google Drive | Unggah, verifikasi checksum, coba ulang, dan pembersihan, dengan server Drive tiruan | Unggahan dengan akun Google asli |
| Perangkat | Emulator Android 14 dan 17, dan Windows 11 | Ponsel fisik (APK dan panduannya siap, lihat [UAT-ANDROID.md](UAT-ANDROID.md)), printer struk, dan printer A4 |
| APK untuk ponsel (ARM) | APK UAT dengan pustaka ARM64 lulus alur UAT di emulator Android 14 dan 17, lewat penerjemah. Pustaka ARMv7 untuk ponsel lama baru dibangun | Dijalankan di ponsel |
| Installer Windows resmi | Installer dari toolchain MSVC dibangun dan dipasang di CI, lalu aplikasinya lulus tes | Build dengan domain apotek, dan tanda tangan sertifikat |
| APK rilis | APK bertanda tangan kunci sekali pakai dibangun di CI, lalu dipasang dan dibuka sampai layar masuk di emulator | Kunci milik apotek, dan alur lengkap lewat server online |

## 2. Risiko yang tersisa

| Risiko | Akibat | Yang perlu dilakukan |
| :-- | :-- | :-- |
| Salinan backup di luar server belum aktif | Bila VPS hilang, data ikut hilang. Aplikasi menampilkan peringatan selama Google Drive belum diatur | Atur Google Drive dan buktikan satu unggahan berhasil sebelum memasukkan data asli |
| Private key backup hilang | Semua backup tidak bisa dibuka oleh siapa pun | Simpan di dua tempat dan lakukan uji restore dengan kunci itu |
| Kunci penandatanganan APK hilang | Aplikasi di semua ponsel harus dicopot lalu dipasang ulang | Simpan bersama private key backup |
| Template surat resep, salinan resep, dan surat pesanan belum disahkan | Belum boleh dipakai sebagai dokumen resmi | Persetujuan apoteker penanggung jawab |
| Satuan dan stok awal salah saat dimasukkan | Stok dan harga pokok salah sejak hari pertama | Sepakati satuan dasar tiap obat, lalu cocokkan stok awal dengan hitung fisik |
| Impor data lama belum dibuat | Data lama harus dimasukkan lewat aplikasi | Tentukan sumber dan pemetaannya dulu bila diperlukan |
| Surat pesanan disahkan dan dipesan dalam satu langkah, dan surat golongan khusus bisa terbit dengan zat aktif "-" | Kesalahan isi surat tidak tertangkap orang kedua | APJ memutuskan `PROCUREMENT-01.md` bagian 4 nomor 5, 6, dan 13 |
| Faktur baru harus punya surat pesanan | Barang bonus atau pembelian mendadak tidak bisa langsung masuk stok | Sepakati caranya sebelum stok awal dimasukkan |
| Hanya ada satu server | Selama server mati, semua perangkat hanya bisa membaca | Ikuti pemulihan di `BACKUP-RESTORE.md` bagian 5 |
| Retur sebagian belum ada | Pembatalan hanya untuk satu transaksi penuh | Putuskan kebijakan retur |
| Installer tidak bertanda tangan | Windows menampilkan peringatan SmartScreen saat pemasangan | Beli sertifikat, atau beri tahu petugas |
| Ponsel memakai Android System WebView di bawah versi 118 (sebelum Oktober 2023) | Aplikasi memuat ulang setiap kali Layanan Google Play dimulai ulang. Data di server aman, tetapi isian yang belum disimpan hilang | Perbarui Android System WebView lewat Play Store di setiap ponsel sebelum dipakai |
| Di emulator, aplikasi UAT dua kali macet di halaman Masuk. Tidak terulang dalam 489 login sesudahnya, dan sebabnya belum diketahui | Petugas harus menutup dan membuka ulang aplikasi | Catat jam dan perangkatnya bila terjadi di ponsel |
| Repository tersambung ke Vercel | Setiap push memicu deployment di sana, termasuk push ke `main`. Deployment versi ini gagal, kemungkinan besar karena alamat API belum diisi, jadi situs demo yang lama tetap tampil | Putuskan sambungannya, karena web apotek dipasang di VPS menurut `DEPLOYMENT.md` |

Keputusan yang menunggu pemilik ada di bagian akhir [DECISIONS.md](DECISIONS.md).

## 3. Pengujian pada kode akhir

Pada kode rilis 1.0.0. Hasil CI untuk commit terakhir selalu terlihat di [PR #3](https://github.com/inouerakan/apotek/pull/3).

| Pengujian | Hasil |
| :-- | :-- |
| Server, dengan PostgreSQL sungguhan | 353 lulus, 0 gagal |
| Antarmuka | 63 lulus, 0 gagal |
| E2E browser, build production | 49 lulus, 0 gagal |
| Installer Windows, dan APK debug di emulator Android 17, alur lengkap | 2 skenario lulus |
| Pemasangan dan rilis dengan skrip `deploy/`, backup, lalu uji restore | 9 langkah lulus, 40 tabel sama |
| Jalur rilis (`rilis.yml`): paket server, installer, APK bertanda tangan, checksum, manifest | Lulus |

Dijalankan sebelum perbaikan UAT terakhir, dan belum diulang:

| Pengujian | Hasil |
| :-- | :-- |
| APK UAT ditutup dari daftar aplikasi lalu langsung dibuka lagi | 348 percobaan di emulator Android 14 dan 17, 0 gagal. Tanpa perbaikan: 6 gagal dari 186 di Android 14 |
| E2E browser terhadap staging HTTPS | 38 lulus, 0 gagal |
| Aplikasi Windows dan Android terhadap staging HTTPS | 4 lulus, 0 gagal |
| Uji restore dari backup staging | 9 langkah lulus, 36 tabel dan 1.716 baris sama, 2,0 detik |

Yang tidak butuh staging diulang GitHub Actions setiap kali pull request berubah.

## 4. Bukti tiap kriteria

Berkas `*.test` ada di `server/tests`, dan `*.spec` di `e2e`. Nama tesnya bisa dicari di berkas tersebut.

### A. Pasien

| Kriteria | Bukti |
| :-- | :-- |
| No. RM otomatis atau manual, dan unik | `master-data.test`: berurutan, melewati nomor yang diketik manual, tetap unik saat didaftarkan bersamaan |
| Pencarian No. RM tepat dan cepat | `master-data.test`: kecocokan persis di urutan pertama. Diukur 19 ms (median) pada 20.028 pasien |
| No. RM ganda ditolak dengan pesan jelas | `master-data.test`: termasuk beda huruf besar dan kecil |
| NIK opsional dan dilindungi | `master-data.test`: hanya pengelola data pasien yang melihat NIK lengkap. `reports.test`: NIK tidak ikut di ekspor. `validation.test`: disamarkan di audit |

### B. Obat dan harga

| Kriteria | Bukti |
| :-- | :-- |
| Data obat diarsipkan, bukan dihapus | `master-data.test`: arsip dan pengembalian |
| Markup persen dan nominal | `pricing.test`, `master-data.test` |
| Harga jual dan laba dihitung server dengan tepat | `pricing.test`, `decimal.test`: bilangan bulat, tanpa pecahan biner. Harga kiriman aplikasi ditolak |
| Riwayat harga, struk lama tidak berubah | `sales.test`, `reports.test`, `pharmacy.spec` |
| Dokter dan kasir tidak menerima harga pokok dan laba | `master-data.test`, `inventory.test`, `sales.test`. `auth.spec` memeriksa semua jawaban server selama kasir bekerja |
| Filter tersedia, habis, dan kedaluwarsa | `inventory.test`: menurut hari WIB |

### C. Pembelian dan persediaan

| Kriteria | Bukti |
| :-- | :-- |
| Satu faktur banyak obat, lengkap dengan jumlah, harga, batch, dan kedaluwarsa | `inventory.test`, `pharmacy.spec` |
| Draf tidak mengubah stok | `inventory.test`, `pharmacy.spec` |
| Posting berlaku untuk semua baris atau tidak sama sekali | `inventory.test`: satu baris bermasalah menggagalkan seluruh faktur |
| FEFO | `fefo.test`: ribuan kombinasi acak. `sales.test` |
| Stok, batch, dan catatan mutasi cocok | Diperiksa setelah semua skenario di `inventory.test`, `sales.test`, dan `dispensing.test` |
| Penyesuaian stok wajib beralasan dan tercatat | `inventory.test` |

### D. Resep

| Kriteria | Bukti |
| :-- | :-- |
| Memakai No. RM pasien | `prescriptions.test`, `pharmacy.spec` |
| Tanggal boleh mundur, waktu pencatatan tetap dari server | `prescriptions.test`; diulang lewat layar saat gladi UAT |
| Dokter menulis resep untuk pasien yang dipilih | `prescriptions.test`, `pharmacy.spec` |
| Jadwal bulanan dan periodenya tersimpan | `prescriptions.test`, `prescription-rules.test`: termasuk akhir bulan dan tahun kabisat |
| Lanjutan bulan berikutnya dibuat dokter dan tertaut ke resep asal | `prescriptions.test`. Hanya di server; tidak ada tombolnya di aplikasi 1.0.0 |
| Aturan pakai berupa teks bebas dengan saran | `prescriptions.test`: teks disimpan persis, dan daftar bersamanya tercatat di audit |
| Dokter hanya membuka resep yang diizinkan | `prescriptions.test`: di setiap jalur |

### E. Penyerahan dan konsultasi

| Kriteria | Bukti |
| :-- | :-- |
| Penyerahan sebagian | `dispensing.test`, `pharmacy.spec` |
| Sisa tidak pernah negatif | `dispensing.test`: dua petugas berebut 5 sisa terakhir, hanya satu yang berhasil |
| Stok dan sisa resep berubah dalam satu transaksi | `dispensing.test`: seluruhnya ditolak bila satu obat tidak cukup |
| Konsultasi ditagih sekali saja | `dispensing.test`: termasuk saat banyak perangkat menyerahkan bersamaan |
| Pembatalan mengembalikan status biaya konsultasi | `dispensing.test`: penyerahan berikutnya menagih lagi |
| Semua kejadian bisa ditelusuri | `foundation.test`: catatan audit dan mutasi tidak bisa diubah, bahkan oleh pemilik tabel |

### F. Kasir dan dokumen

| Kriteria | Bukti |
| :-- | :-- |
| Banyak obat, dengan total dan kembalian dari server | `sales.test`, `sales-calc.test`, `pharmacy.spec` |
| Metode pembayaran tersimpan | `sales.test`, `reports.test` |
| Nomor struk unik | Batasan unik di database, `sales.test`, `dispensing.test` |
| Struk merinci tiap obat, tanpa harga beli dan laba | `sales.test`: isi struk dicocokkan persis |
| Struk, surat resep, dan salinan resep terpisah | `documents.spec`, `documents.test` |
| Pratinjau rapi di kertas struk dan A4 | `documents.spec` untuk ukuran kertas. PDF 58 mm, 80 mm, dan A4 diperiksa halaman demi halaman |

### G. Keamanan dan keandalan

| Kriteria | Bukti |
| :-- | :-- |
| Login dan rotasi token | `auth.test`: token lama yang dipakai ulang mengakhiri sesi |
| Hak akses ditegakkan server | `rbac.test`: empat role di setiap endpoint |
| Tindakan penting tercatat | Login gagal, harga, stok, penjualan, pembatalan, hak akses, ekspor, dan unduhan backup |
| Kiriman ulang tidak menggandakan transaksi | `sales.test`, `dispensing.test`, `inventory.test`, `resilience.spec` |
| Tidak ada penjualan atau penyerahan berlebih | `sales.test`, `dispensing.test`: perangkat berebut stok yang sama |
| Saat terputus, aplikasi hanya bisa membaca | `resilience.spec`, serta di aplikasi Windows dan Android |

### H. Ekspor dan backup

| Kriteria | Bukti |
| :-- | :-- |
| Ekspor menurut transaksi dan tanggal | `reports.test` |
| PDF, XLSX, dan CSV rapi dan terbaca | `export-render.test`: XLSX dibaca ulang, angka terpanjang tidak terpotong |
| Kolom keuangan dihilangkan bagi yang tidak berhak | `reports.test` |
| Backup harian | `backup-schedule.test`, `backup-storage.test` |
| Salinan di Google Drive, atau pemberitahuan bahwa belum diatur | `backup-storage.test`, `system-status.test`. Unggahan asli: lihat bagian 1 |
| Admin mengunduh backup terenkripsi | `backup.test`; diulang lewat layar di staging |
| Arsip triwulanan terjadwal | `backup-schedule.test` |
| Uji restore berhasil dan didokumentasikan | Tabel di bagian 3; caranya di `BACKUP-RESTORE.md` bagian 4 |

### I. Platform dan pemasangan

| Kriteria | Bukti |
| :-- | :-- |
| Aplikasi Windows terhubung ke staging | `desktop.spec` terhadap staging HTTPS. Sertifikat yang tidak dipercaya ditolak |
| APK Android terhubung ke staging | `android.spec` terhadap staging HTTPS. Sertifikat yang tidak dipercaya ditolak |
| Kedua perangkat melihat data yang sama | Penjualan di Android terlihat di Windows dan sebaliknya; stoknya berkurang tepat dua |
| Tidak ada transaksi saat server mati | `resilience.spec`. Di kedua aplikasi, tombol Bayar mati dan pulih sendiri 5,3 detik setelah server menyala |
| Build production menolak mode demo | `build.spec`: build gagal, dan hasil build tidak memuat data demo |
| Kesehatan server, disk, memori, log, dan umur backup terpantau | `system-status.test`, halaman Pengaturan, dan `OPERATIONS.md` |
