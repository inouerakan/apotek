# Backup dan Restore

Panduan untuk pemilik apotek dan pengelola server. Perintah `npm run ...` dijalankan dari folder `server/` di komputer sendiri. Perintah `docker compose ...` dijalankan di server, sebagai root di `/opt/apotek`.

## Cara kerjanya

1. Setiap malam mulai pukul 02.00 WIB server menyalin seluruh database, mengenkripsinya, lalu menyimpannya sebagai satu berkas `.tar`.
2. Isi database hanya bisa dibuka dengan **private key** yang dipegang pemilik apotek. Server hanya menyimpan public key, jadi server yang dibobol tidak bisa membuka backup lama.
3. Bila Google Drive aktif, berkas disalin ke sana. Backup baru dicatat berhasil setelah salinannya terbukti sama persis (checksum).
4. Kegagalan muncul sebagai peringatan di **Pengaturan → Backup** dan dicoba lagi tiap jam.

| Jenis | Kapan dibuat | Disimpan |
| :-- | :-- | :-- |
| Harian | Setiap malam | 30 hari |
| Mingguan | Backup pertama yang berhasil tiap minggu | 8 minggu |
| Triwulanan | Backup pertama yang berhasil tiap triwulan | 460 hari (minimal 4 triwulan) |
| Manual | Tombol **Backup sekarang**, atau otomatis sebelum tiap rilis | 90 hari |

Arsip lama hanya dihapus setelah backup baru berhasil.

> **Bila private key hilang, semua backup tidak bisa dibuka oleh siapa pun, termasuk pembuat aplikasi.** Simpan minimal dua salinan di tempat berbeda, misalnya flash disk di brankas dan password manager.

## 1. Membuat kunci (sekali)

Jalankan di komputer pemilik apotek, **bukan di server**:

```bash
npm run backup:keygen -- --out D:/kunci-apotek/backup-key.txt
```

Perintah ini menyimpan private key ke berkas itu dan menampilkan public key (`age1...`). Kunci yang sudah ada tidak akan tertimpa. Boleh membuat dua pasang kunci, misalnya satu untuk pemilik dan satu cadangan; isi kedua public key dipisah koma, dan masing-masing private key bisa membuka semua backup.

## 2. Mengaktifkan backup di server

Server yang dipasang dengan `deploy/siapkan.sh` langsung membuat backup setiap malam. Periksa dengan menekan **Backup sekarang** di **Pengaturan → Backup**.

Yang menentukannya ada di `/opt/apotek/api.env`: `BACKUP_ENCRYPTION_RECIPIENT` (public key), `BACKUP_DATABASE_URL` (akun database yang hanya bisa membaca), dan `SCHEDULER_ENABLED`. Server menolak menyala bila jadwal aktif tetapi konfigurasinya belum lengkap.

## 3. Menyimpan salinan di luar server

Backup yang hanya ada di server ikut hilang bersama servernya. Pilih salah satu.

### Cara A: akun Google biasa

Aplikasi hanya diberi akses ke berkas buatannya sendiri, bukan ke seluruh isi Drive.

1. Buka [Google Cloud Console](https://console.cloud.google.com), buat project, lalu aktifkan **Google Drive API**.
2. Di **OAuth consent screen** pilih *External*, isi nama aplikasi, lalu ubah *Publishing status* menjadi **In production**. Bila dibiarkan *Testing*, izinnya mati setelah 7 hari dan backup berhenti tersalin.
3. Di **Credentials** buat *OAuth client ID* jenis **Desktop app**, lalu unduh berkas JSON-nya.
4. Di komputer yang punya browser:
   ```bash
   npm run backup:drive-login -- --client client_secret.json --out google-drive.json
   ```
   Buka alamat yang tampil dan setujui. Perintah ini juga membuat folder "Backup Apotek Mandala Medika" dan mencetak ID-nya.
5. Kirim `google-drive.json` ke server, lalu simpan di folder data:
   ```bash
   install -m 600 -o 1000 -g 1000 google-drive.json /var/lib/apotek/ && rm google-drive.json
   ```
6. Ubah tiga baris ini di `/opt/apotek/api.env`, lalu jalankan `docker compose up -d --wait api`:
   ```ini
   GOOGLE_DRIVE_ENABLED=true
   GOOGLE_DRIVE_FOLDER_ID=...
   GOOGLE_APPLICATION_CREDENTIALS=/data/google-drive.json
   ```
7. Tekan **Backup sekarang**, lalu pastikan berkasnya muncul di folder Drive.

### Cara B: service account (Google Workspace)

Service account tidak punya kuota simpan sendiri, jadi foldernya **harus** berada di Shared Drive. Buat service account khusus backup, jadikan *Content manager* hanya di Shared Drive itu, lalu isi tiga variabel yang sama dengan berkas kunci JSON-nya dan ID folder dari alamat foldernya.

### Cara C: tanpa Google Drive

Unduh berkas dari **Pengaturan → Backup** secara berkala dan simpan di luar server. Peringatannya terus tampil selama belum ada salinan otomatis.

## 4. Uji restore

Lakukan sebelum aplikasi dipakai sungguhan, lalu minimal tiap tiga bulan. Peringatan muncul bila sudah lewat 100 hari.

Jalankan di komputer lain, jangan di server production. Unduh backup dari **Pengaturan → Backup** dan taruh satu folder dengan private key. Pada perintah di bawah, ganti `1.0.0-rc.1` dengan nama rilis yang dipakai server. Dengan Docker, dari folder itu (terminal Linux, macOS, atau WSL di Windows):

```bash
docker network create uji-restore
docker run -d --rm --name pg-uji --network uji-restore -e POSTGRES_PASSWORD=uji postgres:17-alpine
until docker exec pg-uji pg_isready -q -h 127.0.0.1; do sleep 1; done
docker run --rm --user root --network uji-restore -v "$PWD:/kerja" \
  -e ADMIN_DATABASE_URL=postgresql://postgres:uji@pg-uji:5432/postgres apotek-api:1.0.0-rc.1 \
  node dist/scripts/restore-check.js --file /kerja/apotek-....tar --identity /kerja/backup-key.txt --report /kerja/hasil.json
docker stop pg-uji && docker network rm uji-restore
```

Tanpa Docker, dengan PostgreSQL 17 yang terpasang sendiri:

```bash
ADMIN_DATABASE_URL=postgresql://postgres:...@127.0.0.1:5432/postgres \
npm run restore:check -- --file apotek-....tar --identity D:/kunci-apotek/backup-key.txt --report hasil.json
```

Perintah ini memulihkan backup ke database sementara, membandingkan isinya dengan catatan saat backup dibuat, menjalankan aplikasi di atasnya, lalu menghapus database itu. Catat hasilnya di **Pengaturan → Backup → Catat uji restore** dengan memilih `hasil.json`.

Yang diperiksa: checksum, dekripsi, versi skema, jumlah baris tiap tabel, total penjualan dan stok, kecocokan stok dengan mutasi, kuota resep dengan penyerahan, serta login dan pembukaan modul utama.

## 5. Memulihkan setelah bencana

Pemulihan selalu ke database baru yang kosong. Database yang sudah berisi tabel ditolak, jadi data yang sedang dipakai tidak bisa tertimpa.

1. Tentukan tempatnya:
   - **Server baru:** ikuti `docs/DEPLOYMENT.md` bagian 2 dan 3, muat image-nya, salin folder `deploy`, lalu jalankan `./siapkan.sh`. Jangan menjalankan `./rilis.sh` dulu.
   - **Server yang sama**, misalnya datanya rusak: hentikan API dan arahkan konfigurasi ke nama database baru. Database lama tetap utuh.
     ```bash
     docker compose stop api
     sed -i 's#:5432/apotek$#:5432/apotek_pulih#' api.env migrate.env
     ```
2. Salin berkas backup dan private key ke `/root/pulih/`.
3. Buat database kosong, pulihkan, lalu nyalakan aplikasi. Ganti `1.0.0-rc.1` dengan rilis terakhir yang dipasang. Aplikasi yang lebih lama daripada backup-nya tidak akan siap (`/health/ready` menjawab 503):
   ```bash
   sed -i 's/^RILIS=.*/RILIS=1.0.0-rc.1/' .env
   docker compose run --rm migrate node dist/scripts/db-provision.js
   docker compose run --rm --user root -v /root/pulih:/pulih:ro migrate \
     node dist/scripts/restore.js --file /pulih/apotek-....tar --identity /pulih/backup-key.txt
   docker compose run --rm migrate        # memasang hak akses, dan menaikkan skema bila perlu
   docker compose up -d --wait api
   ```
4. Masuk ke aplikasi, lalu periksa pasien, resep, transaksi, dan stok terakhir.
5. **Setelah pemilik apotek menyetujui**, arahkan domain ke server baru (`docs/DEPLOYMENT.md` bagian 5).
6. **Hapus private key dari server:** `rm -r /root/pulih`.

Transaksi yang dibuat setelah backup terakhir tidak ikut pulih. Bandingkan dengan struk kertas, lalu catat ulang.

### Tanpa aplikasi ini

Berkas backup memakai format umum. Dengan `tar`, [`age`](https://github.com/FiloSottile/age), dan PostgreSQL 17:

```bash
tar -xf apotek-....tar
sha256sum database.dump.age        # bandingkan dengan CARA-MEMULIHKAN.txt
createdb apotek_restore
age -d -i backup-key.txt database.dump.age | pg_restore --no-owner --no-privileges --exit-on-error -d apotek_restore
```

Langkah yang sama tertulis di `CARA-MEMULIHKAN.txt` di dalam setiap berkas backup.

## Bila ada masalah

| Peringatan | Arti dan tindakan |
| :-- | :-- |
| Backup terakhir gagal | Lihat log server. Penyebab umum: disk penuh, `pg_dump` tidak ditemukan (`PG_BIN_DIR`), atau versi `pg_dump` lebih lama dari database. |
| Belum tersalin ke Google Drive | Berkas aman di server dan dicoba lagi tiap jam. Bila berlanjut, periksa kuota Drive dan ulangi `backup:drive-login`. |
| Belum ada backup dalam 26 jam | Server mungkin mati semalaman. Jalankan backup manual. |
| Stok, kuota resep, subtotal, atau penerimaan surat pesanan tidak cocok | Hentikan penyesuaian stok dan hubungi pengelola sistem. Jangan memperbaiki langsung di database. |
