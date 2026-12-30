# Apotek Mandala Medika

Aplikasi resep, pembayaran, stok, surat pesanan, dan laporan untuk satu apotek. Satu server online dipakai bersama oleh aplikasi web, Windows, dan Android.

| Folder | Isi |
| :-- | :-- |
| `src/` | Antarmuka: React 19, Tailwind CSS 4, Vite |
| `server/` | API: Fastify, TypeScript, Drizzle, PostgreSQL 17 |
| `src-tauri/` | Pembungkus aplikasi Windows dan Android (Tauri 2) |
| `deploy/` | Docker Compose, skrip rilis, konfigurasi Nginx |
| `tests/`, `server/tests/`, `e2e/` | Tes antarmuka, tes server, tes seluruh alur |
| `docs/` | Dokumen, lihat di bawah |

## Menjalankan di komputer sendiri

Butuh Node.js 24 dan Docker.

```bash
npm ci && npm run server:install

cp .env.example .env                  # isi POSTGRES_PASSWORD
cp server/.env.example server/.env    # ganti semua "change-me" dan "replace-with"
docker compose up -d                  # PostgreSQL 17 untuk pengembangan
```

Di `server/.env`, isi juga `ADMIN_DATABASE_URL=postgresql://postgres:POSTGRES_PASSWORD@127.0.0.1:5432/postgres` untuk langkah pertama ini. Lalu dari folder `server/`:

```bash
npm run db:provision     # membuat role dan database
npm run db:migrate       # membuat tabel
npm run db:seed          # data contoh fiktif; mencetak akun dan kata sandinya sekali
npm run dev              # API di http://localhost:8080
```

Di terminal lain dari folder utama, `npm run dev` membuka aplikasi di http://localhost:1420, dan `npm run tauri dev` membukanya sebagai aplikasi Windows.

Tanpa server sama sekali, `VITE_DATA_DRIVER=MOCK npm run dev` menampilkan sebagian halaman dengan data demo. Build production menolak mode ini.

## Tes

```bash
npm test                  # antarmuka
npm run lint
npm run server:check      # typecheck, lint, dan tes server
npm run e2e               # seluruh alur di browser, memakai build production dan server sungguhan
```

Tes server dan E2E butuh `TEST_ADMIN_DATABASE_URL`, yaitu akun superuser PostgreSQL 17 khusus tes. Database-nya dibuat dan dihapus sendiri. Tes tidak pernah memakai data pasien asli.

Aplikasi Windows dan Android ikut dites bila build-nya disebutkan. Keduanya dibangun dengan `ALLOW_LOCAL_API=1` dan `VITE_API_BASE_URL=http://127.0.0.1:8090/api/v1`:

```bash
DESKTOP_APP=src-tauri/target/release/apotek.exe npx playwright test desktop     # dari terminal biasa, bukan administrator
ANDROID_APP=.../app-universal-debug.apk npx playwright test android      # butuh adb dan satu perangkat atau emulator
```

## Dokumen

| Dokumen | Untuk |
| :-- | :-- |
| [docs/RILIS-1.0.0.md](docs/RILIS-1.0.0.md) | Isi dan status rilis 1.0.0, serta hal yang masih ditunggu |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Memasang server, merilis versi baru, membangun aplikasi Windows dan Android |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | Pemantauan, log, dan penanganan masalah |
| [docs/BACKUP-RESTORE.md](docs/BACKUP-RESTORE.md) | Backup, uji restore, dan pemulihan |
| [docs/UAT-CHECKLIST.md](docs/UAT-CHECKLIST.md) | Uji penerimaan oleh pemilik dan petugas apotek |
| [docs/UAT-ANDROID.md](docs/UAT-ANDROID.md) | Mencoba di ponsel Android dengan server di laptop, tanpa VPS |
| [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) | Bukti tiap kriteria penerimaan, yang belum diuji, dan risiko yang tersisa |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Asumsi yang perlu dikonfirmasi pemilik dan keputusan teknis |
| [docs/API.md](docs/API.md) | Daftar endpoint, dibuat dari kode |
| [docs/DATA_CONTRACT.md](docs/DATA_CONTRACT.md) | Bentuk data antara antarmuka dan API |
| [docs/IMPLEMENTATION-PLAN.md](docs/IMPLEMENTATION-PLAN.md) | Hasil audit awal dan hasil tes tiap fase |
| [docs/SDD-BACKEND.md](docs/SDD-BACKEND.md) | Rancangan sistem yang menjadi acuan |
