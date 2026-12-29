# Uji Penerimaan (UAT)

Diisi pemilik apotek, apoteker, dokter, dan kasir di server **staging** sebelum aplikasi dipakai sungguhan. Semua data di staging fiktif. Jangan memasukkan nama atau data pasien asli.

**Cara mengisi:** jalankan langkahnya, bandingkan dengan kolom hasil, lalu tulis **L** (lulus) atau **G** (gagal) beserta catatan singkat. Butir bertanda **★** wajib lulus sebelum aplikasi dipakai dengan data asli.

Belum punya server staging? Sebagian besar langkahnya bisa dicoba lebih dulu di ponsel dengan server di laptop, lihat [UAT-ANDROID.md](UAT-ANDROID.md). Cara memakai setiap halaman ada di [PANDUAN-PENGGUNA.md](PANDUAN-PENGGUNA.md).

## Persiapan

- [ ] Alamat staging bisa dibuka dan kunci HTTPS tampil di browser.
- [ ] Aplikasi Windows dan Android terpasang dari installer staging.
- [ ] Printer struk (58 atau 80 mm) dan printer A4 terpasang di komputer kasir. Pemindai barcode tersambung bila dipakai.
- [ ] Pengelola sudah memasukkan data contoh dan membagikan kata sandinya. Akun yang tersedia: `admin.demo`, `apoteker.demo`, `kasir.demo`, `dokter.demo`, `dokter2.demo`.

Data contoh yang dipakai di bawah: Amlodipine 5 mg, barcode `8990000000007`, Rp700 per tablet; biaya konsultasi Rp25.000.

## 1. Kasir dan penjualan (`kasir.demo`)

| No | Langkah | Hasil yang diharapkan | L/G | Catatan |
| :-- | :-- | :-- | :-- | :-- |
| 1.1 | Masuk dengan kata sandi salah, lalu yang benar | Yang salah ditolak dengan pesan. Yang benar membuka halaman Kasir | | |
| 1.2 ★ | Perhatikan menu, lalu buka Obat → salah satu obat | Tidak ada menu Pembelian. Harga beli, markup, dan laba tidak tampil di mana pun | | |
| 1.3 | Pindai atau ketik barcode Amlodipine dua kali | Satu baris dengan jumlah 2, total Rp1.400 | | |
| 1.4 ★ | Tambah satu obat lain, tekan Bayar, isi uang tunai lebih besar dari total, tekan Selesaikan | Struk tampil dengan nomor, tiap obat di barisnya sendiri, total dan kembalian benar | | |
| 1.5 ★ | Cetak struk ke printer kasir | Lebar pas, tidak terpotong, terbaca, dan tidak memuat harga beli atau laba | | |
| 1.6 | Bayar satu transaksi dengan QRIS, satu lagi dengan tunai dan transfer sekaligus | Keduanya tersimpan dengan cara bayar yang benar di Histori | | |
| 1.7 ★ | Masukkan jumlah lebih besar daripada stok yang tersedia | Ditolak dengan menyebut stok yang tersisa. Tidak ada transaksi tercatat | | |
| 1.8 ★ | Matikan internet komputer kasir, lalu coba membayar | Muncul "Server tidak terjangkau, mode baca saja" dan pembayaran tidak bisa dijalankan. Setelah internet menyala, aplikasi pulih sendiri dan isi keranjang masih ada | | |
| 1.9 | Buka Histori, cari transaksi 1.4, cetak ulang struknya | Struk sama dan bertanda cetak ulang | | |

## 2. Resep oleh dokter (`dokter.demo`)

| No | Langkah | Hasil yang diharapkan | L/G | Catatan |
| :-- | :-- | :-- | :-- | :-- |
| 2.1 | Resep → Resep baru. Cari pasien dengan No. RM | Pasien langsung ditemukan | | |
| 2.2 ★ | Tulis dua obat dengan aturan pakai bebas, tanggal resep dua hari lalu, lalu simpan | Tanggal resep sesuai isian. Waktu pencatatan tetap waktu sekarang | | |
| 2.3 | Tulis resep lain untuk obat yang sama | Aturan pakai yang pernah dipakai muncul sebagai saran dan bisa diubah | | |
| 2.4 | Buat resep dengan jadwal Bulanan dan periode satu bulan | Awal dan akhir periode tersimpan dan tampil di resep | | |
| 2.5 ★ | Buka resep bulanan yang hampir berakhir, tekan "Buat resep bulan berikutnya" | Dokter harus memeriksa dan menyimpannya sendiri. Resep baru menunjuk ke resep sebelumnya | | |
| 2.6 ★ | Cetak Surat resep di kertas A4 | Kop, isi, dan tanda tangan rapi dalam satu dokumen | | |
| 2.7 ★ | Periksa semua menu dokter | Tidak ada harga, laba, atau resep milik `dokter2.demo` | | |

## 3. Penyerahan resep (`kasir.demo`, lalu `admin.demo`)

Pakai resep dari langkah 2.2.

| No | Langkah | Hasil yang diharapkan | L/G | Catatan |
| :-- | :-- | :-- | :-- | :-- |
| 3.1 ★ | Serahkan sebagian obat, lalu bayar | Biaya konsultasi Rp25.000 ikut ditagih. Sisa tiap obat benar | | |
| 3.2 ★ | Serahkan sisanya | Biaya konsultasi **tidak** ditagih lagi. Resepnya selesai dan hilang dari daftar kasir | | |
| 3.3 ★ | Buka Histori → Penyerahan resep, cetak Salinan resep | Jumlah yang sudah dan belum diserahkan benar. Bentuknya disetujui apoteker | | |
| 3.4 | Coba serahkan melebihi sisa pada resep lain | Ditolak | | |
| 3.5 ★ | Sebagai admin: Histori, buka penyerahan pertama, tekan "Batalkan transaksi" dan isi alasan | Stok dan sisa resep kembali. Struk lama bertanda batal. Biaya konsultasi ditagih lagi pada penyerahan berikutnya | | |

## 4. Obat, harga, dan stok (`apoteker.demo`)

| No | Langkah | Hasil yang diharapkan | L/G | Catatan |
| :-- | :-- | :-- | :-- | :-- |
| 4.1 | Obat baru dengan satuan stok Tablet. Buka obat itu, tekan "Atur konversi", isi 1 Box = 100 | Tersimpan dan bisa dicari. Konversinya tampil dan bisa dipilih di faktur pembelian | | |
| 4.2 ★ | Atur harga dengan markup persen, lalu dengan markup rupiah | Harga jual dan laba per satuan cocok dengan hitungan tangan | | |
| 4.3 ★ | Pembelian → Faktur baru dengan tiga obat, nomor batch, dan tanggal kedaluwarsa. Simpan sebagai draf | Stok belum berubah | | |
| 4.4 ★ | Buka draf itu, tekan "Posting ke stok" | Ketiga stok bertambah sekaligus. Faktur tidak bisa diubah lagi | | |
| 4.5 ★ | Ubah harga obat yang sudah pernah terjual, lalu buka struk lamanya | Struk lama tidak berubah | | |
| 4.6 | Obat dan stok: coba saringan Tersedia, Menipis, Habis, dan Kedaluwarsa | Isinya sesuai. Obat Batuk Hitam muncul di Kedaluwarsa dan tidak bisa dijual | | |
| 4.7 | Obat dan stok → Penyesuaian: buat koreksi stok opname | Alasan wajib diisi. Stok baru berubah setelah "Terapkan ke stok" ditekan, dan tercatat di Mutasi stok | | |
| 4.8 | Arsipkan satu obat yang stoknya habis, lalu coba satu obat yang masih punya stok | Obat yang habis hilang dari pencarian kasir dan riwayatnya tetap ada. Obat yang masih punya stok ditolak | | |

## 5. Laporan dan pengaturan (`admin.demo`)

| No | Langkah | Hasil yang diharapkan | L/G | Catatan |
| :-- | :-- | :-- | :-- | :-- |
| 5.1 ★ | Laporan → Penjualan hari ini, bandingkan dengan jumlah struk yang dicetak saat uji | Jumlahnya sama | | |
| 5.2 ★ | Laporan → Laba untuk hari yang sama | Omzet, harga pokok, dan laba cocok dengan hitungan tangan satu atau dua transaksi | | |
| 5.3 | Ekspor laporan ke PDF, Excel, dan CSV lalu buka berkasnya | Terbaca, kolom rapi, dan totalnya sama dengan layar | | |
| 5.4 ★ | Pengaturan → Apotek: isi profil resmi, biaya konsultasi, dan lebar kertas | Tampil benar di struk, surat resep, dan salinan resep | | |
| 5.5 | Pengaturan → Pengguna: buat akun baru, lalu masuk dengan kata sandi sementaranya | Diminta membuat kata sandi baru | | |
| 5.6 ★ | Nonaktifkan akun itu saat masih dipakai di perangkat lain | Perangkat lain langsung kehilangan akses | | |
| 5.7 | Pengaturan → Jejak audit | Perubahan harga, pembatalan, penyesuaian stok, dan perubahan pengguna dari uji ini tercatat | | |

## 6. Backup (`admin.demo` dan pemegang private key)

| No | Langkah | Hasil yang diharapkan | L/G | Catatan |
| :-- | :-- | :-- | :-- | :-- |
| 6.1 ★ | Pengaturan → Backup, tekan "Backup sekarang" | Status Berhasil dan berkasnya bisa diunduh | | |
| 6.2 ★ | Pulihkan berkas itu di komputer lain dengan `restore:check` (`docs/BACKUP-RESTORE.md` bagian 4) | Laporan menyatakan BERHASIL | | |
| 6.3 | Tekan "Catat uji restore" dan pilih laporannya | Peringatan uji restore hilang | | |
| 6.4 ★ | Bila memakai Google Drive: buka foldernya | Berkas hari itu ada. Aplikasi mencatatnya sudah tersalin | | |
| 6.5 ★ | Tunjukkan dua tempat penyimpanan private key | Keduanya bisa dibuka oleh pemilik apotek | | |

## 7. Windows dan Android

| No | Langkah | Hasil yang diharapkan | L/G | Catatan |
| :-- | :-- | :-- | :-- | :-- |
| 7.1 ★ | Pasang aplikasi Windows, masuk, buat satu transaksi | Berhasil. Setelah ditutup dan dibuka lagi, tetap masuk | | |
| 7.2 ★ | Pasang aplikasi Android, masuk, buat satu transaksi | Berhasil. Keyboard tidak menutupi tombol Bayar | | |
| 7.3 ★ | Muat ulang data di perangkat lain | Kedua transaksi terlihat di Windows, Android, dan web | | |
| 7.4 ★ | Aktifkan mode pesawat di ponsel | Aplikasi hanya bisa membaca. Setelah dimatikan, pulih sendiri | | |
| 7.5 | Di ponsel, buka struk dan tekan PDF | Berkas tersimpan dan bisa dibagikan atau dicetak dari aplikasi lain | | |
| 7.6 | Tekan tombol Back Android saat dialog terbuka | Dialog tertutup. Aplikasi tidak keluar | | |
| 7.7 | Keluar dari aplikasi di ponsel | Kembali ke halaman Masuk dan tetap keluar setelah dibuka ulang | | |

## 8. Surat pesanan (`apoteker.demo`)

Panduan pakainya ada di [PROCUREMENT-01.md](PROCUREMENT-01.md) bagian 1. Data contoh memuat obat bernama "Contoh" untuk tiap golongan, karena golongan obat sungguhan harus diisi apoteker.

| No | Langkah | Hasil yang diharapkan | L/G | Catatan |
| :-- | :-- | :-- | :-- | :-- |
| 8.1 ★ | Pembelian → Surat pesanan → Format surat. Bandingkan keempat contoh dengan surat yang biasa dipakai | Judul, kolom, susunan, identitas apotek, dan SIPA benar. Semua bertanda SAMPLE | | |
| 8.2 ★ | Buat surat reguler berisi dua obat, tekan Ajukan, lalu Sahkan | Isinya terkunci sejak diajukan. PDF-nya memuat nomor, jumlah dengan angka dan huruf, serta tempat tanda tangan yang kosong | | |
| 8.3 | Buat masing-masing satu surat psikotropika, OOT, dan prekursor | Hanya obat segolongan yang bisa dipilih | | |
| 8.4 ★ | Cetak keempat jenis surat di kertas A4 | Tidak terpotong. Tempat tanda tangan dan stempel cukup | | |
| 8.5 ★ | Catat surat manual, unggah foto suratnya, lalu tekan Verifikasi | Tombol Verifikasi mati sampai ada lampiran. Foto yang dibuka lagi sama dengan aslinya | | |
| 8.6 ★ | Tandai sudah dipesan, tekan Catat barang datang, kurangi jumlahnya, isi harga dan batch, lalu simpan dan posting | Stok baru bertambah setelah posting, sebanyak barang yang datang. Surat menjadi Diterima sebagian dengan sisa yang benar | | |
| 8.7 ★ | Catat sisanya sebagai kiriman kedua | Surat menjadi Diterima lengkap. Stok hanya bertambah sebanyak kiriman kedua | | |
| 8.8 | Revisi surat yang sudah disahkan, lalu buka surat lamanya | Alasan wajib diisi. Surat lama masih bisa dibuka dan bertanda TIDAK BERLAKU | | |
| 8.9 ★ | Masuk sebagai kasir, lalu sebagai dokter | Tidak ada menu Surat pesanan | | |
| 8.10 | Di aplikasi Android, catat surat manual dan pilih fotonya dari galeri | Foto terunggah, dan formulirnya nyaman diisi | | |

## Persetujuan

Butir konfirmasi pemilik ada di bagian akhir `docs/DECISIONS.md`, dan risiko yang tersisa di `docs/ACCEPTANCE.md`. Jawab semua butir dan baca risikonya sebelum menandatangani.

| Peran | Nama | Tanggal | Setuju dipakai dengan data asli (ya/tidak) | Tanda tangan |
| :-- | :-- | :-- | :-- | :-- |
| Pemilik apotek | | | | |
| Apoteker penanggung jawab (template dokumen, surat pesanan, dan alur resep) | | | | |
| Perwakilan dokter | | | | |
| Perwakilan kasir | | | | |
