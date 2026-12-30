# UAT Online Terakhir, Rilis 1.0.0

Diisi pemilik apotek, apoteker penanggung jawab (APJ), dokter, dan kasir lewat aplikasi Windows, aplikasi Android, dan web yang tersambung ke **VPS**, sebelum dipakai dengan data asli. Servernya masih staging: semua datanya fiktif. Jangan memasukkan nama atau data pasien asli.

**Cara mengisi kolom Hasil:** ganti tulisannya dengan **PASS** atau **FAIL** setelah langkahnya benar-benar dijalankan. `PENDING OWNER` berarti belum dijalankan. `PENDING APJ` berarti butuh penilaian apoteker penanggung jawab. Butir bertanda **★** wajib PASS sebelum production.

Kerjakan berurutan, karena data satu langkah dipakai lagi di langkah berikutnya. Cara memakai setiap halaman ada di [PANDUAN-PENGGUNA.md](PANDUAN-PENGGUNA.md). Uji di Wi-Fi sendiri, tanpa VPS, ada di [UAT-ANDROID.md](UAT-ANDROID.md).

| Data uji | Isi |
| :-- | :-- |
| Rilis | |
| Commit, dari `manifest.json` | |
| Alamat | |
| Tanggal | |
| Komputer dan versi Windows | |
| Ponsel dan versi Android | |
| Printer struk dan printer A4 | |

## Persiapan

- [ ] `https://DOMAIN-ANDA/health/ready` menjawab `ready`, dan kunci HTTPS tampil di browser.
- [ ] Checksum installer dan APK cocok dengan `SHA256SUMS`.
- [ ] Data contoh sudah diisi pengelola, dan kata sandi kelima akun uji sudah dibagikan.
- [ ] Printer struk dan printer A4 terpasang di komputer kasir.

Harga di data contoh: Amlodipine 5 mg Rp700 per tablet, Cetirizine 10 mg Rp700 per tablet, dan biaya konsultasi Rp25.000.

## 1. Masuk dan hak akses

| No | Langkah | Hasil yang diharapkan | Hasil | Catatan |
| :-- | :-- | :-- | :-- | :-- |
| 1.1 ★ | Masuk dengan kata sandi salah, lalu yang benar, untuk keempat peran: `admin.demo`, `apoteker.demo`, `kasir.demo`, `dokter.demo` | Yang salah ditolak dengan pesan. Yang benar membuka halaman Resep | PENDING OWNER | |
| 1.2 ★ | Sebagai kasir, perhatikan menu, lalu buka **Obat** dan salah satu obat | Tidak ada menu Pembelian. Harga beli, markup, dan laba tidak tampil di mana pun | PENDING OWNER | |
| 1.3 ★ | Sebagai dokter, buka semua menu | Tidak ada harga beli, margin, laba, menu Pembelian, atau resep milik `dokter2.demo` | PENDING OWNER | |
| 1.4 | Sebagai admin, **Pengaturan → Pengguna**: buat akun baru, lalu masuk dengan kata sandi sementaranya | Diminta membuat kata sandi baru | PENDING OWNER | |
| 1.5 ★ | Nonaktifkan akun itu saat masih dipakai di perangkat lain | Perangkat lain langsung kehilangan akses | PENDING OWNER | |
| 1.6 ★ | Pengelola: jalankan tiga perintah di bawah tabel ini dari komputer di luar server | Yang pertama dijawab 401, yang kedua berpindah ke HTTPS, dan yang ketiga gagal tersambung | PENDING OWNER | |

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://DOMAIN-ANDA/api/v1/patients
curl -sI http://DOMAIN-ANDA | grep -i '^location'
nc -zv -w 5 DOMAIN-ANDA 5432
```

## 2. Obat dan pasien

| No | Langkah | Hasil yang diharapkan | Hasil | Catatan |
| :-- | :-- | :-- | :-- | :-- |
| 2.1 ★ | Sebagai kasir, **Pasien → Pasien baru** dengan nama karangan dan No. RM dikosongkan | Pasien tersimpan dengan No. RM otomatis, dan bisa dicari dengan nama atau No. RM | PENDING OWNER | |
| 2.2 | Sebagai apoteker, ubah nomor telepon pasien itu | Perubahan tersimpan dan tampil di perangkat lain setelah dimuat ulang | PENDING OWNER | |
| 2.3 ★ | Sebagai apoteker, **Obat → Obat baru** dengan satuan stok dan golongan surat pesanan. Buka obatnya, tekan **Atur konversi**, isi 1 Box = 100 | Tidak bisa disimpan tanpa golongan. Setelah tersimpan, obatnya bisa dicari dan satuan Box bisa dipilih di surat pesanan | PENDING OWNER | |
| 2.4 ★ | **Atur harga** dengan markup persen, lalu dengan markup rupiah | Harga jual dan laba per satuan cocok dengan hitungan tangan | PENDING OWNER | |
| 2.5 | Arsipkan satu obat yang stoknya habis, lalu coba satu obat yang masih punya stok | Obat yang habis hilang dari pencarian dan riwayatnya tetap ada. Obat yang masih punya stok ditolak | PENDING OWNER | |
| 2.6 | **Obat → Aturan pakai**: tambahkan satu aturan | Aturan itu muncul sebagai pilihan saat dokter menulis resep | PENDING OWNER | |

## 3. Resep oleh dokter (`dokter.demo`)

| No | Langkah | Hasil yang diharapkan | Hasil | Catatan |
| :-- | :-- | :-- | :-- | :-- |
| 3.1 ★ | **Resep → Resep baru** untuk pasien dari 2.1. Isi dua obat: Amlodipine 5 mg sebanyak 10, dan Cetirizine 10 mg sebanyak 10. Tanggal resep dua hari lalu | Tanggal resep sesuai isian. Waktu pencatatannya tetap waktu sekarang | PENDING OWNER | |
| 3.2 | Simpan satu resep lain sebagai draf | Kasir belum bisa melihat resep itu | PENDING OWNER | |
| 3.3 ★ | Buka **Surat resep** dan cetak di kertas A4 | Kop, isi, dan tanda tangan rapi dalam satu dokumen. Bentuknya disetujui apoteker | PENDING APJ | |

## 4. Penyerahan, pembayaran, dan struk (`kasir.demo`)

| No | Langkah | Hasil yang diharapkan | Hasil | Catatan |
| :-- | :-- | :-- | :-- | :-- |
| 4.1 ★ | Buka resep dari 3.1. Serahkan 4 Amlodipine saja, bayar tunai Rp30.000 | Obat Rp2.800, konsultasi Rp25.000, total Rp27.800, kembalian Rp2.200. Sisa Amlodipine 6 | PENDING OWNER | |
| 4.2 ★ | Serahkan semua sisanya dengan **Isi semua sisa**, bayar dengan tunai dan QRIS sekaligus | Biaya konsultasi **tidak** ditagih lagi. Totalnya Rp11.200. Resep selesai dan hilang dari daftar Aktif | PENDING OWNER | |
| 4.3 ★ | Sesudah pembayaran, periksa Salinan resep, lalu tekan **Struk** | Jumlah yang diserahkan benar. Struk memuat nomor, tiap obat, total, dan kembalian, tanpa harga beli atau laba | PENDING APJ | |
| 4.4 ★ | Cetak struk ke printer kasir (58 atau 80 mm) | Lebar pas, tidak terpotong, dan terbaca | PENDING OWNER | |
| 4.5 | Coba serahkan melebihi sisa atau melebihi stok pada resep lain | Ditolak, dan tidak ada transaksi tercatat | PENDING OWNER | |
| 4.6 ★ | **Histori**: cari transaksi 4.1 dan cetak ulang struknya | Struknya sama dan bertanda cetak ulang | PENDING OWNER | |
| 4.7 ★ | Sebagai admin, buka transaksi 4.2 di Histori, tekan **Batalkan transaksi**, dan isi alasannya | Stok dan sisa resep kembali. Struk lamanya bertanda batal | PENDING OWNER | |
| 4.8 ★ | Sebagai apoteker, ubah harga Amlodipine, lalu buka struk 4.1 | Struk lama tidak berubah | PENDING OWNER | |

## 5. Surat pesanan dan barang datang (`apoteker.demo`)

| No | Langkah | Hasil yang diharapkan | Hasil | Catatan |
| :-- | :-- | :-- | :-- | :-- |
| 5.1 ★ | **Pembelian → Surat pesanan → Format surat.** Bandingkan keempat contoh dengan surat yang biasa dipakai | Judul, kolom, susunan, identitas apotek, dan SIPA benar. Semuanya bertanda SAMPLE | PENDING APJ | |
| 5.2 ★ | Buat surat digital Reguler berisi dua obat, lalu **Simpan draf** dan buka **Lihat surat** | Suratnya bertanda DRAFT | PENDING OWNER | |
| 5.3 ★ | Tekan **Tandai sudah dipesan → Sahkan dan tandai dipesan** | Surat bernomor SP-REG, isinya terkunci, PDF-nya bertanda SAMPLE, dan tempat tanda tangannya kosong. Stok belum berubah | PENDING OWNER | |
| 5.4 ★ | Ulangi untuk Psikotropika, OOT, dan Prekursor | Hanya obat segolongan yang bisa dipilih. Zat aktif, bentuk, dan kekuatannya tercetak | PENDING APJ | |
| 5.5 ★ | Cetak keempat jenis surat di kertas A4 | Tidak terpotong. Tempat tanda tangan dan stempel cukup | PENDING APJ | |
| 5.6 ★ | **Catat surat manual**, unggah foto suratnya, lalu tandai sudah dipesan | Foto yang dibuka lagi sama dengan aslinya. Stok belum berubah | PENDING OWNER | |
| 5.7 ★ | Di surat 5.3, tekan **Catat barang datang**. Kurangi jumlahnya, isi nomor faktur, harga, batch, dan kedaluwarsa, lalu **Simpan draf** | Tidak bisa disimpan tanpa tanggal kedaluwarsa. Stok belum berubah selama masih draf | PENDING OWNER | |
| 5.8 ★ | **Posting ke stok** | Stok bertambah sebanyak barang yang datang. Surat menjadi Diterima sebagian dengan sisa yang benar | PENDING OWNER | |
| 5.9 ★ | Catat sisanya sebagai kiriman kedua, lalu posting | Surat menjadi Diterima lengkap. Stok hanya bertambah sebanyak kiriman kedua | PENDING OWNER | |
| 5.10 | **Revisi** surat Psikotropika dari 5.4, lalu buka surat lamanya | Alasan wajib diisi. Surat lama masih bisa dibuka dan bertanda TIDAK BERLAKU | PENDING OWNER | |
| 5.11 ★ | Masuk sebagai kasir, lalu sebagai dokter | Tidak ada menu Surat pesanan | PENDING OWNER | |

## 6. Windows, Android, dan sambungan putus

| No | Langkah | Hasil yang diharapkan | Hasil | Catatan |
| :-- | :-- | :-- | :-- | :-- |
| 6.1 ★ | Pasang installer Windows dan APK dari rilis yang sama, setelah checksum-nya cocok | Keduanya terbuka dan bisa masuk tanpa mengisi alamat server | PENDING OWNER | |
| 6.2 ★ | Tulis resep di Windows, lalu serahkan dan bayar di Android. Ulangi sebaliknya | Resep, transaksi, dan stoknya sama di kedua aplikasi dan di web | PENDING OWNER | |
| 6.3 ★ | Dua perangkat membuka resep yang sama dan menyerahkan sisanya hampir bersamaan | Hanya satu yang berhasil. Yang lain diminta memuat ulang | PENDING OWNER | |
| 6.4 ★ | Di ponsel, tekan **Selesaikan**, lalu langsung nyalakan mode pesawat. Matikan lagi, dan tekan **Coba lagi** bila diminta | Di Histori hanya ada satu transaksi, dan stok berkurang sekali | PENDING OWNER | |
| 6.5 ★ | Putuskan internet komputer kasir, lalu coba membayar | Muncul "Server tidak terjangkau, mode baca saja" dan pembayaran tidak bisa dijalankan. Setelah tersambung, aplikasi pulih sendiri | PENDING OWNER | |
| 6.6 | Di ponsel, buka struk dan tekan **PDF** | Berkas tersimpan dan bisa dibagikan atau dicetak dari aplikasi lain | PENDING OWNER | |
| 6.7 | Di ponsel, tekan tombol Kembali saat dialog terbuka, lalu isi formulir dengan papan ketik | Dialog tertutup dan aplikasi tidak keluar. Kolom yang diisi tetap terlihat | PENDING OWNER | |
| 6.8 | Tutup kedua aplikasi, buka lagi, lalu **Keluar** | Tetap masuk setelah dibuka lagi. Setelah Keluar, kembali ke halaman Masuk | PENDING OWNER | |

## 7. Laporan dan pengaturan (`admin.demo`)

| No | Langkah | Hasil yang diharapkan | Hasil | Catatan |
| :-- | :-- | :-- | :-- | :-- |
| 7.1 ★ | **Laporan → Penjualan** hari ini, bandingkan dengan transaksi yang dibuat saat uji | Jumlah dan totalnya sama | PENDING OWNER | |
| 7.2 ★ | **Laporan → Laba** untuk hari yang sama | Omzet, harga pokok, dan laba cocok dengan hitungan tangan satu atau dua transaksi | PENDING OWNER | |
| 7.3 | Ekspor ke PDF, Excel, dan CSV, lalu buka berkasnya | Terbaca, kolomnya rapi, dan totalnya sama dengan layar | PENDING OWNER | |
| 7.4 ★ | **Pengaturan → Apotek**: ubah biaya konsultasi dan lebar kertas | Tampil benar di resep dan struk berikutnya | PENDING OWNER | |
| 7.5 | **Pengaturan → Jejak audit** | Perubahan harga, pembatalan, pengesahan surat, dan perubahan pengguna dari uji ini tercatat | PENDING OWNER | |
| 7.6 | Sebagai apoteker, **Obat → Penyesuaian**: buat koreksi stok opname | Alasan wajib diisi. Stok baru berubah setelah **Terapkan ke stok** ditekan | PENDING OWNER | |

## 8. Backup dan restore (`admin.demo`, pengelola, dan pemegang private key)

| No | Langkah | Hasil yang diharapkan | Hasil | Catatan |
| :-- | :-- | :-- | :-- | :-- |
| 8.1 ★ | **Pengaturan → Backup → Backup sekarang** | Status Berhasil dan berkasnya bisa diunduh | PENDING OWNER | |
| 8.2 ★ | Pulihkan berkas itu ke database uji di komputer lain (`docs/BACKUP-RESTORE.md` bagian 4) | Laporan menyatakan BERHASIL | PENDING OWNER | |
| 8.3 ★ | Buka lokasi salinan di luar server, misalnya folder Google Drive | Berkas hari itu ada. Aplikasi mencatatnya sudah tersalin | PENDING OWNER | |
| 8.4 ★ | Tunjukkan dua tempat penyimpanan private key backup dan kunci Android | Keduanya bisa dibuka oleh pemilik apotek | PENDING OWNER | |
| 8.5 ★ | Pengelola menyalakan ulang server | Aplikasi tersambung lagi tanpa perintah apa pun, dan datanya utuh | PENDING OWNER | |
| 8.6 | **Catat uji restore** dan pilih laporan dari 8.2 | Peringatan uji restore hilang | PENDING OWNER | |

## Hasil dan persetujuan

| | Jumlah | Nomor langkah |
| :-- | :-- | :-- |
| PASS | | |
| FAIL | | |
| PENDING OWNER | | |
| PENDING APJ | | |

Untuk setiap FAIL, catat jam kejadian, akun, perangkat, dan pesan yang tampil. Setelah diperbaiki, rilis baru diuji ulang.

Keputusan yang ditunggu ada di bagian akhir [DECISIONS.md](DECISIONS.md) dan bagian 4 [PROCUREMENT-01.md](PROCUREMENT-01.md), dan risikonya di [ACCEPTANCE.md](ACCEPTANCE.md). Jawab dan baca semuanya sebelum menandatangani.

| Peran | Nama | Tanggal | Setuju dipakai dengan data asli (ya/tidak) | Tanda tangan |
| :-- | :-- | :-- | :-- | :-- |
| Pemilik apotek | | | | |
| Apoteker penanggung jawab (dokumen, surat pesanan, dan alur resep) | | | | |
| Perwakilan dokter | | | | |
| Perwakilan kasir | | | | |
