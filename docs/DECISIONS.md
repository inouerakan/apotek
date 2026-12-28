# Catatan Keputusan

Tiga jenis catatan:

- **A** — asumsi operasional dari SDD §3.1. Berlaku supaya pekerjaan bisa jalan, tetapi **harus dikonfirmasi owner sebelum production**.
- **B** — asumsi tambahan yang muncul saat implementasi. Statusnya sama: perlu konfirmasi owner.
- **T** — keputusan teknis. Tidak mengubah aturan bisnis; cukup diketahui.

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
| B7 | Nilai baris dibulatkan setengah ke atas per baris (relevan hanya untuk jumlah pecahan). | — |
| B8 | Izin void, laporan keuangan, dan KPI laba untuk `PHARMACIST` **mati** secara default; admin dapat menyalakannya di menu Hak Akses. | SDD menyebut "permission-gated" tanpa nilai awal; dipilih yang paling ketat. |
| B9 | `DOCTOR` dapat mencari semua pasien aktif untuk menulis resep, tetapi NIK ditampilkan tersamar dan hanya resep miliknya yang terlihat. | Tidak ada tabel penugasan dokter–pasien di SDD. |
| B10 | `CASHIER` hanya melihat resep yang siap diserahkan, dengan data seperlunya. | Menerjemahkan "Limited for checkout". |
| B11 | Biaya konsultasi per resep dapat diubah atau dibebaskan selama belum ditagih, dengan alasan dan izin khusus. | Default hanya `ADMIN`. |
| B12 | Void membatalkan seluruh transaksi. Retur sebagian belum tersedia. | Sesuai SDD §7.7; kebijakan retur menunggu owner. |
| B13 | Penyesuaian stok ditolak bila stok berubah sejak dihitung, supaya penjualan di sela penghitungan tidak hilang. | Petugas menghitung ulang. |
| B14 | Laporan penjualan memakai tanggal transaksi (WIB) dan tidak menghitung transaksi void. Void ditampilkan terpisah. | Angka hari lampau dapat berubah bila transaksinya di-void kemudian. |
| B15 | Biaya konsultasi dilaporkan terpisah dari laba obat. | — |
| B16 | Dokter boleh membatalkan resep miliknya selama belum ada obat yang diserahkan. | SDD §9.2 tidak menyebutkannya untuk dokter. |
| B17 | NIK opsional, tetapi bila diisi harus unik. | Mencegah satu orang terdaftar dua kali. |
| B18 | Obat tidak bisa diarsipkan selama stoknya masih ada. | Stok tidak "hilang" dari laporan. |
| B19 | Perubahan harga berlaku saat disimpan; belum ada penjadwalan harga. | — |
| B20 | `CASHIER` boleh membaca riwayat penyerahan supaya bisa mencetak salinan resep. | SDD §9.2 menulis "view receipt history". |
| B21 | Faktur yang sudah diposting hanya bisa di-void selama seluruh stoknya masih utuh. Setelah ada yang keluar, koreksi lewat penyesuaian stok. | SDD §10.6. |
| B22 | Faktur dengan obat yang sudah kedaluwarsa tidak bisa diposting. Stok awal dan hasil opname boleh memuat barang kedaluwarsa agar bisa dicatat lalu dimusnahkan. | — |
| B23 | Pembuatan dan pengesahan penyesuaian stok memakai izin yang sama (`inventory.adjust`); pembuat dan pengesah dicatat terpisah. | Bila perlu persetujuan dua orang, tambahkan aturan pembuat ≠ pengesah. |
| B24 | Satu periode bulanan maksimal 31 hari, kedua tanggal ikut dihitung. Usulan periode lanjutan dimulai sehari setelah periode sebelumnya berakhir. | SDD §7.1. |
| B25 | Obat yang ditulis manual tetap tampil dengan tulisan dokter setelah dihubungkan ke master. Bila satuannya berbeda, petugas wajib mengisi ulang jumlah dalam satuan stok; sistem tidak menebak isi kemasan. | SDD §20.5. |
| B26 | Resep yang obatnya sudah pernah diserahkan hanya bisa diubah dengan alasan. Pasien tidak bisa diganti lagi. | Isi sebelum dan sesudah tersimpan di audit. |
| B27 | Tanggal resep boleh mundur tanpa batas, tetapi tidak boleh di masa depan. | — |
| B28 | Pembayaran non-tunai tidak boleh melebihi total; kembalian hanya dari uang tunai. Satu transaksi boleh memakai beberapa metode. | SDD §6.4. |
| B29 | Diskon transaksi hanya memotong nilai obat, tidak memotong biaya konsultasi. | — |
| B30 | Void boleh dilakukan kapan saja oleh yang berhak, tanpa batas hari. | Bila perlu batas (mis. hari yang sama), tentukan lamanya. |
| B31 | Sistem **tidak** memblokir penjualan bebas obat keras. Golongan obat dapat dicatat lewat kategori, tetapi belum menjadi aturan. | Aturan golongan obat adalah keputusan apoteker; tidak dikarang di sini. |
| B32 | Penyerahan resep dan pembelian obat bebas dicatat sebagai dua transaksi. `MIXED` disiapkan di database tetapi belum dipakai. | — |
| B33 | Ringkasan dan laporan penjualan kasir hanya menghitung transaksinya sendiri. Daftar transaksi tetap bisa dicari semua supaya struk pelanggan bisa dicetak ulang. | SDD §9.2 menulis "Limited" untuk laporan kasir. |
| B34 | Pengingat resep bulanan muncul mulai 7 hari sebelum sampai 7 hari sesudah periodenya berakhir, selama belum ada resep lanjutan. "Segera kedaluwarsa" berarti 90 hari. | Hanya pengingat administrasi, bukan saran terapi. |
| B35 | Berkas ekspor disimpan 24 jam lalu dihapus. Satu berkas maksimal 3.000 baris untuk PDF dan 50.000 baris untuk XLSX/CSV; kelebihan data ditolak dengan pesan, tidak dipotong. Rentang laporan maksimal 366 hari. | Lama simpan diatur `EXPORT_TTL_HOURS`. |
| B36 | Ekspor tidak pernah memuat NIK, alamat, atau tanggal lahir pasien. | Data minimum; nama dan No. RM cukup untuk rekonsiliasi. |
| B37 | Satu backup tiap malam mulai 02.00 WIB. Yang pertama berhasil dalam satu triwulan menjadi arsip triwulanan (460 hari), yang pertama dalam satu minggu menjadi arsip mingguan (56 hari), sisanya harian (30 hari). Backup manual disimpan 90 hari. | SDD §13.2. Dibuat sekali semalam, bukan tiga berkas yang isinya sama. |
| B38 | Pengingat uji restore muncul setelah 100 hari tanpa uji yang berhasil. | SDD §13.3 hanya menulis "berkala". |
| B39 | Bila Google Drive tidak diaktifkan, backup di server saja tetap dicatat berhasil, tetapi peringatan terus tampil. | SDD §13.4: tetap bekerja lokal, tidak boleh diam-diam. |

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

---

## Daftar konfirmasi owner sebelum production

1. Profil resmi apotek: alamat, telepon, SIA, nama apoteker, SIPA, footer struk, lebar kertas (58/80 mm).
2. Tarif biaya konsultasi, dan apakah aturan sekali tagih per resep sudah benar (A2, B11).
3. Format No. RM (B1).
4. Satuan dasar dan faktor konversi tiap obat sebelum stok awal dimasukkan (A9).
5. Batas penjualan mendekati kedaluwarsa dan urutan batch tanpa tanggal (A5, B2).
6. Perlakuan diskon faktur dan PPN terhadap harga pokok (B4, A10).
7. Kebijakan retur/refund sebagian (B12).
8. Siapa yang boleh void, memberi diskon, melihat laba, dan membebaskan biaya konsultasi (B8, B11).
9. Akses dokter terhadap data pasien (B9).
10. Persetujuan apoteker penanggung jawab atas template surat resep, salinan resep, dan struk.
11. Masa simpan data dan arsip backup (A12).
12. Apakah penyesuaian stok perlu disahkan orang kedua (B23).
13. Batas waktu void, bila ada (B30).
14. Aturan penjualan obat keras tanpa resep (B31).
15. VPS, domain, sertifikat HTTPS, akun Google Drive untuk backup, serta penyimpanan private key backup dan kunci penandatanganan APK.
16. Lama simpan backup (B37) dan siapa yang memegang private key-nya.
