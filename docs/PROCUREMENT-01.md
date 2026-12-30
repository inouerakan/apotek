# PROCUREMENT-01: Surat Pesanan Obat

Untuk pemilik apotek, apoteker penanggung jawab (APJ), dan pengembang. Keadaan 30 Desember 2026, di branch `release/v1.0.0`.

> **Status: selesai secara teknis, `PENDING APJ APPROVAL`.** Selama APJ belum menyatakan identitas dan formatnya sudah diperiksa, setiap surat terbit dengan tanda **SAMPLE** dan tidak boleh dikirim ke PBF.

| Bagian | Untuk |
| :-- | :-- |
| 1 Panduan pakai, 2 Aturan, 3 Format surat | Apoteker dan petugas pembelian |
| 4 Keputusan yang ditunggu, 5 Acuan peraturan, 6 Risiko | APJ dan pemilik |
| 7 Rancangan, 8 Migration, 9 API, 10 Bukti | Pengembang dan penguji |

## 1. Panduan pakai

### Persiapan, sekali saja

1. **Pengaturan → Apotek:** isi nama, alamat, kota, SIA, nama apoteker, dan SIPA sesuai dokumen aslinya.
2. **Pembelian → Supplier:** isi alamat dan telepon setiap PBF.
3. **Obat → (pilih obat) → Ubah:** apoteker mengisi **Golongan surat pesanan** menurut kemasan atau izin edarnya. Golongan wajib untuk obat baru. Untuk Psikotropika, OOT, dan Prekursor, isi juga **Zat aktif** dan **Bentuk sediaan**, karena keduanya tercetak di surat.
4. **Pembelian → Surat pesanan → Format surat:** APJ memeriksa keempat contoh, lalu menekan **Nyatakan sudah diperiksa**. Mengubah identitas apotek membatalkan pernyataan ini.

### Surat digital

| Langkah | Status sesudahnya |
| :-- | :-- |
| **Buat surat.** Pilih jenis, PBF, tanggal, lalu obat, jumlah, dan satuannya. Tekan **Simpan draf** | Draf |
| Periksa isinya lewat **Lihat surat** | Draf |
| Apoteker atau admin menekan **Tandai sudah dipesan → Sahkan dan tandai dipesan**. Isi surat terkunci | Sudah dipesan |
| Cetak suratnya, tanda tangani, stempel, lalu kirim ke PBF. Di Android simpan **PDF**-nya, lalu cetak dari komputer | Sudah dipesan |

### Surat manual

| Langkah | Status sesudahnya |
| :-- | :-- |
| **Catat surat manual.** Salin nomor, PBF, tanggal, dan isinya dari surat kertas | Dicatat |
| **Unggah** foto atau PDF surat aslinya | Dicatat |
| Setelah surat dikirim ke PBF, apoteker atau admin menekan **Tandai sudah dipesan** | Sudah dipesan |

> Langkah Ajukan, Kembalikan, Sahkan, dan Verifikasi yang terpisah tidak lagi tampil di aplikasi, tetapi masih ada di server. Akibatnya surat digital disahkan tanpa pemeriksaan orang kedua, dan surat manual bisa ditandai dipesan tanpa lampiran. Keduanya perlu persetujuan APJ, lihat bagian 4 nomor 5 dan 6.

### Barang datang, untuk kedua jenis surat

1. Buka suratnya, tekan **Catat barang datang**. Faktur terisi dengan sisa pesanan.
2. Betulkan jumlahnya menurut barang yang benar-benar datang, isi harga, batch, dan kedaluwarsa, lalu **Simpan draf** dan **Posting ke stok**.
3. Ulangi untuk kiriman berikutnya. Sisa di surat berkurang sendiri sampai berstatus **Diterima lengkap**.

Setiap faktur baru harus berasal dari satu surat pesanan, dan tiap barisnya wajib punya tanggal kedaluwarsa. Faktur lama yang dibuat tanpa surat bisa ditautkan lewat **Tautkan surat pesanan**. Stoknya tidak bertambah lagi.

### Bila ada yang salah

| Keadaan | Yang dilakukan |
| :-- | :-- |
| Surat sudah disahkan, isinya keliru | **Revisi** dengan alasannya, lalu tandai dipesan lagi. Surat lama tetap tersimpan, bertanda TIDAK BERLAKU |
| Surat batal dikirim | **Batalkan surat** dengan alasannya. Suratnya tetap tersimpan, bertanda DIBATALKAN |
| PBF menolak pesanan | Unggah surat penolakannya sebagai lampiran, lalu batalkan |
| Barang datang lebih banyak daripada pesanan | Buat surat pesanan untuk kelebihannya, lalu catat lewat faktur dari surat itu |
| Faktur salah | Batalkan fakturnya. Sisa pesanan di surat kembali sendiri |

## 2. Aturan yang ditegakkan server

| Hal | Aturan |
| :-- | :-- |
| Golongan obat | Wajib diisi untuk obat baru, oleh orang, dan tidak pernah ditebak dari nama. Obat lama tanpa golongan tidak bisa masuk surat, dan satu surat hanya memuat satu golongan |
| Nomor surat digital | Dibuat server, urut per jenis: `SP-REG-`, `SP-PSI-`, `SP-OOT-`, atau `SP-PRE-`, diikuti tanggal dan nomor urut. Nomor bisa terlompat bila penyimpanan gagal |
| Nomor surat manual | Disalin dari surat aslinya. Unik per jenis dan tahun, dan boleh dipakai lagi setelah suratnya dibatalkan |
| Isi surat | Tanggal tidak boleh di masa depan. Satu obat satu baris, maksimal 200 baris |
| Kelengkapan | Surat psikotropika, OOT, dan prekursor butuh alamat PBF. Zat aktif, bentuk, atau kekuatan yang kosong **tidak** menghalangi pengesahan dan tercetak sebagai "-" |
| Pengesahan | Hanya oleh yang berhak mengesahkan, juga saat digabung dengan **Tandai sudah dipesan**. Saat disahkan, isinya terkunci dan identitas apotek, PBF, dan obatnya disalin ke surat, sehingga perubahan data sesudahnya tidak mengubah surat itu |
| Revisi | Hanya selama belum pernah ada faktur yang ditautkan, termasuk faktur yang sudah dibatalkan |
| Pembatalan | Tidak bisa selama masih ada faktur yang ditautkan dan belum dibatalkan |
| Stok | Surat pesanan tidak pernah mengubah stok. Stok hanya berubah saat faktur diposting |
| Penerimaan | Satu faktur merujuk ke satu surat pesanan. PBF dan obat di faktur harus sama dengan suratnya, dan jumlahnya tidak boleh melebihi sisa pesanan. Satuannya boleh berbeda |
| Lampiran | JPG, PNG, atau PDF menurut isinya, bukan nama berkasnya. Maksimal 8 MB per berkas dan 10 berkas per surat. PDF berisi skrip, berkas lain, atau kata sandi ditolak. Berkas asli disimpan tanpa diubah |
| Lampiran surat manual | Tidak wajib untuk menandai sudah dipesan. Endpoint verifikasi di server tetap menuntut minimal satu lampiran |
| Kiriman ulang dan dua perangkat | Permintaan yang sama tidak membuat surat kedua. Bila dua perangkat mengubah surat yang sama, hanya satu yang berhasil |
| Jejak | Setiap langkah mencatat pelaku, waktu, dan alasannya. Surat, revisi, dan lampiran tidak bisa dihapus |

Hak akses bawaan: **admin** dan **apoteker** boleh melihat, membuat, dan mengesahkan. Kasir dan dokter tidak bisa membukanya.

## 3. Format surat

| Jenis | Kertas | Kolom |
| :-- | :-- | :-- |
| Reguler, "Surat Pesanan" | A4 tegak | No, nama obat/barang, jumlah |
| Psikotropika, "Surat Pesanan Obat Mengandung Psikotropika" | A4 mendatar | No, Nama Obat Mengandung Psikotropika Farmasi, Zat Adiktif Psikotropika Farmasi, Bentuk Kekuatan Sediaan, Satuan, Jumlah, Keterangan |
| Obat-obat tertentu, "Surat Pesanan Obat Mengandung Obat-Obat Tertentu (OOT)" | A4 mendatar | Sama, dengan "OOT Farmasi" di judul kolomnya |
| Prekursor farmasi, "Surat Pesanan Obat Mengandung Prekursor Farmasi" | A4 mendatar | Sama, dengan "Prekursor Farmasi" di judul kolomnya |

Contoh PDF dari aplikasi, dengan data fiktif: [reguler](contoh-surat/reguler.pdf), [psikotropika](contoh-surat/psikotropika.pdf), [obat-obat tertentu](contoh-surat/obat-obat-tertentu.pdf), dan [prekursor farmasi](contoh-surat/prekursor-farmasi.pdf).

- Semua memuat kop apotek, nomor, penerima, kota dan tanggal, serta nama dan SIPA apoteker. Jumlah ditulis dengan angka dan huruf, disertai isi kemasannya.
- Tempat tanda tangan dan stempel selalu **kosong**. Aplikasi tidak menyimpan gambar tanda tangan.
- Daftar panjang berlanjut ke halaman berikutnya dengan judul kolom berulang. Tanda tangan selalu sehalaman dengan obat terakhir.

| Tanda di surat | Artinya |
| :-- | :-- |
| DRAFT | Belum disahkan |
| SAMPLE | Contoh, atau disahkan sebelum APJ memeriksa identitas dan format |
| TIDAK BERLAKU | Revisi lama |
| DIBATALKAN | Surat dibatalkan |
| Tanpa tanda | Disahkan setelah identitas dan format diperiksa |

> **Kesesuaiannya dengan surat fisik belum diperiksa.** Judul, kolom, dan susunannya mengikuti perbaikan pemilik saat UAT. Empat foto acuannya belum pernah diterima pengembang, jadi APJ perlu membandingkan contoh PDF dengan surat aslinya.
>
> **Judul kolom "Zat Adiktif"** perlu diperiksa secara khusus. Isinya zat aktif obat, sehingga kemungkinan yang dimaksud "Zat Aktif".

## 4. Keputusan yang ditunggu dari APJ dan pemilik

| No | Pertanyaan | Yang berlaku sekarang |
| :-- | :-- | :-- |
| 1 | Apakah judul, kolom, dan susunan keempat contoh PDF sama dengan surat fisik? Apakah kolomnya "Zat Adiktif" atau "Zat Aktif"? | Mengikuti perbaikan pemilik saat UAT, dengan "Zat Adiktif" |
| 2 | "Orientasi memanjang" untuk surat reguler artinya A4 tegak? | A4 tegak |
| 3 | Judul "Surat Pesanan Obat Mengandung Prekursor Farmasi" sudah tepat? | Dipakai untuk obat jadi, bukan bahan baku |
| 4 | Bentuk nomor surat, dan apakah harus tanpa nomor yang terlompat? | Seperti di bagian 2; nomor bisa terlompat |
| 5 | Siapa yang boleh mengesahkan? Bolehkah pembuat surat mengesahkan suratnya sendiri, dalam satu langkah? | Admin dan apoteker, termasuk untuk suratnya sendiri, sekaligus dengan menandainya sudah dipesan |
| 6 | Apakah surat manual boleh ditandai dipesan tanpa foto atau PDF dan tanpa dicocokkan apoteker? | Boleh |
| 7 | Bagaimana mencatat barang yang datang melebihi pesanan, bonus, atau dibeli tanpa surat pesanan? | Harus dibuatkan surat pesanan dulu |
| 8 | Bagaimana menutup surat yang sisanya tidak akan dikirim? | Belum ada; statusnya tetap "Diterima sebagian" |
| 9 | Nomor kontak apoteker perlu dicetak terpisah? | Hanya telepon apotek di kop |
| 10 | Alamat dan telepon PBF wajib untuk semua jenis surat? | Alamat wajib untuk golongan khusus. Telepon dicetak bila terisi |
| 11 | Perlu surat pesanan narkotika? | Tidak ada. Biarkan golongan obat narkotika kosong |
| 12 | Golongan setiap obat yang dijual | Wajib diisi untuk obat baru; obat lama kosong sampai diisi apoteker |
| 13 | Bolehkah surat golongan khusus disahkan bila zat aktif, bentuk, atau kekuatannya kosong? | Boleh, tercetak "-" |

## 5. Acuan peraturan

Rancangan ini dibandingkan dengan [Peraturan BPOM Nomor 5 Tahun 2026](https://www.peraturan.go.id/files/peraturan-bpom-no-5-tahun-2026.pdf). Tabel ini membantu APJ memeriksa, **bukan pernyataan bahwa aplikasi sudah memenuhi peraturan**.

| Butir | Isinya, diringkas | Di aplikasi | Tetap dikerjakan orang |
| :-- | :-- | :-- | :-- |
| 2.10, 3.9 | Surat asli, bertanda tangan APJ dan berstempel. Minimal 2 rangkap; 3 untuk narkotika, psikotropika, dan prekursor | Tempat tanda tangan dan stempel dikosongkan | Mencetak sesuai jumlah rangkap, menandatangani, dan menstempel |
| 2.10, 3.9 | Identitas dan izin apotek dan APJ, pemasok, nama, bentuk, kekuatan, jumlah angka dan huruf, isi kemasan, nomor, kota, tanggal | Dicetak dari data yang tersimpan | Mengisi datanya dengan benar. Nomor kontak APJ belum ada isiannya |
| 3.9 g | Narkotika, psikotropika, dan prekursor terpisah dari obat lain | Satu surat satu golongan, dengan nomor sendiri | |
| 2.11, 3.10 | Surat batal diberi tanda jelas dan tetap diarsipkan | Tanda DIBATALKAN di PDF, dan suratnya tetap tersimpan | Memberi tanda pada surat kertas |
| 3.11, 3.23 | Surat penolakan dari PBF diminta dan diarsipkan | Bisa dilampirkan, juga setelah surat dibatalkan | Memintanya ke PBF |
| 2.17, 3.17 | Arsip minimal 5 tahun | Tidak ada penghapusan | Menyimpan surat kertasnya |
| 2.19, 3.21, 3.22 | Faktur disimpan bersama suratnya | Faktur tertaut ke suratnya | Menyatukan arsip kertasnya |
| 2.9, 3.8 | Syarat bila surat dikirim secara elektronik | **Tidak disediakan.** Aplikasi tidak mengirim surat ke PBF | Mengirim surat kertas |

Peraturan ini tidak memuat contoh surat untuk obat-obat tertentu. Kolomnya mengikuti uraian tugas ini.

## 6. Risiko dan batasan

| Risiko | Akibat | Yang dilakukan |
| :-- | :-- | :-- |
| Aplikasi versi lama, termasuk APK UAT, dipakai mengubah **draf faktur** yang tertaut | Tautannya lepas. Stok tidak terpengaruh | Pakai versi baru di semua perangkat pembelian. Bila terjadi, tautkan ulang |
| Lampiran disimpan di database dan ikut di setiap backup | Setiap 100 MB lampiran memakan kira-kira 4 GB di server | Unggah hasil pindai PDF atau foto di bawah 1 MB, dan pantau menurut `OPERATIONS.md` bagian 2 |
| Foto HEIC atau lebih dari 8 MB | Ditolak dengan pesan | Atur kamera ke JPG, atau pindai ke PDF |
| Mencetak langsung dari browser | Tidak ada nomor halaman | Pakai PDF untuk surat lebih dari satu halaman |

**Belum diuji:** ponsel Android sungguhan, termasuk memotret dan memilih foto surat (`PENDING OWNER UAT`), dan printer A4.

## 7. Rancangan

```text
Digital   DRAFT → IN_REVIEW → APPROVED ─┐
                                        ├→ ORDERED → PARTIALLY_RECEIVED → RECEIVED
Manual    RECORDED ────────→ VERIFIED ──┘
```

Aplikasi memakai jalan pintas `DRAFT` atau `RECORDED` langsung ke `ORDERED`. Server mengesahkan surat dan menyimpan dokumennya di transaksi database yang sama, dan menolak pengguna tanpa hak `purchase_orders.approve`.

`CANCELLED` bisa dicapai dari semua status sebelum ada barang diterima. Revisi mengembalikan surat ke `DRAFT` atau `RECORDED`.

| Tabel | Isi | Penjagaan di database |
| :-- | :-- | :-- |
| `purchase_orders` | Kepala surat, status, `revision`, `version` | Nomor unik per jenis dan tahun. Isi terkunci di luar `DRAFT` dan `RECORDED`. Tidak bisa dihapus |
| `purchase_order_items` | Obat, satuan, jumlah, dan `received_base_qty` | Satu obat satu baris. Jumlah diterima antara 0 dan jumlah pesanan |
| `purchase_order_documents` | Isi surat yang disahkan, satu baris per revisi | Tidak bisa diubah atau dihapus |
| `purchase_order_attachments` | Berkas asli beserta SHA-256 | Isinya tidak bisa diubah; hanya bisa ditandai dilepas |
| `purchase_invoice_items.purchase_order_item_id` | Tautan baris faktur ke baris surat | Foreign key |

- **Posting faktur** tetap satu-satunya jalan masuk stok. Jumlah diterima dan status surat ikut berubah di transaksi database yang sama, dan kembali bila fakturnya dibatalkan.
- **Tidak ada barang masuk dua kali:** posting memakai `Idempotency-Key`, dan indeks unik `stock_movements_receipt_uq` menolak mutasi masuk kedua untuk baris faktur yang sama.
- **Urutan kunci** di semua transaksi: faktur, surat menurut id, lalu batch.
- **Satu sumber isi surat:** server menyusun `letter`, lalu PDF dan pratinjau di layar menampilkannya. Isi yang disahkan dibaca dari `purchase_order_documents`, bukan dari master.
- **Rekonsiliasi:** `orders_off_receipts` di pemeriksaan backup dan uji restore harus 0.

Kode: `server/src/modules/purchase-orders/`, `server/src/db/schema/procurement.ts`, `src/components/purchases/Order*.jsx`, `LinkOrdersModal.jsx`, dan `src/components/documents/OrderLetter.jsx`.

## 8. Migration

`0004_purchase_orders.sql` hanya menambah: empat tabel di atas, empat sequence nomor, golongan di `medicines`, pernyataan pemeriksaan format di `pharmacy_settings`, tautan di `purchase_invoice_items`, serta trigger dan indeksnya. Migration lama tidak diubah.

- Data lama tetap sama; `migration.test` membandingkan delapan tabel sebelum dan sesudahnya. Semua obat lama mulai tanpa golongan.
- Migration gagal dan tidak mengubah apa pun bila sudah ada dua mutasi masuk untuk satu baris faktur. Periksa datanya dulu bila itu terjadi.
- Server versi lama menolak skema ini. Untuk mundur, ikuti `DEPLOYMENT.md` bagian 8, "Kembali ke versi lama". Backup yang dibuat sebelum migration ini tetap bisa dipulihkan dengan versi baru.
- `deploy/nginx/apotek.conf` ikut berubah (`client_max_body_size 12m`) dan harus dipasang ulang di server. Tanpa itu, lampiran di atas sekitar 750 KB ditolak.
- Hak `purchase_orders.read`, `.create`, dan `.approve` ditambahkan otomatis untuk admin dan apoteker.

## 9. API

Parameter dan isinya ada di [API.md](API.md), bagian **Surat pesanan**; bentuk datanya di [DATA_CONTRACT.md](DATA_CONTRACT.md).

| Endpoint | Gunanya |
| :-- | :-- |
| `GET`, `POST /purchase-orders` | Daftar dengan saringan; membuat surat digital atau mencatat surat manual |
| `GET`, `PATCH /purchase-orders/:id` | Detail; mengganti isi draf |
| `POST /purchase-orders/:id/submit`, `/return`, `/approve`, `/order`, `/revise`, `/cancel` | Perubahan status |
| `GET /purchase-orders/:id/history` | Riwayat perubahan |
| `GET /purchase-orders/:id/letter`, `/letter-pdf` | Isi surat dan PDF-nya; `?revision=` untuk revisi lama |
| `POST /purchase-orders/:id/attachments`, `GET .../:attachmentId`, `POST .../:attachmentId/remove` | Lampiran |
| `GET /purchase-order-templates/:type`, `/:type/pdf` | Contoh format bertanda SAMPLE |
| `POST /purchase-invoices/:id/order-links` | Menautkan baris faktur ke surat |
| `POST /settings/pharmacy-profile/verify-order-letters` | Pernyataan bahwa identitas dan format sudah diperiksa |

## 10. Kriteria penerimaan dan bukti

Berkas `*.test` ada di `server/tests`, dan `*.spec` di `e2e`.

| Kriteria | Bukti |
| :-- | :-- |
| Empat jenis surat bisa dibuat, dilihat, dan diunduh sebagai PDF | `purchase-orders.test`, `procurement.spec` |
| Alur digital dan manual sesuai urutannya; hanya yang berhak mengesahkan bisa memakai jalan pintasnya | `purchase-orders.test`, `procurement.spec` |
| Hanya yang berhak yang bisa melihat, membuat, dan mengesahkan | `purchase-orders.test`, `rbac.test` di setiap endpoint, `procurement.spec` |
| Nomor unik per jenis dan tahun; kiriman ulang tidak membuat surat kedua | `purchase-orders.test` |
| Lampiran berbahaya, rusak, atau terlalu besar ditolak | `order-letter.test`, `purchase-orders.test`, `procurement.spec` |
| Surat yang disahkan tidak berubah; revisi menyimpan isi lama | `purchase-orders.test`, juga langsung di database |
| Satu surat untuk beberapa faktur, bertahap, dengan satuan berbeda | `purchase-orders.test`, `procurement.spec` |
| Faktur ganda, permintaan berulang, dan dua perangkat tidak menggandakan barang | `purchase-orders.test`, `migration.test` |
| Jumlah diterima sama dengan faktur, dan stok sama dengan mutasinya | Diperiksa setelah semua skenario di `purchase-orders.test`; `backup.test` |
| PDF banyak halaman dan nama panjang | `purchase-orders.test` dengan 80 baris. 80 PDF dan 86 hasil cetak browser diperiksa otomatis: tidak ada baris hilang, dan tanda tangan selalu bersama obat terakhir |
| Tampilan ponsel, laptop, dan aksesibilitas WCAG AA | `layout.spec` |
| Pengesahan, PDF, dan lampiran berjalan di aplikasi Windows dan Android | `desktop.spec`, `android.spec`, `uat.spec` |
| Pembelian, stok, dan hak akses yang lama tetap benar | Seluruh tes lama diulang |
| Backup dari versi sebelumnya bisa dipulihkan dengan versi ini | `migration.test` |
| Lampiran 8 MB lolos dari Nginx | Diuji dengan konfigurasi `deploy/nginx` di Nginx 1.30.9: berkasnya sama setelah diunduh lagi. Dengan konfigurasi lama, 3 MB sudah ditolak |
| Aplikasi versi lama tetap berjalan dengan server baru | Tes E2E lama terhadap server baru: 40 lulus. 1 gagal hanya karena daftar obat contoh kini dua halaman |

Hasil pada kode rilis 1.0.0, 30 Desember 2026:

| Pengujian | Hasil | Sebelum surat pesanan |
| :-- | :-- | :-- |
| Server, dengan PostgreSQL sungguhan | 353 lulus, 0 gagal | 290 lulus |
| Antarmuka | 63 lulus, 0 gagal | 62 lulus |
| E2E browser, build production | 49 lulus, 0 gagal | 41 lulus |

Tes untuk aplikasi di folder `e2e` butuh aplikasi yang terpasang, jadi dijalankan di GitHub Actions. Apoteker mengesahkan surat, menyimpan PDF-nya lewat dialog simpan bawaan sistem, lalu melampirkan foto dan PDF ke surat manual lewat pemilih berkas bawaan sistem. SHA-256 berkas di server sama dengan aslinya.

| Aplikasi | Hasil |
| :-- | :-- |
| Aplikasi Windows dari installer, di Windows Server 2025 | Lulus |
| APK debug, di emulator Android 17 | Lulus |

APK UAT dan installer UAT Windows terakhir dibangun **sebelum** perbaikan UAT ini, jadi alurnya masih yang lama.

Membuat surat digital dari awal, menerima barang bertahap, dan hak akses kasir serta dokter baru diuji di browser, belum di dalam aplikasi terpasang.
