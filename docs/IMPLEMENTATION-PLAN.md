# Rencana Implementasi: Apotek Mandala Medika

Sumber kebutuhan: [SDD-BACKEND.md](SDD-BACKEND.md). Keputusan dan asumsi: [DECISIONS.md](DECISIONS.md). Kontrak data: [DATA_CONTRACT.md](DATA_CONTRACT.md).

Branch kerja: `feature/backend-pharmacy-system` (dari `main` @ `d882ed1`). Tidak ada push, merge, atau deploy production tanpa persetujuan owner.

---

## 1. Hasil audit repository (Phase 0)

### 1.1 Yang sudah ada dan dipertahankan

| Area | Kondisi | Keputusan |
| :-- | :-- | :-- |
| UI kit `src/components/ui/` | Lengkap (Button, Modal, Drawer, Card, Input, Stepper, DatePicker, Toast, dst.) | Dipakai ulang untuk semua layar baru |
| Halaman Resep, Pasien, Obat, Histori, Ringkasan | Berfungsi penuh dengan data MOCK | Diadaptasi, bukan ditulis ulang |
| `src/services/*` | Facade dengan driver `MOCK \| HTTP \| TAURI` | Dipertahankan; default menjadi `HTTP`, `MOCK` hanya untuk demo/dev |
| `CopyPrescriptionDocument.jsx` | Template salinan resep (apograph) | Diadaptasi ke data server |
| `src/utils/platform.js` | Tanggal WIB, ekspor CSV/XLSX, portal cetak | Diperluas (ukuran kertas, proteksi formula CSV) |
| `src-tauri/` | Shell Tauri 2 bawaan template | Dikonfigurasi untuk Windows + Android |

### 1.2 Celah yang ditemukan

| # | Temuan | Ditangani di |
| :-- | :-- | :-- |
| 1 | Belum ada backend, tes, linter, maupun CI | Phase 1 |
| 2 | Identitas apotek contoh (alamat, SIA, SIPA, apoteker) di `src/services/config.js` ikut tercetak di dokumen | Phase 3 dan 9: server menjadi sumber; contoh hanya untuk MOCK |
| 3 | Nama petugas berupa teks bebas dari client | Phase 2 dan 9: diambil dari akun login |
| 4 | Pasien dikenali lewat NIK (wajib) | Phase 3 dan 9: No. RM menjadi identitas utama, NIK opsional |
| 5 | Status resep `EXHAUSTED` tidak cocok dengan status SDD | Phase 5 dan 9: UI memakai status SDD |
| 6 | Salinan resep memakai `created_at` sebagai tanggal resep | Phase 5: memakai `prescription_date` |
| 7 | Pembelian hanya satu obat per submit, tanpa supplier/batch/kedaluwarsa | Phase 4 dan 9 |
| 8 | Stok hanya satu angka; tidak ada batch, ledger, atau FEFO | Phase 4 |
| 9 | Jumlah obat hanya bilangan bulat | Phase 9: mengikuti presisi satuan |
| 10 | Belum ada harga, POS, struk, maupun biaya konsultasi | Phase 3 dan 6 |
| 11 | `apiClient.js` belum menangani token, 401/403/429, dan `Idempotency-Key` | Phase 9 |
| 12 | Ekspor CSV belum terlindung dari formula injection | Phase 7 dan 9 |
| 13 | Tauri: `csp: null`, command `greet` sisa template, belum ada penyimpanan rahasia dan proyek Android | Phase 9 |
| 14 | Origin dev adalah port **1420**, bukan 5173 seperti contoh SDD | Phase 1: allowlist CORS dari env |

### 1.3 Baseline sebelum perubahan

| Pemeriksaan | Hasil aktual (28 Des 2026) |
| :-- | :-- |
| `npm ci` | Sukses, 86 paket |
| `npm run build` | Sukses, 1,09 s; bundel utama 515,79 kB (peringatan >500 kB sudah ada sejak awal) |
| Tes/lint | Tidak ada di repository |

### 1.4 Lingkungan pengembangan

Node 24.13.0 LTS, npm 11.6.2, PostgreSQL 17.6 (binary portabel; Docker Compose juga disediakan), TypeScript 6.0.x. TypeScript 7 tidak dipakai karena `typescript-eslint` 8.77 mensyaratkan `<6.1.0`.

---

## 2. Arsitektur target

```text
React (web / Tauri Windows / Tauri Android)
   └─ src/services/*  (facade, satu apiClient)
        └─ HTTPS /api/v1
             └─ Fastify modular monolith (server/)
                  ├─ plugins: request-id, auth+RBAC, CORS, rate limit, error handler
                  ├─ modules: routes → service → repository
                  ├─ jobs: backup terjadwal, ekspor, pembersihan
                  └─ PostgreSQL (satu-satunya sumber kebenaran)
```

Aturan struktur yang ditegakkan:

- Semua route didaftarkan lewat satu helper yang **mewajibkan** deklarasi akses (`public`, `authenticated`, atau kode permission). Route tanpa deklarasi membuat server gagal start.
- Service tidak mengenal objek Fastify. Repository tidak memutuskan permission.
- Uang memakai `bigint` rupiah; jumlah memakai bilangan bulat per-seribu. Tidak ada `float` dalam perhitungan.
- Ledger stok dan audit bersifat append-only, dijaga trigger database.

---

## 3. Peta perubahan per file

### 3.1 Backend baru (`server/`)

| Path | Isi | Phase |
| :-- | :-- | :-- |
| `package.json`, `tsconfig*.json`, `eslint.config.js`, `vitest.config.ts`, `drizzle.config.ts`, `.env.example` | Proyek dan alat bantu | 1 |
| `src/app.ts`, `src/server.ts` | Perakitan aplikasi dan entrypoint | 1 |
| `src/config/` | Validasi environment | 1 |
| `src/db/schema/`, `src/db/migrations/`, `src/db/client.ts`, `src/db/seed*.ts`, `src/db/grants.ts` | Skema, migration, seed, hak akses role DB | 1 |
| `src/common/` | Error, uang, jumlah, tanggal WIB, pagination, idempotency, transaksi, route helper | 1 |
| `src/plugins/` | Auth, error handler, keamanan HTTP | 1–2 |
| `src/scripts/` | `migrate`, `create-admin`, `backup`, `restore`, `restore-check` | 1, 8 |
| `src/modules/auth`, `users`, `audit` | Login, sesi, user/role, audit | 2 |
| `src/modules/patients`, `doctors`, `medicines`, `pricing`, `suppliers`, `pharmacy-settings` | Master data dan harga | 3 |
| `src/modules/purchases`, `inventory` | Faktur, batch, ledger, FEFO, penyesuaian, rekonsiliasi | 4 |
| `src/modules/prescriptions` | Resep, siklus bulanan, histori aturan pakai, data cetak | 5 |
| `src/modules/sales`, `dispensing` | POS, penyerahan, void, biaya konsultasi, data struk/apograph | 6 |
| `src/modules/reports`, `exports` | Dashboard, laporan, PDF/XLSX/CSV | 7 |
| `src/modules/backups`, `src/jobs/` | Backup terenkripsi, retensi, Drive, jadwal | 8 |
| `tests/` | Unit, integrasi (PostgreSQL asli), konkurensi, keamanan | 1–8 |

### 3.2 Frontend (diubah)

| File | Perubahan | Phase |
| :-- | :-- | :-- |
| `src/services/config.js` | Default `HTTP`; build production gagal bila `MOCK`; identitas contoh hanya untuk MOCK | 9 |
| `src/services/apiClient.js` | Token, refresh tunggal bersama, penanganan 401/403/409/422/429/5xx, `Idempotency-Key`, status koneksi, cache baca | 9 |
| `src/services/patientService.js`, `medicineService.js`, `prescriptionService.js`, `dispensingService.js`, `dashboardService.js`, `pharmacyProfileService.js` | Mengikuti endpoint dan nama field SDD | 9 |
| `src/services/{auth,user,doctor,pricing,supplier,purchase,inventory,sales,report,export,backup}Service.js` | Baru | 9 |
| `src/services/store.js`, `src/mocks/seedData.js` | Penyesuaian nama field agar MOCK tetap jalan | 9 |
| `src/App.jsx`, `src/components/layout/AppShell.jsx` | Login guard, navigasi sesuai permission, banner offline | 9 |
| `src/pages/Prescriptions.jsx` dan `components/prescriptions/*` | Tanggal resep, dokter, jadwal bulanan, saran aturan pakai, pembayaran saat penyerahan | 9 |
| `src/pages/Patients.jsx`, `PatientFormModal.jsx` | No. RM utama, NIK opsional, arsip | 9 |
| `src/pages/Medicines.jsx`, `MedicinePurchaseModal.jsx` | Master, harga, filter stok, batch; faktur multi-item | 9 |
| `src/pages/History.jsx`, `Dashboard.jsx` | Transaksi dan KPI sesuai role | 9 |
| `src/components/print/*` | Surat resep, struk 58/80 mm; salinan resep diadaptasi | 9 |
| `src/pages/{Login,Pos,Purchases,Reports,Settings}.jsx` | Baru | 9 |
| `src/utils/platform.js`, `src/index.css` | Cetak per ukuran kertas, proteksi formula CSV | 9 |

### 3.3 Platform, deployment, dokumentasi

| Path | Perubahan | Phase |
| :-- | :-- | :-- |
| `src-tauri/` | CSP, ukuran jendela, penyimpanan token di brankas OS, proyek Android | 9 |
| `docker-compose.yml`, `.env.example`, `.gitignore`, `package.json` | Dev DB, orkestrasi skrip, pengecualian file rahasia | 1 |
| `deploy/` | Compose production, Nginx, provisioning role DB | 10 |
| `docs/API.md`, `DEPLOYMENT.md`, `BACKUP-RESTORE.md`, `UAT-CHECKLIST.md`, `OPERATIONS.md` | Baru | 7–10 |

---

## 4. Urutan kerja dan pintu keluar tiap fase

| Phase | Selesai bila |
| :-- | :-- |
| 0 Audit | Dokumen ini, `DECISIONS.md`, dan `DATA_CONTRACT.md` di-commit |
| 1 Fondasi | Server boot, health check lulus, migration dari database kosong, tes lulus |
| 2 Auth/RBAC/audit | Tes matriks permission lulus; batasan dokter dan kasir terbukti |
| 3 Master dan harga | Endpoint lengkap; field harga tersaring per permission |
| 4 Pembelian dan stok | Tes integrasi dan balapan stok lulus |
| 5 Resep | Tes isolasi dokter lulus |
| 6 POS dan penyerahan | Tes konkurensi, idempotency, dan perhitungan lulus |
| 7 Laporan/ekspor | Tes isi dan format ekspor lulus |
| 8 Backup/restore | Restore drill ke database terpisah berhasil dan dicatat |
| 9 Frontend dan platform | E2E lulus di browser; `.exe` dan `.apk` dibangun bila toolchain memungkinkan |
| 10 Handoff | Dokumen deployment, UAT, operasi; daftar risiko dan konfirmasi owner |

---

## 5. Catatan hasil aktual per fase

Bagian ini diisi setelah tiap fase dijalankan, dengan angka dari output perintah sebenarnya.

### Phase 0: selesai

- Audit seluruh frontend, dokumen, dan `src-tauri/` selesai; tidak ada kode fitur yang diubah.
- Baseline build frontend: sukses (lihat 1.3).

### Phase 1, fondasi backend: selesai

| Hal | Hasil aktual |
| :-- | :-- |
| Migration | `0000_extensions`, `0001_init` (36 tabel), `0002_integrity` (larangan harga tumpang tindih, trigger append-only). Dijalankan dari database kosong dan diulang tanpa perubahan |
| Endpoint | `GET /health/live`, `GET /health/ready` |
| Boot | Hasil `npm run build` dijalankan dengan `NODE_ENV=production`; `/health/ready` menjawab 200. Konfigurasi tidak aman (origin HTTP, secret contoh) membuat server menolak start |
| Admin pertama | `npm run admin:create` diuji pada database pengembangan |
| CI | `.github/workflows/ci.yml` ditulis. Baru berjalan setelah branch di-push; hasilnya di Phase 10 |

### Phase 2, auth, pengguna, role, audit: selesai

| Hal | Hasil aktual |
| :-- | :-- |
| Endpoint | 6 auth, 9 pengguna/role/permission, 1 audit |
| Tes | 74 lulus, 0 gagal (7 berkas): perhitungan eksak, tanggal WIB, konfigurasi, integritas DB, sesi, matriks permission semua role × semua endpoint |
| Typecheck, lint | Bersih |
| Bug yang ditemukan tes | Rotasi refresh token menyalin `id` sesi lama (diperbaiki); deteksi pemakaian ulang token terlalu luas (diperbaiki) |

### Phase 3, data master dan harga: selesai

| Hal | Hasil aktual |
| :-- | :-- |
| Endpoint | 34: pasien 6, dokter 3, supplier 3, pengaturan apotek 4, obat/kategori/satuan 14, harga 4 |
| Tes | 103 lulus, 0 gagal (9 berkas). Termasuk 12 pasien didaftarkan bersamaan tanpa No. RM ganda, dan pembuktian bahwa respons untuk dokter tidak memuat harga sama sekali |

### Phase 4, pembelian dan persediaan: selesai

| Hal | Hasil aktual |
| :-- | :-- |
| Endpoint | 16: faktur pembelian 6, persediaan 10 |
| Tes | 126 lulus, 0 gagal (11 berkas) |
| Skenario kritis yang diuji | Draf tidak mengubah stok; kegagalan di baris kedua membatalkan seluruh faktur; posting ditekan 4 kali bersamaan → stok masuk sekali; dua hasil opname atas saldo yang sama → satu ditolak; batch kedaluwarsa keluar dari stok tepat pada pergantian hari WIB; ledger seimbang dengan batch setelah semua skenario, dan perubahan di luar ledger terdeteksi |
| Alokasi FEFO | 2.000 kombinasi acak: tidak ada alokasi berlebih, tidak ada baris yang terpenuhi sebagian |

### Phase 5, resep dan jadwal bulanan: selesai (backend)

| Hal | Hasil aktual |
| :-- | :-- |
| Endpoint | 13: resep 11, riwayat resep pasien 1, saran aturan pakai 1 |
| Tes | 156 lulus, 0 gagal (13 berkas) |
| Skenario kritis yang diuji | Dokter lain mendapat 404 di setiap jalur (baca, cetak, ubah, batal, lanjutkan) walau tahu UUID-nya; kasir hanya melihat resep yang siap diserahkan dan tanpa catatan dokter; dua perubahan dari versi yang sama → satu ditolak; kedaluwarsa tepat pada pergantian hari WIB; usulan bulan berikutnya tidak membuat resep; 400 akhir periode berturut-turut menghasilkan periode lanjutan yang sah |
| Belum | Tampilan dokter dikerjakan bersama integrasi frontend (Phase 9) |

### Phase 6, kasir, penyerahan, void, dokumen: selesai (backend)

| Hal | Hasil aktual |
| :-- | :-- |
| Endpoint | 11: penjualan 6, penyerahan 4, pencatatan cetak 1 |
| Tes | 205 lulus, 0 gagal (16 berkas), dijalankan dua kali. Pada putaran pertama dua tes gagal karena cacat di tesnya sendiri (urutan log saat jam tes diputar mundur; hasil balapan yang punya dua urutan sah) dan sudah diperbaiki |
| Balapan stok (SDD §16.4) | 2 kasir × 5 unit terakhir → tepat 1 berhasil. 25 perangkat berebut 10 unit → tepat 10 berhasil, tidak ada batch negatif |
| Balapan resep (SDD §16.4) | 2 petugas × 5 sisa terakhir → tepat 1 berhasil, status `COMPLETED`, 1 penyerahan |
| Kirim ulang (SDD §16.4) | Kunci sama dikirim 5 kali → 1 transaksi, 1 set mutasi, jawaban identik; isi berbeda atau pengguna lain → `IDEMPOTENCY_CONFLICT` |
| Rollback | Kegagalan buatan setelah struk, baris, dan pembayaran ditulis → tidak ada baris tersisa, dan percobaan ulang dengan kunci yang sama berhasil |
| Void | Stok kembali ke batch asal; kuota, status, dan biaya konsultasi resep pulih; void ganda ditolak; void dan penyerahan bersamaan tidak macet |
| Invarian akhir | Ledger = sisa batch; kuota resep = jumlah penyerahan sah, setelah semua skenario |

### Phase 7, ringkasan, laporan, ekspor: selesai (backend)

| Hal | Hasil aktual |
| :-- | :-- |
| Endpoint | 10: ringkasan 2, laporan 4, ekspor 4. Total 100 endpoint, terdokumentasi di `docs/API.md` yang dibuat dari kode; tes gagal bila dokumennya usang |
| Tes | 237 lulus, 0 gagal (18 berkas) |
| Kecocokan angka | Jumlah per hari = per kasir = ringkasan; jumlah per obat = subtotal; uang per metode setelah kembalian = grand total; laba per obat − diskon transaksi = laba kotor; saldo akhir laporan stok = stok saat ini |
| Laba historis | Harga pokok master diubah setelah penjualan → laba periode lama tidak berubah |
| Batas akses | Kasir hanya melihat penjualannya; dokter hanya resepnya; laba `403` untuk apoteker, kasir, dokter. Kolom harga pokok dan laba tidak ada di berkas ekspor bagi yang tidak berhak |
| Berkas ekspor | 7 jenis × 3 format berhasil dibuat; XLSX dibaca ulang dan totalnya cocok; checksum cocok; rumus di CSV dinetralkan; unduhan ditolak untuk orang lain, setelah kedaluwarsa, dan setelah izin dicabut |
| Beban | Dibuat di worker thread dari hasil build production: PDF 3.000 baris 1,4 detik, XLSX 50.000 baris 2,0 detik, jeda terlama thread utama 13 ms |
| Diperbaiki saat pengujian | Label "Total" di kolom waktu menggagalkan PDF; angka dan nomor struk terpotong ke baris berikutnya di PDF |

### Phase 8, backup dan restore: selesai (backend)

| Hal | Hasil aktual |
| :-- | :-- |
| Endpoint | 7: backup 4, uji restore 2, status sistem 1. Total 107. Restore sengaja tidak punya endpoint |
| Tes | 283 lulus, 0 gagal (23 berkas), memakai `pg_dump` dan `pg_restore` 17 sungguhan |
| Restore CLI | Backup database pengembangan dipulihkan lewat tiga jalur: `restore`, `restore:check`, dan tanpa aplikasi (`tar` + `age` 1.2.1 resmi + `pg_restore`). Isi 37 tabel dibandingkan per baris: identik, kecuali status baris backup itu sendiri |
| Uji restore otomatis | 9 langkah lulus dalam 2,5 detik, termasuk migration, login, dan 12 modul. Database dan role sementara terhapus |
| Konsistensi saat dipakai | Kasir terus menjual selama backup berjalan → hasil restore tetap cocok dengan manifest |
| Penolakan | Private key salah, berkas rusak satu bit, berkas terpotong, database yang sudah berisi, dan database yang sedang dipakai aplikasi |
| Kerahasiaan | Nama dan NIK pasien uji tidak ditemukan di berkas backup; unduhan khusus admin dan tercatat di audit |
| Google Drive | Diuji dengan server tiruan: login akun biasa (PKCE), service account, jawaban hilang tanpa berkas ganda, layanan mati lalu menyusul, salinan rusak dibuang dan dikirim ulang. **Belum diuji dengan akun Google asli** (belum ada kredensial) |
| Jadwal | Hasil build production dinyalakan dengan jadwal aktif → membuat satu backup sendiri |
| Migration | Database dari versi skema sebelumnya yang sudah berisi data naik ke versi terbaru tanpa perubahan isi |
| Diperbaiki saat pengujian | `pg_dump` yang gagal dijalankan bisa mematikan server; salinan rusak di Drive tidak pernah bisa pulih; izin Google bisa mati setelah 7 hari bila panduannya tidak menyebut status *In production* |
| Belum | Halaman Backup di aplikasi (Phase 9) |

### Phase 9, integrasi antarmuka, aplikasi Windows dan Android: selesai

| Hal | Hasil aktual |
| :-- | :-- |
| Antarmuka | Semua halaman memakai API: Kasir, Resep, Pasien, Obat dan stok, Pembelian, Histori, Ringkasan, Laporan, Pengaturan. Mode `MOCK` tinggal untuk demo; build production menolaknya dan tidak memuat data demo (dites) |
| Endpoint | 110, seluruhnya di [API.md](API.md) yang dibuat dari kode |
| Tes server | 288 lulus, 0 gagal (24 berkas) |
| Tes antarmuka | 59 lulus (6 berkas); ESLint bersih di kedua proyek |
| E2E browser | 40 lulus dengan build production, server sungguhan, PostgreSQL sungguhan, dan perangkat berzona waktu WIT: sesi, hak akses, POS, resep sampai penyerahan bertahap, dua perangkat berebut sisa yang sama, void, faktur, resep bulanan, dokumen, ekspor, jaringan putus |
| Kepastian transaksi | Server mati di tengah pembayaran: tidak ada transaksi tercatat. Jawaban hilang: dikirim ulang dengan kunci yang sama dan tercatat satu kali. Koneksi database putus saat menyimpan: dinyatakan belum pasti, bukan gagal |
| Lebar layar dan aksesibilitas | 18 pasangan akun dan halaman di 360, 390, 768, 1280, dan 1440 px: tidak ada yang melebar. axe WCAG 2.2 AA: 0 pelanggaran, termasuk layar masuk dan dialog |
| Dokumen cetak | Struk 58 dan 80 mm, surat resep, dan salinan resep adalah tiga template terpisah. Surat A4 beberapa halaman: kop ada di tiap halaman, tanda tangan selalu bersama butir terakhir. PDF dari server diperiksa halaman demi halaman |
| Windows | E2E lulus pada aplikasi yang dipasang dari installer: masuk, berjualan, tetap masuk setelah dibuka ulang, server lain ditolak CSP, keluar. Installer 2,43 MiB, tanpa hak admin; pemasangan dan pencopotan senyap bersih |
| Android | E2E APK debug lulus di emulator Android 17: masuk, berjualan, jaringan putus, tetap masuk setelah dibuka ulang, keluar. APK rilis (R8 aktif) diuji lewat sentuhan: PDF struk tersimpan ke Downloads, sesi bertahan setelah ditutup paksa, mode pesawat menjadi mode baca lalu pulih |
| APK rilis | ARM 32 dan 64-bit, 14,1 MB, target Android 17, minimal Android 7. Izin hanya internet dan status jaringan. Tidak bisa di-debug, tanpa cadangan otomatis, tanpa HTTP polos, selaras halaman memori 16 KB |
| Volume | Dengan 100.116 transaksi, 30.022 resep, dan 20.028 pasien: ringkasan 7 hari 31 ms, daftar transaksi, resep, dan penyerahan paling lama 11 ms, laporan laba setahun 209 ms (median) |
| Diperbaiki saat pengujian | Ketukan Bayar hilang saat keyboard ponsel terbuka; koneksi database putus dijawab 500 sehingga pengulangan bisa mencatat ganda; index urutan yang tidak pernah dipakai PostgreSQL; pustaka Android belum selaras 16 KB; tombol status 32 px di ponsel |
| Belum diuji | Ponsel fisik, printer struk, dan pemindai barcode sungguhan. Komputer pengembangan tidak punya Visual Studio Build Tools, jadi `.exe` di sana dibangun dengan toolchain GNU. Installer dari toolchain MSVC diuji di CI (Phase 10) |

Laporan gerbang mutu antarmuka: [UI-QUALITY-GATE.md](UI-QUALITY-GATE.md).

### Phase 10, staging, serah terima, dan kesiapan production: selesai, menunggu UAT

Tidak ada deployment ke server publik. Staging dipasang di Ubuntu 24.04 pada komputer pengembangan (WSL), dengan perintah yang sama persis seperti di [DEPLOYMENT.md](DEPLOYMENT.md). Hasilnya dari image akhir (0.1.5), kecuali yang bertanda ¹: itu diukur pada versi uji sebelumnya dan tidak diulang.

| Hal | Hasil aktual |
| :-- | :-- |
| Pemasangan | Seluruh perintah di DEPLOYMENT.md bagian 2 sampai 8 dijalankan. Pemasangan pertama 10 detik. SSH hanya dengan kunci, firewall hanya membuka 22, 80, dan 443 ¹ |
| HTTPS | HTTP dialihkan, hanya TLS 1.2 dan 1.3, CSP dan header keamanan aktif, cookie `HttpOnly; Secure; SameSite=Strict`, origin asing ditolak, alamat IP palsu diabaikan |
| Sertifikat | Terbit dan diperbarui dengan certbot terhadap server ACME uji (Pebble); Nginx memuat ulang sendiri |
| Container | Berjalan sebagai uid 1000, root hanya-baca, tanpa capability, log dibatasi 5 × 10 MB. API tidak memegang akun database istimewa |
| Tes ulang pada kode akhir | Server 288, antarmuka 59, E2E browser 40, E2E browser di staging 38. Semuanya lulus |
| Windows dan Android di staging | 4 skenario lulus dengan build rilis: alur lengkap di masing-masing aplikasi, penjualan di satu perangkat terlihat di perangkat lain, dan tidak ada transaksi saat server mati. Sertifikat yang tidak dipercaya ditolak di keduanya |
| Rilis dan rollback | Rilis versi baru: 2,9 detik tidak terjangkau. Migration gagal: versi lama tidak tersentuh. Versi baru gagal menyala: versi lama dinyalakan lagi, 5,7 detik tidak terjangkau. Kembali ke versi sebelumnya berhasil |
| Gangguan | Database mati di tengah pembayaran: tepat satu transaksi setelah pulih. API dimatikan paksa: kembali dalam 3 detik. Rahasia server diganti: token lama ditolak dan pengguna bisa masuk lagi. Log tidak memuat kata sandi, token, atau data pasien. Server dinyalakan ulang: pulih dalam 6,7 detik ¹ |
| Backup dan restore | Uji restore dari backup staging akhir: 9 langkah lulus, 36 tabel dan 1.716 baris sama, 2,0 detik. Pemulihan bencana menurut [BACKUP-RESTORE.md](BACKUP-RESTORE.md) bagian 5: 13 detik di server yang sama, 14 detik ke server baru, isi identik. Data 100.116 transaksi: backup 17,4 detik, restore 22 detik ¹ |
| Beban di 1 CPU dan 2 GB | 0 permintaan gagal dengan 30 pengguna. Rinciannya di [OPERATIONS.md](OPERATIONS.md) bagian 2 ¹ |
| Gladi UAT | Bagian 1 sampai 6 di [UAT-CHECKLIST.md](UAT-CHECKLIST.md) dijalankan persis seperti tertulis, kecuali 6.4 dan 6.5 yang butuh Google Drive dan private key pemilik ¹ |
| Diperbaiki saat pengujian | Setelah obat terakhir diserahkan di desktop, layar kasir berpindah sendiri ke resep pasien lain. Sekarang tetap di pasien itu dan menyatakan resepnya selesai, dijaga tes di `pharmacy.spec`. Contoh stok menipis ditambahkan ke data staging |
| CI di GitHub | Enam job lulus; isi dan hasilnya di [ACCEPTANCE.md](ACCEPTANCE.md) bagian 3. Tiga di antaranya ditambahkan setelah branch di-push: image server beserta uji restore, installer Windows, dan APK Android |
| Diperbaiki dari CI | Semuanya di tes dan alur kerja, bukan di aplikasi. Pembersihan database tes bisa memutus koneksi yang belum tertutup. Spec Windows dan Android berakhir sebelum WebView-nya tertutup. WebView2 mengabaikan variabel `WEBVIEW2_*` saat dijalankan sebagai administrator. Emulator di runner baru menyala setelah letak AVD ditentukan dan partisi datanya dikecilkan |
| Belum | VPS, domain, dan sertifikat asli; Google Drive asli; ponsel, printer, dan pemindai fisik; tanda tangan UAT. Daftar lengkap dan risikonya di [ACCEPTANCE.md](ACCEPTANCE.md) |
