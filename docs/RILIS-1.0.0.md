# Rilis 1.0.0

Untuk pemilik apotek, apoteker penanggung jawab (APJ), dan pengelola server. Keadaan 30 Desember 2026.

**Status: NO-GO untuk production.** Kodenya siap menjadi kandidat rilis, tetapi server online, berkas resmi, dan UAT online belum ada karena menunggu hal di bagian 5.

## 1. Isi rilis

| | |
| :-- | :-- |
| Branch | `release/v1.0.0`, lanjutan dari `feature/backend-pharmacy-system` dan `feature/procurement-01-hybrid-po` |
| Versi | 1.0.0 di aplikasi, server, Windows, dan Android |
| Identitas aplikasi | `com.rakkun.apotek`, nama tampilan Mandala Medika |
| Database | PostgreSQL 17, migration `0000` sampai `0004`. Rilis ini tidak menambah migration setelah surat pesanan |
| Yang berubah sejak surat pesanan | Perbaikan UAT dari pemilik, pengesahan surat hanya oleh yang berhak, aturan pakai bersama, dan jalur rilis otomatis |

Yang sengaja tidak ada di aplikasi 1.0.0: penjualan tanpa resep, resep bulanan, retur sebagian, dan impor data lama. Alasannya ada di [DECISIONS.md](DECISIONS.md) (B12, B50, B51).

## 2. Berkas rilis

Tag `v1.0.0-rc.1` membuat semua berkas dari satu commit. Commit, alamat API, status tanda tangan, dan SHA-256 tiap berkas tertulis di `manifest.json` dan `SHA256SUMS` yang ikut diunduh, jadi tidak disalin ke sini.

| Berkas | Tanda tangan |
| :-- | :-- |
| `mandala-medika-server-1.0.0-rc.1.tar.gz` | Diperiksa lewat checksum |
| `mandala-medika-1.0.0-rc.1-setup.exe` | Belum ada sertifikat, jadi Windows menampilkan peringatan |
| `mandala-medika-1.0.0-rc.1.apk` | Kunci milik apotek, dari secret GitHub |

**Tag `v1.0.0-rc.1` belum dibuat**, karena butuh domain dan kunci Android. Jalurnya sudah dibuktikan dengan tag `uji-rilis-*`, yang memakai alamat palsu dan kunci sekali pakai. Berkas dari tag itu tidak untuk dipasang.

## 3. Pemisahan lingkungan

| | Lokal | Staging | Production |
| :-- | :-- | :-- | :-- |
| Gunanya | Pengembangan dan latihan di laptop | UAT online | Pelayanan apotek |
| Data | Fiktif | Fiktif | Asli, mulai dari kosong |
| Tempat | Laptop | `/opt/apotek-staging`, database `apotek_staging`, port 8081 | `/opt/apotek`, database `apotek`, port 8080 |
| Sambungan | HTTP di Wi-Fi sendiri | HTTPS | HTTPS |
| Aplikasi | Mandala Medika **UAT** (`com.rakkun.apotek.uat`) | Mandala Medika 1.0.0 | Berkas yang sama dengan staging |
| Akun | `*.demo` | `*.demo`, kata sandi acak | Dibuat admin, tanpa akun bawaan |
| Rahasia | Dibuat di laptop | Dibuat acak oleh `siapkan.sh` | Dibuat acak lagi, berbeda dari staging |

Yang menjaga pemisahannya:

| Pengaman | Bukti |
| :-- | :-- |
| Server production menolak menyala dengan rahasia contoh atau alamat tanpa HTTPS | `config.test` |
| Data contoh hanya bisa dibuat di database kosong yang namanya memuat `dev`, `demo`, `staging`, `uat`, atau `e2e` | Tes server |
| Aplikasi rilis menolak HTTP, mode demo, dan kolom alamat server | `build.spec`, dan pemeriksaan isi APK di `rilis.yml` |
| Surat pesanan bertanda SAMPLE sampai apoteker menyatakan identitas dan formatnya benar, dan kembali SAMPLE bila identitasnya berubah | `purchase-orders.test` |
| Dokter tidak menerima harga beli, markup, atau laba dari server | `master-data.test`, `inventory.test`, `reports.test` |

## 4. Gerbang rilis

| Gerbang | Status | Keterangan |
| :-- | :-- | :-- |
| Kode dan migration konsisten | **PASS** | `/health/ready` menjawab 503 bila skema database berbeda dari kodenya, dan `rilis.sh` lalu kembali ke versi lama |
| CI lulus | Lihat [PR #3](https://github.com/inouerakan/apotek/pull/3) | Harus hijau di commit yang diberi tag |
| VPS HTTPS dapat diakses | **PENDING OWNER** | Belum ada VPS dan domain |
| Database dan backup berfungsi | **PASS** di CI, **PENDING OWNER** di VPS | Backup, enkripsi, dan uji restore 40 tabel lulus. Salinan di luar server belum aktif |
| EXE dan APK dibangun dan dipasang | **PASS** untuk build uji, **PENDING OWNER** untuk build resmi | Keduanya terpasang dan terbuka di Windows Server dan emulator Android |
| Tidak ada masalah Critical atau High | **PASS**, tidak ada yang diketahui | Risiko yang tersisa ada di [ACCEPTANCE.md](ACCEPTANCE.md) bagian 2 |
| UAT online | **PENDING OWNER/APJ** | 54 langkah di [UAT-CHECKLIST.md](UAT-CHECKLIST.md) |
| Perangkat fisik: ponsel, printer struk, printer A4 | **PENDING OWNER** | Belum pernah diuji |
| Format surat pesanan, surat resep, salinan resep, struk | **PENDING APJ** | Contoh suratnya ada di [contoh-surat](contoh-surat) |

| Keputusan | Syaratnya |
| :-- | :-- |
| **NO-GO** (sekarang) | Ada gerbang yang belum terpenuhi |
| **CONDITIONAL GO** untuk UAT online | VPS HTTPS menyala, uji restore di VPS lulus, serta EXE dan APK resmi terpasang |
| **GO** production | Semua langkah wajib UAT online lulus, lalu disetujui tertulis oleh pemilik dan APJ |

## 5. Yang ditunggu

| Dari | Yang dibutuhkan | Untuk |
| :-- | :-- | :-- |
| Pemilik | VPS Ubuntu 24.04 kosong, beserta alamat IP dan akses SSH dengan kunci | Pemasangan server |
| Pemilik | Domain yang A record-nya mengarah ke VPS | HTTPS, dan alamat di dalam EXE dan APK |
| Pemilik | Kunci Android dan empat pengaturan GitHub ([DEPLOYMENT.md](DEPLOYMENT.md) bagian 3) | APK resmi |
| Pemilik | Public key backup `age1...`. Private key-nya disimpan sendiri di dua tempat | Backup terenkripsi |
| Pemilik | Akun dan folder Google Drive untuk backup | Salinan di luar server |
| Pemilik | Tempat penyimpanan rilis yang privat | Pembagian EXE dan APK ke petugas |
| Pemilik | 21 konfirmasi di [DECISIONS.md](DECISIONS.md), termasuk SIA dan SIPA resmi | Production |
| APJ | 13 keputusan di [PROCUREMENT-01.md](PROCUREMENT-01.md) bagian 4 dan persetujuan format dokumen | Surat tanpa tanda SAMPLE |

## 6. Rollback

`rilis.sh` membuat backup sebelum mengubah apa pun, dan kembali ke versi lama bila versi baru gagal menyala. Cara kembali untuk server, web, Windows, dan Android ada di [DEPLOYMENT.md](DEPLOYMENT.md) bagian 8. Pemulihan data ada di [BACKUP-RESTORE.md](BACKUP-RESTORE.md) bagian 5.
