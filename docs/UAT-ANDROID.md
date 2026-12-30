# UAT di Ponsel Android

Mencoba aplikasi di ponsel sungguhan, dengan server dan PostgreSQL di laptop, lewat Wi-Fi yang sama. Tidak butuh VPS atau internet.

Ini latihan sebelum VPS siap. Keputusan rilis memakai [UAT-CHECKLIST.md](UAT-CHECKLIST.md), dengan aplikasi resmi dan server online.

> Pakai data fiktif saja. Sambungannya HTTP tanpa enkripsi, jadi gunakan Wi-Fi sendiri, bukan Wi-Fi umum.

## 1. Nyalakan server di laptop

Butuh Node.js 24 dan PostgreSQL 17 (dicari di `C:\Program Files\PostgreSQL\17\bin`, atau di folder yang ditulis di `PG_BIN_DIR`). Pertama kali saja: `npm ci`, lalu `npm run server:install`.

```bash
npm run uat -- firewall     # sekali untuk tiap Wi-Fi; setujui permintaan izin administrator
npm run uat                 # biarkan jendelanya terbuka; Ctrl+C mematikan
```

Layar menampilkan **alamat laptop**, alamat unduhan APK, dan **kata sandi** akun uji. Kata sandinya dibuat acak di laptop Anda.

| Perintah lain | Gunanya |
| :-- | :-- |
| `npm run uat -- reset` | Menyalakan server dengan data dikembalikan seperti awal. Perlu juga setelah berpindah ke branch yang lebih lama |
| `npm run uat -- firewall hapus` | Mencabut aturan firewall setelah UAT selesai |

## 2. Pasang APK

APK-nya ada di `server/var/uat/mandala-medika-uat.apk`. Bila belum ada, unduh dari GitHub: tab **Actions** → **APK UAT Android** → jalankan yang terakhir berhasil → bagian **Artifacts** → `mandala-medika-uat`. Unduhannya butuh login GitHub dan tersedia selama 30 hari. Ekstrak ZIP-nya ke folder tadi.

**Cara A, dari browser ponsel**

1. Sambungkan ponsel ke Wi-Fi yang sama dengan laptop. Bila versi UAT sebelumnya masih terpasang, copot dulu.
2. Buka `http://<alamat laptop>:8081/apk` di Chrome. Bila muncul "File tidak dapat didownload dengan aman", tekan **Tetap Download**.
3. Setelah terunduh, tekan **Buka**. Saat ponsel berkata Chrome belum boleh memasang aplikasi, tekan **Setelan**, nyalakan **Izinkan dari sumber ini**, lalu tekan **Instal**. Bila Play Protect bertanya, pilih tetap memasang.

Nama tombolnya bisa sedikit berbeda menurut merek ponsel.

Bila unduhannya gagal, salin APK ke ponsel lewat kabel USB atau Google Drive, lalu buka dari aplikasi pengelola file.

**Cara B, lewat kabel USB**, bila cara A ditolak ponsel. Nyalakan **Opsi pengembang → Proses debug USB**, sambungkan kabel, lalu jalankan `adb install -r server/var/uat/mandala-medika-uat.apk`. `adb` ada di [Platform Tools](https://developer.android.com/tools/releases/platform-tools) dari Google.

Aplikasinya bernama **Mandala Medika UAT** dan terpasang terpisah dari aplikasi resmi. Butuh Android 7 ke atas.

> Google sedang mewajibkan verifikasi pengembang, termasuk di Indonesia. Per Desember 2026 aturan itu [belum berlaku untuk APK yang dipasang langsung](https://developer.android.com/developer-verification/guides/faq), tetapi [diperluas mulai Januari 2027](https://developer.android.com/blog/posts/android-developer-verification-2027.md.txt). Pemasangan lewat `adb` (cara B) tidak terkena aturan itu.

### Versi Windows

Di laptop yang sama dengan server, pasang `mandala-medika-uat-setup.exe` dari run **Installer UAT Windows** di tab Actions (artifact `mandala-medika-uat-windows`). Aplikasinya bernama **Mandala Medika UAT** dan terpasang berdampingan dengan aplikasi resmi. Buka, isi alamat laptop di layar **Alamat server UAT** seperti di ponsel, lalu masuk dengan akun yang sama.

Langkah 2, 3, 4 sampai 7, 9, dan 15 sampai 19 juga dijalankan di aplikasi Windows. Langkah 1, 8, 10 sampai 14 khusus ponsel. Hasilnya dicatat di kolom Ponsel dengan tambahan "Windows" di catatannya.

## 3. Sambungkan dan masuk

1. Buka aplikasi. Di Android 17 ke atas, tekan **Izinkan** saat diminta akses ke perangkat di sekitar.
2. Isi **Alamat laptop** seperti yang tampil di layar laptop, lalu tekan **Sambungkan**.
3. Masuk dengan salah satu akun. Kata sandinya sama untuk semua. Setelah lima kali salah, tunggu 15 menit.

| Akun | Peran |
| :-- | :-- |
| `admin.demo` | Admin |
| `apoteker.demo` | Apoteker |
| `kasir.demo` | Kasir |
| `dokter.demo` | Dokter |

Untuk desktop, buka `http://<alamat laptop>:8081` di browser laptop. Datanya sama.

Cara memakai setiap halaman ada di [PANDUAN-PENGGUNA.md](PANDUAN-PENGGUNA.md).

## 4. Yang diuji

Ikuti urutannya, karena data dari satu langkah dipakai lagi di langkah berikutnya. Semua langkah di ponsel, kecuali yang tertulis "di laptop", yaitu lewat browser laptop.

Kolom **Ponsel** diisi pemilik: ganti **PENDING OWNER UAT** dengan L (lulus) atau G (gagal) beserta catatannya. Butir bertanda **★** adalah kriteria penerimaan dan wajib lulus. Kolom **Emulator** adalah hasil tes otomatis pada APK yang sama di Android 17 dan 14, dengan pustaka x86_64 dan ARM64.

### A. Memasang dan masuk

| No | Langkah | Hasil yang diharapkan | Emulator | Ponsel |
| :-- | :-- | :-- | :-- | :-- |
| 1 ★ | Pasang APK dari browser ponsel | Ikon Mandala Medika UAT muncul dan aplikasinya terbuka | Lulus, diunduh dan dipasang lewat Chrome | PENDING OWNER UAT |
| 2 ★ | Isi alamat laptop, lalu masuk dengan keempat akun bergantian | Tulisan "Server: (alamat)" tampil, dan setiap akun membuka halamannya | Lulus | PENDING OWNER UAT |
| 3 ★ | Sebagai kasir, buka **Obat** dan **Pasien** | 33 obat dan 28 pasien | Lulus sebagai dokter; jumlahnya dicocokkan lewat API | PENDING OWNER UAT |

### B. Dari resep sampai struk

| No | Langkah | Hasil yang diharapkan | Emulator | Ponsel |
| :-- | :-- | :-- | :-- | :-- |
| 4 ★ | Di laptop sebagai admin, tambahkan pasien baru dengan nama karangan | Pasien itu bisa dicari di ponsel | Lulus | PENDING OWNER UAT |
| 5 ★ | Sebagai dokter, **Resep → Resep baru** untuk pasien tadi: Cetirizine 10 mg, jumlah 10 | Resep tersimpan dan mendapat nomor RX | Lulus | PENDING OWNER UAT |
| 6 ★ | Masih sebagai dokter, buka semua menu | Tidak ada harga beli, markup, atau laba | Lulus | PENDING OWNER UAT |
| 7 ★ | Sebagai kasir, buka resep itu, **Isi semua sisa → Bayar dan serahkan → Uang pas → Selesaikan**, lalu tekan **Struk** | Salinan resep tampil, lalu struknya: obat Rp7.000, konsultasi Rp25.000, total Rp32.000 | Lulus | PENDING OWNER UAT |
| 8 | Di layar struk, tekan **PDF → Simpan**, lalu buka berkasnya dari folder Download | Isinya sama dengan di layar | Lulus | PENDING OWNER UAT |
| 9 ★ | Di laptop, buka **Histori** dan **Obat** | Transaksi tadi ada satu, dan stok Cetirizine berkurang 10 | Lulus | PENDING OWNER UAT |

### C. Saat sambungan putus

| No | Langkah | Hasil yang diharapkan | Emulator | Ponsel |
| :-- | :-- | :-- | :-- | :-- |
| 10 | Matikan Wi-Fi ponsel, lalu coba membayar | Muncul "Server tidak terjangkau, mode baca saja" dan tombol bayar mati. Pulih sendiri setelah Wi-Fi menyala | Lulus, dengan mode pesawat | PENDING OWNER UAT |
| 11 ★ | Buat transaksi lain. Tekan **Selesaikan**, lalu langsung matikan Wi-Fi. Nyalakan lagi, dan tekan **Coba lagi** bila diminta | Salinan resep tampil. Di Histori hanya ada satu transaksi, dan stok berkurang sekali | Lulus, jawaban server sengaja diputus | PENDING OWNER UAT |

### D. Kenyamanan di ponsel

| No | Langkah | Hasil yang diharapkan | Emulator | Ponsel |
| :-- | :-- | :-- | :-- | :-- |
| 12 | Tutup aplikasi dari daftar aplikasi, lalu langsung buka lagi | Masih masuk, dan alamatnya masih tersimpan | Lulus | PENDING OWNER UAT |
| 13 | Isi formulir dengan papan ketik ponsel, lalu tekan tombol Kembali | Kolom yang diisi tetap terlihat. Tombol Kembali menutup dialog dulu, baru berpindah halaman. Dari halaman pertama, aplikasinya tersembunyi, dan isinya masih ada saat dibuka lagi | Sebagian: papan ketik baru dicoba di halaman Masuk | PENDING OWNER UAT |
| 14 | Saat jumlah penyerahan sedang diisi, putar layar dan ubah ukuran huruf ponsel | Isian tidak hilang | Lulus | PENDING OWNER UAT |

### E. Surat pesanan, sebagai apoteker

| No | Langkah | Hasil yang diharapkan | Emulator | Ponsel |
| :-- | :-- | :-- | :-- | :-- |
| 15 | **Lainnya → Pembelian → Surat pesanan → Buat surat**. Jenis Psikotropika, PBF PT Contoh Farma Utama, Obat Contoh Psikotropika 10 mg, 5 Box. **Simpan draf**, periksa lewat **Lihat surat**, lalu **Tandai sudah dipesan → Sahkan dan tandai dipesan** | Surat berstatus Sudah dipesan dan bernomor SP-PSI | Pengesahan lulus; pembuatannya lulus di browser | PENDING OWNER UAT |
| 16 | **Lihat surat → PDF → Simpan**, lalu buka berkasnya | Kertasnya mendatar, jumlahnya tertulis 5 (lima), tempat tanda tangannya kosong, dan bertanda SAMPLE | Lulus | PENDING OWNER UAT |
| 17 | Potret selembar kertas dengan aplikasi Kamera. Tekan **Catat surat manual**, isi nomor bebas, PBF yang sama, Obat Contoh Reguler, 2 Box, lalu **Simpan catatan**. Tekan **Unggah**, pilih foto tadi, lalu **Tandai sudah dipesan** | Foto yang dibuka lagi sama dengan aslinya, dan surat berstatus Sudah dipesan | Lulus, dengan foto dan PDF | PENDING OWNER UAT |
| 18 | Buka surat dari langkah 15, lalu **Catat barang datang**. Ubah jumlahnya menjadi 2, isi nomor faktur, harga, batch, dan kedaluwarsa karangan, lalu **Simpan draf → Posting ke stok** | Surat menjadi Diterima sebagian dengan sisa 3 Box. Stok obat itu bertambah 200 | Lulus di browser, belum di APK | PENDING OWNER UAT |
| 19 | Masuk sebagai kasir, lalu sebagai dokter | Tidak ada menu Pembelian | Lulus di browser, belum di APK | PENDING OWNER UAT |

### Hasil

| Penguji | Tanggal | Ponsel dan versi Android | Jumlah lulus | Jumlah gagal |
| :-- | :-- | :-- | :-- | :-- |
| | | | | |

Untuk setiap langkah yang gagal, catat nomor langkah, jam kejadian, akun, dan pesan yang tampil, lalu kirim ke pengembang bersama tangkapan layarnya.

Uji yang lebih lengkap untuk semua peran ada di [UAT-CHECKLIST.md](UAT-CHECKLIST.md).

## 5. Bila bermasalah

| Gejala | Yang dicoba |
| :-- | :-- |
| "Laptop tidak menjawab" | Buka `http://<alamat laptop>:8081` di browser ponsel. Bila browser juga gagal, masalahnya di jaringan: pastikan Wi-Fi-nya sama dan bukan Wi-Fi tamu, matikan VPN di ponsel dan laptop, lalu jalankan `npm run uat -- firewall`. Sebagian router memisahkan antarperangkat ("AP isolation"); pakai hotspot ponsel lain bila begitu |
| Chrome di Android 17 tidak bisa membuka alamat laptop | [Izin jaringan lokal](https://developer.android.com/privacy-and-security/local-network-permission) juga berlaku untuk browser: **Setelan → Aplikasi → Chrome → Izin → Perangkat di sekitar → Izinkan** |
| Browser ponsel bisa membuka, aplikasi tidak | **Setelan → Aplikasi → Mandala Medika UAT → Izin → Perangkat di sekitar → Izinkan** |
| Tadi bisa, sekarang tidak | Laptop tidur atau alamatnya berubah. Lihat alamat di layar laptop, lalu tekan **Ganti alamat** di halaman Masuk |
| Ponsel Samsung menolak memasang APK, juga lewat kabel USB | Matikan sementara [**Pemblokir Otomatis**](https://www.samsung.com/id/support/mobile-devices/lindungi-perangkat-galaxy-anda-dengan-fitur-pemblokir-otomatis-baru/) di **Setelan → Keamanan dan privasi**, pasang APK-nya, lalu nyalakan lagi |
| "Aplikasi tidak terinstal" saat memasang APK baru | Copot dulu Mandala Medika UAT yang lama. Setiap build memakai kunci uji yang berbeda |
| Layar kosong atau berantakan, atau aplikasi tiba-tiba memuat ulang | Perbarui **Android System WebView** dan **Chrome** di Play Store. Dengan WebView di bawah versi 118 (sebelum Oktober 2023), aplikasi memuat ulang setiap kali Layanan Google Play dimulai ulang, dan isian yang belum disimpan hilang |
| Tombol **Masuk** berputar terus | Tutup aplikasi dari daftar aplikasi, buka lagi, lalu catat jam kejadiannya. Dua kali terlihat di emulator dan tidak terulang dalam 489 login sesudahnya; sebabnya belum diketahui |
| Halaman Surat pesanan gagal dimuat | Server di laptop masih versi lama. Hentikan, lalu jalankan `npm run uat -- reset` dari folder proyek yang memuat dokumen ini |
| Foto surat ditolak | Hanya JPG, PNG, atau PDF, paling besar 8 MB. Kecilkan resolusi di aplikasi Kamera, dan matikan format HEIC atau HEIF |
| Aplikasi tertutup atau memuat ulang sebelum struk tampil | Cari transaksinya di **Histori** dulu. Ulangi hanya bila tidak ada |

## 6. Setelah selesai

Tekan Ctrl+C di laptop, jalankan `npm run uat -- firewall hapus`, dan copot aplikasinya dari ponsel. Untuk menghapus semua data uji, hapus folder `server/var/uat`.

## Catatan untuk pengembang

**Pembatasan akses.** PostgreSQL hanya mendengar di `127.0.0.1`. API dan web hanya mendengar di alamat Wi-Fi, bukan di semua antarmuka, dan memutus klien di luar jaringan itu (`ALLOWED_CLIENTS`). Aturan firewall menolak alamat yang sama di tingkat Windows, karena izin bawaan untuk `node.exe` sering kali terlalu luas. Semua data tetap butuh akun dan izin perannya.

**Beda APK UAT dengan aplikasi resmi.** HTTP, izin jaringan lokal, dan kolom alamat server hanya ada di varian `com.rakkun.apotek.uat`, yaitu build debug dengan `APOTEK_UAT=1`. `scripts/tauri.mjs` menolak `APOTEK_UAT=1` untuk build rilis, dan workflow memeriksa manifest rilis setiap kali APK UAT dibuat.

**Membuat APK baru.** Dorong tag `uat-android-<nomor>`; workflow `uat-android.yml` membangun APK, menjalankan `e2e/uat.spec.js` di emulator, dan mengunggah hasilnya. Setelah workflow itu ada di `main`, tombol **Run workflow** di tab Actions juga bisa dipakai. Untuk menguji ponsel yang tersambung lewat adb, matikan dulu `npm run uat`, lalu:

```bash
UAT_APP=server/var/uat/mandala-medika-uat.apk UAT_HOST=<alamat laptop> npx playwright test uat
```
