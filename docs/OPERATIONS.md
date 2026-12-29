# Operasional Server

Untuk pengelola server setelah aplikasi berjalan. Pemasangan dan rilis ada di `docs/DEPLOYMENT.md`, backup dan restore di `docs/BACKUP-RESTORE.md`.

Semua perintah dijalankan sebagai root di `/opt/apotek`.

## 1. Pemeriksaan rutin

| Kapan | Yang diperiksa | Caranya |
| :-- | :-- | :-- |
| Setiap hari kerja | Peringatan sistem | Masuk sebagai admin, buka **Pengaturan → Backup**. Peringatan merah ditangani hari itu juga |
| Terus-menerus | Server hidup | Layanan pemantau dari luar memanggil `https://DOMAIN/health/ready` tiap 5 menit dan mengirim pesan bila jawabannya bukan 200 |
| Setiap minggu | Disk, memori, kesalahan | Perintah di bagian 2 dan 3 |
| Setiap bulan | Pembaruan keamanan | Bagian 5 |
| Setiap bulan | Ukuran lampiran surat pesanan | Bagian 2 |
| Setiap 3 bulan | Uji restore | `docs/BACKUP-RESTORE.md` bagian 4 |

`/health/live` menjawab selama proses API hidup. `/health/ready` juga memeriksa database dan versi skemanya, jadi pakai yang ini untuk pemantauan.

Peringatan di aplikasi hanya terlihat bila ada admin yang membukanya. Karena itu pemantau dari luar tetap diperlukan.

## 2. Keadaan server

```bash
docker compose ps                    # db dan api harus "healthy"
docker stats --no-stream             # memori dan CPU tiap container
df -h / && free -h && uptime         # disk, memori, beban prosesor
du -sh /var/lib/apotek/*             # ukuran backup dan ekspor
```

### Kemampuan VPS 1 vCPU dan 2 GB

Diukur 29 Desember 2026. Database, API, dan Nginx bersama-sama dibatasi 1 CPU dan 2 GB tanpa swap, dengan isi 100.116 transaksi, 30.022 resep, dan 20.028 pasien fiktif. Setiap pengguna melakukan satu tindakan kira-kira tiap detik, jauh lebih sering daripada petugas sungguhan.

| Beban | Menyimpan transaksi, median / p95 | Mencari obat, median / p95 | Gagal |
| :-- | :-- | :-- | :-- |
| 10 pengguna | 70 / 212 ms | 12 / 95 ms | 0 dari 1.135 |
| 10 pengguna, sambil backup dan ekspor 49.000 baris | 203 / 698 ms | 69 / 384 ms | 0 dari 1.058 |
| 30 pengguna | 205 / 900 ms | 88 / 645 ms | 0 dari 2.306 |

Memori proses paling tinggi 380 MB. Prosesor VPS murah bisa lebih lambat daripada komputer uji, jadi yang menentukan tetap waktu jawab di bagian 3.

### Kapan VPS perlu dinaikkan

Aplikasi memberi peringatan pada batas berikut. Bila satu peringatan muncul berulang selama seminggu di jam ramai, naikkan ke 2 vCPU dan 4 GB RAM.

| Ukuran | Peringatan | Genting |
| :-- | :-- | :-- |
| Disk terpakai | lebih dari 70% | lebih dari 85% |
| Memori terpakai | lebih dari 90% | |
| Beban prosesor, rata-rata 15 menit | lebih dari 90% | |
| Koneksi database | lebih dari 80% | |
| Waktu jawab (bagian 3) | p95 di atas 1 detik | |

Setelah VPS dinaikkan, naikkan juga `shared_buffers`, `mem_limit`, dan `--max-old-space-size` di `compose.yml`, lalu jalankan `docker compose up -d --wait`.

### Lampiran surat pesanan

Foto dan PDF surat pesanan disimpan di database, jadi ikut di setiap backup. Backup terjadwal yang tersimpan sekitar 40 berkas, sehingga **setiap 100 MB lampiran memakan kira-kira 4 GB** di server, dan sebanyak itu lagi di Google Drive.

```bash
docker compose exec db psql -U postgres -d apotek -c \
  "select count(*) as lampiran, pg_size_pretty(coalesce(sum(size_bytes), 0)) as ukuran from purchase_order_attachments"
```

Minta petugas mengunggah hasil pindai PDF atau foto di bawah 1 MB. Bila ukurannya melewati 500 MB, perbesar disk dan hubungi pengembang: lampiran sebaiknya dipindahkan ke penyimpanan dengan backup sendiri.

## 3. Log

```bash
docker compose logs --since 1h api           # satu baris JSON per kejadian
docker compose logs --since 24h api | grep -E '"level":(50|60)'      # hanya kesalahan
docker compose logs api | grep KODE          # cari dari kode yang tampil di layar pengguna
docker compose logs --since 24h db
tail -f /var/log/nginx/error.log
```

Waktu jawab dalam 24 jam terakhir:

```bash
docker compose logs --no-log-prefix --since 24h api | grep -o '"responseTime":[0-9.]*' | cut -d: -f2 | sort -n |
  awk '{a[NR]=$1} END {if (NR) printf "%d permintaan, p50 %d ms, p95 %d ms\n", NR, a[int(NR*0.5)+1], a[int(NR*0.95)+1]}'
```

Log tiap container dibatasi 5 berkas × 10 MB lalu berputar sendiri, dan ikut terhapus saat container diganti oleh `rilis.sh`. Log Nginx diputar harian oleh `logrotate` bawaan Ubuntu.

Log tidak memuat kata sandi, token, isi permintaan, atau kata pencarian. Karena itu Nginx tidak mencatat permintaan ke `/api`; yang mencatatnya adalah log `api`, tanpa kata pencariannya.

## 4. Bila terjadi masalah

| Gejala | Tindakan |
| :-- | :-- |
| "Server tidak terjangkau" di semua perangkat | `docker compose ps` (API dan database), `systemctl status nginx`, `df -h`. Nyalakan ulang dengan `docker compose up -d --wait`. Selama server mati, catat transaksi di kertas dan masukkan setelah pulih |
| Hanya satu perangkat yang tidak terhubung | Periksa internet dan jam di perangkat itu |
| Layar menampilkan kode kesalahan | Cari kodenya di log (bagian 3) |
| Peringatan "Stok, kuota resep, subtotal, atau penerimaan surat pesanan tidak cocok" | Hentikan penyesuaian stok dan hubungi pengembang. Jangan mengubah isi database langsung |
| Disk hampir penuh | `docker image prune -a` menghapus image versi lama; untuk kembali ke versi itu, image-nya harus dimuat ulang. Jangan menghapus berkas di `/var/lib/apotek/backups` yang belum punya salinan di luar server |
| Backup gagal atau terlambat | `docs/BACKUP-RESTORE.md`, bagian "Bila ada masalah" |
| Sertifikat HTTPS hampir habis | `systemctl status certbot.timer`, lalu `certbot renew` |
| Ponsel atau komputer hilang | Admin membuka **Pengaturan → Pengguna** dan membuat kata sandi sementara untuk akun itu. Semua sesinya langsung berakhir |
| Petugas berhenti bekerja | Nonaktifkan akunnya di **Pengaturan → Pengguna**. Riwayat transaksinya tetap ada |
| Admin satu-satunya lupa kata sandi | Buat admin baru: `docker compose run --rm api node dist/scripts/create-admin.js --username NAMA --name "Nama" --temporary`, lalu reset akun lama dari aplikasi |
| Server rusak total | `docs/BACKUP-RESTORE.md` bagian 5 |

### Bila rahasia server diduga bocor

1. Ganti `ACCESS_TOKEN_SECRET` dan `REFRESH_TOKEN_SECRET` di `api.env` dengan hasil `openssl rand -hex 48` yang berbeda.
2. Ganti kata sandi database di `api.env` dan `migrate.env`, lalu terapkan:
   ```bash
   docker compose run --rm migrate node dist/scripts/db-provision.js
   docker compose up -d --wait api
   ```
   Semua pengguna harus masuk ulang.
3. Periksa **Pengaturan → Jejak audit** untuk kejadian yang tidak dikenal.
4. Backup lama tetap aman selama private key tidak pernah ada di server. Bila private key ikut bocor, buat kunci baru dan ganti `BACKUP_ENCRYPTION_RECIPIENT`.

Kebocoran data pasien mungkin wajib diberitahukan menurut hukum yang berlaku. Pemilik apotek yang memutuskan langkahnya.

## 5. Pembaruan keamanan

Ubuntu, Docker, dan Nginx diperbarui otomatis oleh `unattended-upgrades`. Yang berada di dalam image diperbarui sebulan sekali:

```bash
# PostgreSQL, tetap di versi 17. Database berhenti beberapa detik.
docker compose run --rm api node dist/scripts/backup.js
docker compose pull db && docker compose up -d --wait
```

API: di komputer pengembang jalankan `npm audit --omit=dev` di `server/`, bangun ulang dengan `docker build --pull`, lalu rilis sebagai versi baru.

Naik ke PostgreSQL 18 bukan pembaruan biasa: jangan mengubah tag image. Pulihkan backup ke database versi baru, dan ganti `postgresql17-client` di `server/Dockerfile` pada rilis yang sama.
