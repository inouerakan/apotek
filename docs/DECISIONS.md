# Catatan Keputusan

Tiga jenis catatan:

- **A**: asumsi operasional dari SDD §3.1. Berlaku supaya pekerjaan bisa jalan, tetapi **harus dikonfirmasi owner sebelum production**.
- **B**: asumsi tambahan yang muncul saat implementasi. Statusnya sama: perlu konfirmasi owner.
- **T**: keputusan teknis. Tidak mengubah aturan bisnis; cukup diketahui.

Tidak ada aturan klinis yang dibuat oleh sistem. Aplikasi hanya mencatat instruksi dokter.

---

## A. Asumsi dari SDD

Status seluruh butir: `ASSUMPTION — owner confirmation required`

| ID | Asumsi |
| :-- | :-- |
| A1 | **Resep bulanan** adalah resep berkala per periode. Resep bulan berikutnya dibuat oleh dokter setelah meninjau; sistem tidak pernah membuat atau menyerahkan obat otomatis. |
| A2 | **Biaya konsultasi** ditagih sekali, pada penyerahan pertama yang berhasil. Bila transaksi yang memuat biaya itu di-void, penyerahan sah berikutnya menagih kembali. |
| A3 | Menyimpan resep **tidak** mengurangi stok. Stok berkurang saat obat diserahkan. |
| A4 | `sales` adalah catatan keuangan, `stock_movements` adalah ledger stok, `dispensing_events` menghubungkan penyerahan dengan penjualan. Stok tidak pernah dikurangi dua kali. |
| A5 | Pembelian membuat batch; pengeluaran memakai FEFO. Batch tanpa tanggal kedaluwarsa boleh dicatat dan ditandai untuk dilengkapi. |
| A6 | Role awal: `ADMIN`, `PHARMACIST`, `CASHIER`, `DOCTOR`. Pemeriksaan memakai kode permission, bukan nama role. |
| A7 | `medical_record_no` (No. RM) unik dan menjadi identitas utama pasien. NIK opsional. |
| A8 | Metode bayar: `CASH`, `QRIS`, `TRANSFER`, `DEBIT`, `OTHER`, dicatat manual. Tidak ada payment gateway. |
| A9 | Setiap obat punya satu satuan dasar. Konversi hanya berlaku bila faktornya diisi untuk obat itu. |
| A10 | Tidak ada pajak otomatis. Diskon hanya oleh pengguna dengan izin. |
| A11 | Saat server tidak terjangkau, aplikasi hanya bisa membaca. Tidak ada antrean transaksi offline. |
| A12 | Data klinis dan keuangan tidak pernah dihapus otomatis. |

---

## B. Asumsi tambahan dari implementasi

Status seluruh butir: `ASSUMPTION — owner confirmation required`

| ID | Asumsi | Alasan / dampak bila berbeda |
| :-- | :-- | :-- |
| B1 | No. RM boleh diketik manual. Bila dikosongkan, server memberi nomor `RM-000001` dan seterusnya. Huruf besar/kecil dianggap sama. | Format resmi klinik belum diketahui. |
| B2 | Obat masih boleh dijual **pada** tanggal kedaluwarsanya, dan diblokir mulai hari berikutnya (WIB). | Bila apotek ingin batas lebih awal, ubah satu fungsi. |
| B3 | Bila `valid_until` diisi, resep terkunci setelah tanggal itu. Tanggal akhir periode bulanan **tidak** mengunci resep; form hanya mengusulkannya sebagai masa berlaku. | Kebijakan pengambilan sisa setelah periode belum ditentukan. |
| B4 | Harga pokok batch = nilai baris setelah diskon baris, dibagi jumlah satuan dasar, dibulatkan ke rupiah. Diskon tingkat faktur tidak dibagi ke batch. | Laba bisa sedikit lebih rendah dari sebenarnya bila ada diskon faktur. |
| B5 | Posting faktur **tidak** mengubah harga jual. Apoteker memperbarui harga secara sadar; harga beli terakhir ditampilkan sebagai acuan. | Mencegah harga berubah tanpa disadari. |
| B6 | Obat tanpa harga aktif tidak bisa dijual atau diserahkan (`PRICE_NOT_SET`). | Mencegah transaksi Rp0 karena lupa mengisi harga. |
| B7 | Nilai baris dibulatkan setengah ke atas per baris (relevan hanya untuk jumlah pecahan). | - |
| B8 | Izin void, laporan keuangan, dan KPI laba untuk `PHARMACIST` **mati** secara default; admin dapat menyalakannya di menu Hak Akses. | SDD menyebut "permission-gated" tanpa nilai awal; dipilih yang paling ketat. |
| B9 | `DOCTOR` dapat mencari semua pasien aktif untuk menulis resep, tetapi NIK ditampilkan tersamar dan hanya resep miliknya yang terlihat. | Tidak ada tabel penugasan dokter–pasien di SDD. |
| B10 | `CASHIER` hanya melihat resep yang siap diserahkan, dengan data seperlunya. | Menerjemahkan "Limited for checkout". |
| B11 | Biaya konsultasi per resep dapat diubah atau dibebaskan selama belum ditagih, dengan alasan dan izin khusus. | Default hanya `ADMIN`. |
| B12 | Void membatalkan seluruh transaksi. Retur sebagian belum tersedia. | Sesuai SDD §7.7; kebijakan retur menunggu owner. |
| B13 | Penyesuaian stok ditolak bila stok berubah sejak dihitung, supaya penjualan di sela penghitungan tidak hilang. | Petugas menghitung ulang. |
| B14 | Laporan penjualan memakai tanggal transaksi (WIB) dan tidak menghitung transaksi void. Void ditampilkan terpisah. | Angka hari lampau dapat berubah bila transaksinya di-void kemudian. |
| B15 | Biaya konsultasi dilaporkan terpisah dari laba obat. | - |
| B16 | Dokter boleh membatalkan resep miliknya selama belum ada obat yang diserahkan. | SDD §9.2 tidak menyebutkannya untuk dokter. |
| B17 | NIK opsional, tetapi bila diisi harus unik. | Mencegah satu orang terdaftar dua kali. |
| B18 | Obat tidak bisa diarsipkan selama stoknya masih ada. | Stok tidak "hilang" dari laporan. |
| B19 | Perubahan harga berlaku saat disimpan; belum ada penjadwalan harga. | - |
| B20 | `CASHIER` boleh membaca riwayat penyerahan supaya bisa mencetak salinan resep. | SDD §9.2 menulis "view receipt history". |
| B21 | Faktur yang sudah diposting hanya bisa di-void selama seluruh stoknya masih utuh. Setelah ada yang keluar, koreksi lewat penyesuaian stok. | SDD §10.6. |
| B22 | Faktur dengan obat yang sudah kedaluwarsa tidak bisa diposting. Stok awal dan hasil opname boleh memuat barang kedaluwarsa agar bisa dicatat lalu dimusnahkan. | - |
| B23 | Pembuatan dan pengesahan penyesuaian stok memakai izin yang sama (`inventory.adjust`); pembuat dan pengesah dicatat terpisah. | Bila perlu persetujuan dua orang, tambahkan aturan pembuat ≠ pengesah. |
| B24 | Satu periode bulanan maksimal 31 hari, kedua tanggal ikut dihitung. Usulan periode lanjutan dimulai sehari setelah periode sebelumnya berakhir. | SDD §7.1. |
| B25 | Obat yang ditulis manual tetap tampil dengan tulisan dokter setelah dihubungkan ke master. Bila satuannya berbeda, petugas wajib mengisi ulang jumlah dalam satuan stok; sistem tidak menebak isi kemasan. | SDD §20.5. |
| B26 | Resep yang obatnya sudah pernah diserahkan hanya bisa diubah dengan alasan. Pasien tidak bisa diganti lagi. | Isi sebelum dan sesudah tersimpan di audit. |
| B27 | Tanggal resep boleh mundur tanpa batas, tetapi tidak boleh di masa depan. | - |
| B28 | Pembayaran non-tunai tidak boleh melebihi total; kembalian hanya dari uang tunai. Satu transaksi boleh memakai beberapa metode. | SDD §6.4. |
| B29 | Diskon transaksi hanya memotong nilai obat, tidak memotong biaya konsultasi. | - |
| B30 | Void boleh dilakukan kapan saja oleh yang berhak, tanpa batas hari. | Bila perlu batas (mis. hari yang sama), tentukan lamanya. |
| B31 | Sistem **tidak** memblokir penjualan bebas obat keras. Golongan obat dapat dicatat lewat kategori, tetapi belum menjadi aturan. | Aturan golongan obat adalah keputusan apoteker; tidak dikarang di sini. |
| B32 | Penyerahan resep dan pembelian obat bebas dicatat sebagai dua transaksi. `MIXED` disiapkan di database tetapi belum dipakai. | - |
| B33 | Ringkasan dan laporan penjualan kasir hanya menghitung transaksinya sendiri. Daftar transaksi tetap bisa dicari semua supaya struk pelanggan bisa dicetak ulang. | SDD §9.2 menulis "Limited" untuk laporan kasir. |
| B34 | Pengingat resep bulanan muncul mulai 7 hari sebelum sampai 7 hari sesudah periodenya berakhir, selama belum ada resep lanjutan. "Segera kedaluwarsa" berarti 90 hari. | Hanya pengingat administrasi, bukan saran terapi. |
| B35 | Berkas ekspor disimpan 24 jam lalu dihapus. Satu berkas maksimal 3.000 baris untuk PDF dan 50.000 baris untuk XLSX/CSV; kelebihan data ditolak dengan pesan, tidak dipotong. Rentang laporan maksimal 366 hari. | Lama simpan diatur `EXPORT_TTL_HOURS`. |
| B36 | Ekspor tidak pernah memuat NIK, alamat, atau tanggal lahir pasien. | Data minimum; nama dan No. RM cukup untuk rekonsiliasi. |
| B37 | Satu backup tiap malam mulai 02.00 WIB. Yang pertama berhasil dalam satu triwulan menjadi arsip triwulanan (460 hari), yang pertama dalam satu minggu menjadi arsip mingguan (56 hari), sisanya harian (30 hari). Backup manual disimpan 90 hari. | SDD §13.2. Dibuat sekali semalam, bukan tiga berkas yang isinya sama. |
| B38 | Pengingat uji restore muncul setelah 100 hari tanpa uji yang berhasil. | SDD §13.3 hanya menulis "berkala". |
| B39 | Bila Google Drive tidak diaktifkan, backup di server saja tetap dicatat berhasil, tetapi peringatan terus tampil. | SDD §13.4: tetap bekerja lokal, tidak boleh diam-diam. |
| B40 | Surat resep dan salinan resep berukuran A4; struk memakai kertas gulung 58 atau 80 mm. Tanda tangan selalu satu halaman dengan obat terakhir. | SDD §15.4. Template tetap perlu persetujuan apoteker (butir 10 di bawah). |
| B41 | Di ponsel Android dokumen tidak dicetak langsung, tetapi disimpan sebagai PDF lalu dicetak dari aplikasi lain. | Android tidak menyediakan pencetakan langsung untuk jenis aplikasi ini. Bila kasir akan mencetak struk dari ponsel, perlu printer Bluetooth dan pekerjaan tambahan. |
| B42 | Jumlah penyerahan dimulai dari 0. Petugas mengisinya sendiri atau menekan "Isi semua sisa". | Mencegah obat tercatat keluar tanpa diperiksa. |
| B43 | Faktur pembelian disimpan sebagai draf dulu; posting ke stok adalah langkah terpisah. | Kesalahan ketik bisa diperbaiki sebelum stok berubah. |
| B44 | Diskon di layar kasir berlaku untuk seluruh transaksi. Diskon per obat sudah didukung server, tetapi belum ada di layar. | Belum ada permintaan; bisa ditambahkan. |
| B45 | Resep hilang dari daftar kasir setelah seluruh obatnya diserahkan. Struk dan salinannya tetap ada di Histori. | Menerjemahkan B10. |
| B46 | Formulir resep lanjutan meminta dokter dipilih kembali, tidak diisi otomatis dari resep lama. | Resep lanjutan adalah keputusan baru dokter (A1). |
| B47 | Grafik tren memuat paling banyak 12 obat terlaris, dan jumlah dengan satuan berbeda tidak pernah dijumlahkan. | Tablet dan botol tidak bisa dibandingkan dalam satu angka. |
| B48 | Teks keterangan memakai abu-abu yang lebih gelap (`#5C5C60`) daripada rancangan awal (`#8E8E93`). | Warna lama hanya 3,26:1 terhadap putih dan gagal WCAG AA. |
| B49 | Server memasang pembaruan keamanan Ubuntu sendiri dan boleh menyala ulang pukul 04.00 WIB bila pembaruan memintanya. | Apotek tutup pada jam itu dan backup terjadwal sudah selesai. Jam bisa diganti di `docs/DEPLOYMENT.md` bagian 2. |
| B50 | Aplikasi 1.0.0 tidak punya halaman Kasir. Obat hanya keluar lewat penyerahan resep. | Perubahan pemilik saat UAT. Server masih menerima penjualan bebas, jadi B31, B32, dan B44 berlaku lagi bila halamannya dikembalikan. |
| B51 | Resep bulanan dan lanjutannya tidak bisa dibuat dari aplikasi. Resep bulanan yang sudah ada tetap tampil. | Perubahan pemilik saat UAT. A1, B24, B34, dan B46 hanya berlaku di server. |
| B52 | Setiap faktur baru harus berasal dari satu surat pesanan yang sudah dipesan, dan tanggal kedaluwarsa wajib di tiap baris. | Perubahan pemilik saat UAT. Barang bonus, kelebihan kirim, dan pembelian mendadak perlu surat pesanan dulu. Kelonggaran A5 untuk batch tanpa tanggal tidak lagi berlaku di faktur. |
| B53 | Golongan surat pesanan wajib untuk obat baru. Zat aktif, bentuk, dan kekuatan boleh kosong. | Bila kosong, surat golongan khusus mencetak "-". Lihat `PROCUREMENT-01.md` bagian 4 nomor 13. |
| B54 | Surat pesanan disahkan dan ditandai dipesan dalam satu langkah, hanya oleh yang berhak mengesahkan. Surat manual bisa ditandai dipesan tanpa lampiran. | Lebih singkat, tetapi tidak ada pemeriksaan orang kedua. Alur pemeriksaan terpisah masih ada di server. |
| B55 | Daftar aturan pakai dipakai bersama. Semua role yang menulis resep boleh menambah, dan penghapusan tidak mengubah resep lama. | Penambahan dan penghapusan tercatat di audit. |
| B56 | Barcode tidak bisa diisi di formulir obat, tetapi yang sudah tersimpan tetap bisa dicari. | Tidak dipakai selama tidak ada halaman Kasir. |

---

## T. Keputusan teknis

| ID | Keputusan | Alasan |
| :-- | :-- | :-- |
| T1 | Body request memakai `camelCase` sesuai contoh SDD; padanan `snake_case` juga diterima. Respons memakai `snake_case`. | Cocok dengan contoh SDD sekaligus dengan DTO frontend yang sudah ada. |
| T2 | Jumlah (qty) di database `numeric(18,3)`, di kode bilangan bulat per-seribu, di JSON angka biasa maksimal 3 desimal. Request boleh string `"10.000"` atau angka. | Perhitungan eksak tanpa float. |
| T3 | Saldo stok tidak disimpan di master obat; dihitung dari batch. Tersedia laporan rekonsiliasi batch terhadap ledger. | SDD §5.2 melarang satu angka stok sebagai satu-satunya catatan. |
| T4 | `EXPIRED` dihitung saat dibaca dari `valid_until`, tidak ditulis ulang oleh job. | Status selalu benar tanpa bergantung pada jadwal. |
| T5 | Baris `idempotency_keys` ditulis di dalam transaksi yang sama dengan operasinya. | Dua permintaan identik saling menunggu lalu mendapat hasil yang sama; operasi gagal tidak meninggalkan kunci. |
| T6 | Nomor dokumen dari sequence PostgreSQL. Nomor unik, tetapi bisa berlubang bila transaksi batal. | Aman untuk banyak perangkat tanpa antrean kunci. |
| T7 | Permission dibaca dari database pada setiap request. | Pencabutan akses dan logout berlaku seketika. |
| T8 | Refresh token: cookie HttpOnly untuk web; untuk aplikasi native disimpan di brankas OS. Pemakaian ulang token lama mencabut seluruh sesi terkait. | SDD §10.2 dan §12. |
| T9 | `sale_items` menyimpan `cost_total_snapshot` selain `unit_cost_snapshot`. | Satu baris bisa mengambil beberapa batch dengan harga pokok berbeda; total membuat laba eksak. |
| T10 | Setiap reversal stok menunjuk mutasi asalnya, dengan batasan unik di database. | Mustahil membalik mutasi yang sama dua kali. |
| T11 | `medicine_prices.markup_value` bertipe `numeric(18,4)`. | `numeric(8,4)` di SDD tidak muat untuk markup nominal di atas Rp9.999; mode persen tetap dibatasi 9999,9999. |
| T12 | Tabel tambahan: `document_prints` (penanda cetak ulang) dan `restore_drills` (hasil uji restore). | Diminta SDD §8.3 dan §13.3, belum ada tabelnya. |
| T13 | Permission tambahan: `consultation_fee.waive`. | SDD §7.6 meminta izin khusus untuk pembebasan biaya. |
| T14 | Tes memakai PostgreSQL asli dan role aplikasi non-superuser yang sama dengan production. | Membuktikan locking dan hak akses database sekaligus. |
| T15 | Backup dienkripsi format `age` ke public key; private key tidak pernah ada di server. | Server yang bocor tidak bisa membuka backup. |
| T16 | Cache baca offline hanya di memori aplikasi, tidak ditulis ke disk. | Data pasien tidak tertinggal di perangkat bersama. |
| T17 | Petugas dapat mengirim `expectedTotal`, yaitu total yang tampil di layar. Bila hitungan server berbeda, transaksi ditolak. | Nilai ini hanya pembanding, bukan dasar perhitungan; mencegah uang diminta dengan harga lama. |
| T18 | Berkas ekspor dibuat di worker thread dengan batas memori sendiri, satu per satu. | Terukur: PDF 3.000 baris menahan event loop ±1,8 detik bila dibuat di thread utama, sehingga kasir ikut menunggu. |
| T19 | Antrean ekspor hidup di dalam proses server, tanpa Redis. Pekerjaan yang terputus saat server berhenti ditandai gagal dan harus diminta ulang. | SDD §2: arsitektur sesederhana mungkin; berkas mudah dibuat ulang. |
| T20 | Satu backup = satu berkas `tar` berisi petunjuk, manifest, dan dump terenkripsi `age`. | Bisa dipulihkan dengan `tar`, `age`, dan `pg_restore` tanpa aplikasi ini; sudah dibuktikan. |
| T21 | Angka pembanding di manifest dihitung pada snapshot PostgreSQL yang sama dengan `pg_dump`. | Transaksi yang masuk selama backup tidak membuat uji restore gagal palsu. |
| T22 | Jadwal dicek tiap jam, bukan sekali pada 02.00. | Malam yang terlewat karena server mati langsung disusul. |
| T23 | Restore dan uji restore hanya lewat CLI. Admin mencatat laporan JSON-nya di aplikasi. | SDD §10.11. Uji dijalankan di komputer lain, jadi server tidak perlu memegang private key. |
| T24 | Google Drive memakai akun biasa dengan izin `drive.file`, atau service account dengan Shared Drive. | Service account tidak punya kuota simpan sendiri. |
| T25 | Alamat halaman memakai hash (`#/resep/…`). Tombol Back di browser dan Android berpindah halaman atau menutup dialog yang terbuka. | Bekerja sama di web statis, desktop, dan Android tanpa aturan server. |
| T26 | Transaksi yang jawabannya tidak pernah sampai dianggap **belum pasti**: disimpan di memori, bisa dicoba lagi dengan `Idempotency-Key` yang sama, dan diperingatkan saat menutup atau keluar. Hanya penolakan 4xx yang jelas yang mengakhirinya. | Mencegah transaksi ganda atau hilang ketika jaringan putus di tengah pembayaran. |
| T27 | Begitu perangkat melaporkan offline, aplikasi langsung hanya bisa membaca, tanpa menunggu permintaan gagal. Semua halaman diunduh setelah masuk, supaya tetap terbuka saat offline. | A11. |
| T28 | PDF dokumen dibuat server (`pdfmake`), bukan difoto dari layar. Logo di `server/assets` adalah salinan logo aplikasi dan dijaga satu tes. | Sama di semua perangkat, teksnya bisa dicari. |
| T29 | Build production gagal bila `VITE_API_BASE_URL` kosong, bukan HTTPS, atau drivernya bukan `HTTP`. Kode demo tidak ikut terbundel. | SDD: MOCK tidak boleh aktif di production. |
| T30 | Aplikasi desktop dan Android menyimpan refresh token di Windows Credential Manager (tidak ikut profil roaming) atau berkas berkunci Android Keystore. CSP-nya hanya mengizinkan server yang dipakai build itu, dan izin Tauri hanya dua: dialog simpan dan menulis berkas pilihan pengguna. | SDD §10.2, §12. |
| T31 | Pemindaian barcode diproses di latar belakang. Kolomnya langsung kosong untuk pindaian berikutnya; kode yang tidak dikenal selalu diberitahukan. | Dua pindaian cepat sebelumnya bisa kehilangan satu. |
| T32 | Koreksi alamat yang datang terlambat tidak pernah menimpa halaman yang sudah dipilih pengguna sesudahnya. | Ditemukan lewat tes E2E. |
| T33 | Batas permintaan `RATE_LIMIT_PER_MINUTE` dihitung per alamat IP, bawaan 600. | Semua perangkat apotek biasanya keluar lewat satu IP. |
| T34 | `prescription_count` pasien bernilai `null` bagi role yang tidak boleh membaca resep. | Keberadaan resep pun termasuk data klinis. |
| T35 | Tes E2E memakai build production, server sungguhan, database `apotek_e2e` yang dibuat ulang, dan perangkat berzona waktu WIT. | Membuktikan tanggal tetap WIB di perangkat mana pun. |
| T36 | Dokumen A4 dicetak dengan margin halaman 0 dan jarak tepi milik dokumen sendiri. | Browser tidak punya tempat untuk mencetak tanggal, judul, dan alamat aplikasi di surat resep. |
| T37 | Jarak tepi layar dan keyboard di Android ditangani kode native, bukan CSS. Cadangan otomatis Android dimatikan dan HTTP tanpa enkripsi hanya diizinkan di build debug. Pustaka native diratakan untuk halaman memori 16 KB. | Android 15 ke atas selalu menggambar sampai tepi layar, dan ponsel barunya bisa memakai halaman 16 KB. |
| T38 | Ikon aplikasi dibuat dari logo yang sudah ada di repo. Nomor versi hanya ditulis di `package.json`. Installer Windows dipasang per pengguna, tanpa hak admin. | Satu sumber, tanpa aset baru. |
| T39 | Jumlah seluruh baris pada daftar besar dihitung dengan subquery terpisah, dan index urutan tidak memakai `DESC NULLS LAST` (migration `0003`). | Diukur pada 100.116 transaksi: ringkasan 7 hari 524 → 31 ms, daftar transaksi 421 → 11 ms, mutasi terbaru 1.150 → 42 ms. PostgreSQL tidak pernah memakai index `DESC NULLS LAST` untuk `ORDER BY … DESC`. |
| T40 | Status sistem menampilkan beban prosesor rata-rata 15 menit dan memperingatkan di atas 90%. | SDD §14.1. Lonjakan sesaat, misalnya saat membuat ekspor, bukan masalah. |
| T41 | Restore memakai `MIGRATION_DATABASE_URL` bila tujuan tidak disebut, dan selalu menolak database yang sudah berisi tabel. | Pemulihan setelah bencana tidak perlu menyalin password database ke baris perintah. |
| T42 | Koneksi database yang putus dijawab `503`, bukan `500`. Aplikasi menganggap hasil perintah tulis pada status 502 sampai 504 belum pasti: perintah diulang dengan `Idempotency-Key` yang sama. | Koneksi bisa putus tepat saat COMMIT, jadi server sendiri tidak tahu apakah transaksi tersimpan. Jawaban 500 berarti gagal pasti, dan pengulangan dengan kunci baru bisa mencatat transaksi dua kali. |
| T43 | Nginx tidak mencatat permintaan `/api`. Catatan permintaan ada di log API, tanpa kata pencarian. | Kata pencarian pasien (nama, No. RM, telepon) ada di alamat permintaan dan akan tersimpan di log server web. |
| T44 | `unzipper` dan `uuid`, bawaan `exceljs`, dipaksa ke versi yang sudah ditambal lewat `overrides`. | `npm audit --omit=dev` menemukan 0 celah di server dan aplikasi. Aplikasi hanya menulis XLSX dan tidak pernah membongkar arsip. |
| T45 | APK UAT adalah varian debug tersendiri (`com.rakkun.apotek.uat`). Alamat laptop diisi di aplikasi dan hanya menerima IPv4 jaringan lokal. HTTP, izin jaringan lokal, dan kolom alamat itu tidak ada di build rilis. | Alamat laptop berubah mengikuti router. APK-nya dibangun di repository publik, jadi tidak memuat alamat atau kata sandi. |
| T46 | Server UAT hanya mendengar di alamat Wi-Fi, memutus klien di luar jaringan itu lewat `ALLOWED_CLIENTS`, dan dilengkapi aturan Windows Firewall yang menolak alamat lain. | Izin bawaan Windows untuk `node.exe` sering mencakup jaringan publik. Aturan tolak menang atas aturan izin, jadi izin itu tidak perlu diubah. |
| T47 | Paket server, web, installer, dan APK dibangun GitHub Actions dari satu tag, lengkap dengan checksum dan manifest. Berkas yang lulus UAT dipakai langsung di production. | Yang diuji sama persis dengan yang dipakai. Kunci Android hanya ada di secret GitHub selama build, dan tidak pernah di repository. |
| T48 | Domain apotek melayani staging dulu, lalu dipindah ke production lewat Nginx. | Alamat server tertulis di installer dan APK. Domain staging tersendiri berarti aplikasi production tidak pernah diuji. |
| T49 | API dan PostgreSQL berjalan di Docker Compose, dan `systemd` menyalakan Docker serta Nginx. Tidak ada unit `systemd` tersendiri untuk API. | Ubuntu 24.04 membawa Node.js 18 dan PostgreSQL 16, bukan versi yang diuji. Versi lama bisa dikembalikan dengan mengganti nama image. |
| T50 | Bila 8 koneksi database terpakai semua lebih dari 5 detik, permintaan berikutnya dijawab `503` tanpa mencatat apa pun, dan aplikasi mengulangnya sendiri. | Terukur di CI: 20 pembayaran bersamaan untuk obat yang sama selesai semua setelah diulang, dan stoknya berkurang tepat sekali untuk tiap pembayaran. |

---

## Daftar konfirmasi owner sebelum production

1. Profil resmi apotek: alamat, telepon, SIA, nama apoteker, SIPA, footer struk, lebar kertas (58/80 mm).
2. Tarif biaya konsultasi, dan apakah aturan sekali tagih per resep sudah benar (A2, B11).
3. Format No. RM (B1).
4. Satuan dasar dan faktor konversi tiap obat sebelum stok awal dimasukkan (A9).
5. Batas penjualan mendekati kedaluwarsa (B2), dan faktur yang wajib punya surat pesanan serta tanggal kedaluwarsa (B52).
6. Perlakuan diskon faktur dan PPN terhadap harga pokok (B4, A10).
7. Kebijakan retur/refund sebagian (B12).
8. Siapa yang boleh void, memberi diskon, melihat laba, dan membebaskan biaya konsultasi (B8, B11).
9. Akses dokter terhadap data pasien (B9).
10. Persetujuan apoteker penanggung jawab atas template surat resep, salinan resep, struk, dan surat pesanan (B53, B54, dan 13 butir di `PROCUREMENT-01.md` bagian 4).
11. Masa simpan data dan arsip backup (A12).
12. Apakah penyesuaian stok perlu disahkan orang kedua (B23).
13. Batas waktu void, bila ada (B30).
14. Apakah benar versi 1.0.0 tidak melayani penjualan tanpa resep dan resep bulanan (B50, B51).
15. VPS, domain, tempat penyimpanan berkas rilis, akun Google Drive untuk backup, serta penyimpanan private key backup dan kunci penandatanganan APK.
16. Lama simpan backup (B37) dan siapa yang memegang private key-nya.
17. Identitas aplikasi `com.rakkun.apotek` dan nomor versi pertama. Identitas ini tidak bisa diganti setelah aplikasi terpasang di ponsel tanpa memasang ulang.
18. Sertifikat penandatanganan installer Windows. Tanpa sertifikat, Windows SmartScreen menampilkan peringatan saat pemasangan pertama.
19. Apakah struk perlu dicetak langsung dari ponsel (B41).
20. Warna teks keterangan yang digelapkan demi keterbacaan (B48).
21. Jam pembaruan keamanan dan penyalaan ulang otomatis server (B49).
