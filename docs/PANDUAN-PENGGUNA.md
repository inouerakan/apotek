# Panduan Pengguna Mandala Medika

Untuk kasir, dokter, apoteker, dan admin apotek. Baca bagian 1, lalu bagian untuk peran Anda. Semua gambar memakai data fiktif.

| Bagian | Untuk |
| :-- | :-- |
| [1. Memulai](#1-memulai) | Semua |
| [2. Kasir](#2-kasir) | Kasir, apoteker, admin |
| [3. Dokter](#3-dokter) | Dokter |
| [4. Apoteker](#4-apoteker) | Apoteker, admin |
| [5. Admin](#5-admin) | Admin |
| [6. Bila ada masalah](#6-bila-ada-masalah) | Semua |

## 1. Memulai

### Masuk

1. Buka aplikasi **Mandala Medika**.
2. Isi username dan kata sandi dari admin, lalu tekan **Masuk**.
3. Bila kata sandinya sementara, aplikasi langsung meminta Anda membuat yang baru, paling sedikit 10 karakter.

Setelah lima kali salah, tunggu 15 menit. Bila lupa kata sandi, minta admin membuatkan kata sandi sementara.

> Satu orang satu akun. Nama Anda tercetak di struk dan tercatat di setiap transaksi, jadi jangan meminjamkan akun.

### Menu

Di ponsel, empat menu utama ada di bawah dan sisanya di **Lainnya**. Di komputer, semua menu ada di bagian atas. Menu yang tampil mengikuti peran:

| Menu | Kasir | Dokter | Apoteker | Admin |
| :-- | :-- | :-- | :-- | :-- |
| Resep | Menyerahkan dan menagih | Menulis resep sendiri | Semua resep, bisa memberi diskon | Semua resep, bisa memberi diskon |
| Pasien | Melihat, menambah | Melihat | Mengelola | Mengelola |
| Obat | Stok, harga jual, aturan pakai | Ketersediaan, aturan pakai | Obat, harga, stok, aturan pakai | Obat, harga, stok, aturan pakai |
| Pembelian | | | Faktur, surat pesanan, supplier | Sama, dan membatalkan faktur |
| Histori | Melihat, mencetak ulang | | Melihat, mencetak ulang | Sama, dan membatalkan transaksi |
| Ringkasan | Penjualan sendiri hari ini | Resep sendiri | Penjualan, resep, stok | Sama, dan laba |
| Laporan | Penjualan sendiri | Resep sendiri | Penjualan, resep, stok | Sama, dan laba |
| Pengaturan | Akun sendiri | Akun sendiri | Akun, dokter, jejak audit | Semua |

Ini hak akses bawaan. Admin bisa mengubahnya di **Pengaturan → Hak akses**.

| Halaman Masuk | Menu Lainnya di ponsel | Saat sambungan putus |
| :-: | :-: | :-: |
| ![Halaman Masuk](panduan/masuk.png) | ![Menu Lainnya](panduan/lainnya.png) | ![Peringatan mode baca saja](panduan/putus.png) |

### Tanda sambungan

Titik hijau di kanan atas berarti tersambung ke server. Tekan titik itu untuk memuat data terbaru.

Bila muncul **Server tidak terjangkau, mode baca saja**, data terakhir masih bisa dilihat, tetapi transaksi dan perubahan tidak bisa disimpan. Aplikasi pulih sendiri begitu sambungan kembali.

### Keluar dan kata sandi

- **Keluar:** di ponsel tekan **Lainnya → Keluar**. Di komputer tekan inisial nama Anda di kanan atas, lalu **Keluar**.
- **Ganti kata sandi:** **Pengaturan → Akun**.
- **Ponsel hilang:** masuk dari perangkat lain, tekan **Pengaturan → Akun → Keluar dari semua perangkat**, lalu ganti kata sandi.

## 2. Kasir

### Menyerahkan obat dan menerima pembayaran

1. Buka **Resep**, cari nama pasien, No. RM, atau nomor resep, lalu buka resepnya.
2. Cocokkan nama pasien dan No. RM. Isi jumlah yang diserahkan, atau tekan **Isi semua sisa**.
3. Tekan **Bayar dan serahkan**, pilih cara bayar, lalu isi uang yang diterima. **Uang pas** mengisinya sebesar tagihan.
4. Tekan **Selesaikan**. Stok langsung berkurang, dan **Salinan resep** tampil.
5. Tekan **Struk**, lalu **Cetak**. Di aplikasi Android simpan **PDF**-nya, lalu cetak atau kirim dari aplikasi lain.

Obat boleh diambil sebagian. Sisanya diserahkan lain hari dari resep yang sama. Biaya konsultasi ditagih sekali, pada penyerahan pertama.

Bila pelanggan membayar dengan dua cara, misalnya tunai dan QRIS, tekan **Bagi pembayaran**.

> Untuk QRIS, transfer, dan debit, aplikasi hanya mencatat. Pastikan uangnya sudah masuk sebelum menekan **Selesaikan**.

| Penyerahan resep | Pembayaran | Struk |
| :-: | :-: | :-: |
| ![Penyerahan resep](panduan/serah.png) | ![Dialog pembayaran](panduan/bayar.png) | ![Struk](panduan/struk.png) |

Penjualan tanpa resep belum tersedia di versi ini.

### Pasien baru

Buka **Pasien → Pasien baru** dan isi nama lengkapnya. Kolom lain boleh kosong. No. RM yang dikosongkan dibuat otomatis.

### Mencari transaksi lama

Buka **Histori**, lalu cari nomor struk, nama pasien, atau obatnya. Dari sana struk bisa dicetak ulang.

Bila transaksi salah, minta admin membatalkannya, lalu buat transaksi baru. Kasir tidak bisa membatalkan transaksi yang sudah selesai.

## 3. Dokter

### Menulis resep

1. Buka **Resep**, lalu tekan **Resep baru** (tombol **+** di kanan atas ponsel).
2. Pilih pasiennya dengan nama atau No. RM. Pasien baru didaftarkan oleh kasir atau apoteker.
3. Isi tanggal resep. Tanggal yang sudah lewat boleh dipakai; waktu pencatatannya tetap waktu sekarang.
4. Pilih obat, lalu isi jumlah dan aturan pakainya. Pilih aturan dari daftar, atau ketik yang baru lalu tekan **Tambah aturan pakai**. Tekan **Tambah obat** untuk obat berikutnya.
5. Tekan **Simpan resep**. Resepnya langsung terlihat di kasir.

**Simpan sebagai draf** menyimpan resep yang belum selesai. Kasir belum bisa menyerahkannya sampai Anda membukanya lagi lewat **Ubah** dan menekan **Simpan resep**.

| Resep baru | Resep tersimpan |
| :-: | :-: |
| ![Formulir resep](panduan/resep-baru.png) | ![Detail resep](panduan/resep-tersimpan.png) |

### Mengubah, membatalkan, dan mencetak

- **Ubah** tersedia selama resepnya belum selesai.
- **Batalkan** hanya tersedia selama belum ada obat yang diserahkan.
- **Surat resep** menampilkan suratnya untuk dicetak atau disimpan sebagai PDF.

## 4. Apoteker

### Menambah obat

1. Buka **Obat → Obat baru**. Isi nama dan satuan stoknya, yaitu satuan terkecil yang dijual, misalnya Tablet. Satuan ini tidak bisa diganti setelah dipakai transaksi. Pilih juga **Golongan surat pesanan** menurut kemasannya. Untuk Psikotropika, OOT, dan Prekursor, isi zat aktif dan bentuk sediaannya.
2. Buka obat itu dan tekan **Atur konversi** bila membelinya dalam satuan lain, misalnya 1 Box = 100 Tablet.
3. Tekan **Atur harga**, lalu isi harga beli dan markup dalam persen atau rupiah. Harga jual dan labanya langsung terlihat. Obat tanpa harga jual tidak bisa dijual.

Daftar aturan pakai yang bisa dipilih dokter ada di **Obat → Aturan pakai**. Aturan yang dihapus dari daftar tidak mengubah resep yang sudah ditulis.

### Memesan obat dengan surat pesanan

1. Buka **Pembelian → Surat pesanan → Buat surat**. Isi jenis, PBF, dan obatnya, lalu **Simpan draf**.
2. Periksa isinya lewat **Lihat surat**.
3. Tekan **Tandai sudah dipesan → Sahkan dan tandai dipesan**. Surat disahkan atas nama Anda dan isinya terkunci.
4. Cetak, tanda tangani, stempel, lalu kirim ke PBF.

**Surat yang ditulis tangan:** tekan **Catat surat manual**, salin isinya, lalu **Unggah** foto atau PDF-nya, paling besar 8 MB. Di ponsel, potret dulu suratnya dengan aplikasi Kamera, lalu pilih fotonya. Setelah surat dikirim, tekan **Tandai sudah dipesan**.

> Suratnya bertanda **SAMPLE** dan belum boleh dikirim ke PBF sampai apoteker penanggung jawab menyatakan format dan identitasnya benar. Panduan lengkapnya ada di [PROCUREMENT-01.md](PROCUREMENT-01.md).

### Barang datang dari supplier

1. Buka surat pesanannya dan tekan **Catat barang datang**, atau buka **Pembelian → Faktur baru** dan pilih suratnya. Setiap faktur harus berasal dari surat pesanan yang sudah dipesan.
2. Isi nomor dan tanggal faktur. Untuk tiap obat, betulkan jumlahnya menurut barang yang datang, lalu isi harga, nomor batch, dan tanggal kedaluwarsa.
3. Tekan **Simpan draf**. Stok belum berubah.
4. Cocokkan dengan faktur kertas, lalu tekan **Posting ke stok**. Setelah itu faktur tidak bisa diubah; bila salah, minta admin membatalkannya.

Bila barangnya datang bertahap, ulangi dari surat yang sama. Sisa pesanannya berkurang sendiri.

| Atur harga | Pengesahan surat pesanan | Draf faktur |
| :-: | :-: | :-: |
| ![Atur harga jual](panduan/harga.png) | ![Dialog pengesahan surat pesanan](panduan/surat-pesanan.png) | ![Draf faktur](panduan/faktur.png) |

### Memeriksa stok

- **Obat → Batch** menampilkan sisa dan kedaluwarsa tiap batch. Penjualan otomatis mengambil batch yang paling dekat kedaluwarsa, dan batch kedaluwarsa tidak bisa dijual.
- **Obat → Mutasi stok** menampilkan setiap barang masuk dan keluar.
- **Obat → Penyesuaian** dipakai setelah stok opname. Tekan **Penyesuaian baru**, isi alasan dan hasil hitungnya, lalu **Simpan draf**. Stok baru berubah setelah **Terapkan ke stok** ditekan.

## 5. Admin

### Pengguna

- **Pegawai baru:** **Pengaturan → Pengguna → Pengguna baru**, isi username, nama, dan perannya. Kata sandi sementaranya hanya tampil sekali. Salin dan berikan langsung kepada orangnya.
- **Dokter:** setelah akunnya dibuat, buka tab **Dokter** dan pilih akun itu di data dokternya. Tanpa ini dokter tidak bisa menulis resep.
- **Lupa kata sandi:** buka namanya, lalu tekan **Kata sandi sementara**.
- **Pegawai berhenti:** buka namanya, lalu tekan **Nonaktifkan**. Ia langsung keluar dari semua perangkat, dan riwayatnya tetap tersimpan.

### Membatalkan transaksi

1. Kembalikan uang pelanggan.
2. Buka **Histori**, pilih transaksinya, lalu tekan **Batalkan transaksi** dan isi alasannya.

Stok dan sisa resep kembali seperti semula. Struk lama tetap tersimpan dengan tanda dibatalkan. Pembatalan berlaku untuk seluruh transaksi, bukan sebagian obat.

| Pengguna baru | Batalkan transaksi | Ekspor laporan |
| :-: | :-: | :-: |
| ![Formulir pengguna baru](panduan/pengguna.png) | ![Dialog pembatalan](panduan/batal.png) | ![Dialog ekspor](panduan/ekspor.png) |

### Laporan

Buka **Laporan**, pilih jenis dan periodenya. Tekan **Ekspor** untuk membuat berkas Excel, PDF, atau CSV. Di komputer, tombolnya ada di deretan sebelah kiri dengan nama **Ekspor data**. Laba dihitung dari harga pokok saat obat terjual, tanpa biaya konsultasi.

### Data apotek

**Pengaturan → Apotek** berisi identitas yang tercetak di semua dokumen, biaya konsultasi, dan lebar kertas struk. Biaya konsultasi yang baru berlaku untuk resep berikutnya. Struk lama yang dicetak ulang memakai identitas terbaru, tetapi obat, harga, dan totalnya tetap.

### Backup

Seminggu sekali, buka **Pengaturan → Backup**. Pastikan backup terakhirnya baru dan tidak ada peringatan. **Backup sekarang** membuat satu saat itu juga. Berkasnya hanya bisa dibuka dengan kunci pemulihan milik pemilik apotek, lihat [BACKUP-RESTORE.md](BACKUP-RESTORE.md).

## 6. Bila ada masalah

| Gejala | Yang dilakukan |
| :-- | :-- |
| "Server tidak terjangkau" | Periksa internet atau Wi-Fi, lalu tekan **Coba sekarang** |
| Sambungan putus saat menekan **Selesaikan** | Tekan **Coba lagi**. Transaksinya tidak tercatat dua kali. Bila aplikasi terlanjur tertutup, cari dulu di **Histori** sebelum mengulang |
| Struk tidak tercetak | Cetak ulang dari **Histori**. Jangan mengulang transaksinya |
| "Stok habis", padahal obatnya ada di rak | Faktur pembeliannya mungkin belum diposting, atau batch-nya kedaluwarsa. Beri tahu apoteker |
| "Harga jual belum diatur" | Apoteker mengisi **Atur harga** di obat itu |
| Resep tidak ada di daftar kasir | Resepnya masih draf, sudah selesai, atau sudah lewat masa berlakunya. Tanyakan ke dokter atau apoteker |
| "Ditulis manual dan belum terhubung ke master obat" | Apoteker membuka resepnya, menekan **Ubah**, lalu memilih obat yang benar dari daftar |
| "Data baru saja diperbarui dari perangkat lain" | Orang lain mengubah data yang sama. Muat ulang, periksa isinya, lalu ulangi |
| "Akun Anda belum terhubung ke profil dokter" | Admin memilih akun itu di **Pengaturan → Dokter** |
| Obat tidak bisa dipilih di faktur | Faktur baru hanya memuat obat dari surat pesanan yang sudah dipesan. Buat dan tandai suratnya dulu |
| Lampiran ditolak | Pakai JPG, PNG, atau PDF tanpa kata sandi, paling besar 8 MB. Foto yang terlalu besar bisa diambil ulang dengan resolusi lebih kecil |

Bila masih bermasalah, catat jam kejadian, nama akun, dan pesan yang tampil, lalu hubungi pengelola aplikasi. Jangan mengirim foto layar yang memuat data pasien.
