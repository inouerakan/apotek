# Backup dan Restore

Panduan untuk pemilik apotek dan pengelola server. Semua perintah dijalankan dari folder `server/`.

## Cara kerjanya

1. Setiap malam mulai pukul 02.00 WIB server menyalin seluruh database, mengenkripsinya, lalu menyimpannya sebagai satu berkas `.tar`.
2. Isi database hanya bisa dibuka dengan **private key** yang dipegang pemilik apotek. Server hanya menyimpan public key, jadi server yang dibobol tidak bisa membuka backup lama.
3. Bila Google Drive aktif, berkas disalin ke sana. Backup baru dicatat berhasil setelah salinannya terbukti sama persis (checksum).
4. Kegagalan muncul sebagai peringatan di menu Backup dan dicoba lagi tiap jam.

| Jenis | Kapan dibuat | Disimpan |
| :-- | :-- | :-- |
| Harian | Setiap malam | 30 hari |
| Mingguan | Backup pertama yang berhasil tiap minggu | 8 minggu |
| Triwulanan | Backup pertama yang berhasil tiap triwulan | 460 hari (minimal 4 triwulan) |
| Manual | Lewat menu Backup atau `npm run backup` | 90 hari |

Arsip lama hanya dihapus setelah backup baru berhasil. Buat backup manual sebelum setiap rilis atau migration.

> **Bila private key hilang, semua backup tidak bisa dibuka oleh siapa pun, termasuk pembuat aplikasi.** Simpan minimal dua salinan di tempat berbeda, misalnya flash disk di brankas dan password manager.

## 1. Membuat kunci (sekali)

Jalankan di komputer pemilik apotek, **bukan di server**:

```bash
npm run backup:keygen -- --out D:/kunci-apotek/backup-key.txt
```

Perintah ini menyimpan private key ke berkas itu dan menampilkan public key (`age1...`). Kunci yang sudah ada tidak akan tertimpa. Boleh membuat dua pasang kunci, misalnya satu untuk pemilik dan satu cadangan; isi kedua public key dipisah koma, dan masing-masing private key bisa membuka semua backup.

## 2. Mengaktifkan backup di server

Isi `server/.env`:

```ini
BACKUP_DATABASE_URL=postgresql://apotek_backup:...@127.0.0.1:5432/apotek
BACKUP_ENCRYPTION_RECIPIENT=age1...
BACKUP_DIR=/var/lib/apotek/backups
SCHEDULER_ENABLED=true
```

`apotek_backup` adalah role database yang hanya bisa membaca. Server perlu `pg_dump` versi 17; image Docker di folder `deploy/` sudah memuatnya. Server menolak menyala bila jadwal aktif tetapi konfigurasinya belum lengkap.

Setelah itu coba `npm run backup`, atau tombol **Backup sekarang** di menu Backup.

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
5. Pindahkan `google-drive.json` ke server, di luar folder aplikasi, lalu isi:
   ```ini
   GOOGLE_DRIVE_ENABLED=true
   GOOGLE_DRIVE_FOLDER_ID=...
   GOOGLE_APPLICATION_CREDENTIALS=/etc/apotek/google-drive.json
   ```

### Cara B: service account (Google Workspace)

Service account tidak punya kuota simpan sendiri, jadi foldernya **harus** berada di Shared Drive. Buat service account khusus backup, jadikan *Content manager* hanya di Shared Drive itu, lalu isi tiga variabel yang sama dengan berkas kunci JSON-nya dan ID folder dari alamat foldernya.

### Cara C: tanpa Google Drive

Unduh berkas dari menu Backup secara berkala dan simpan di luar server. Menu Backup terus menampilkan peringatan selama belum ada salinan otomatis.

## 4. Uji restore

Lakukan sebelum aplikasi dipakai sungguhan, lalu minimal tiap tiga bulan. Peringatan muncul bila sudah lewat 100 hari.

Siapkan PostgreSQL 17 di komputer lain, jangan di server production. Unduh backup dari menu Backup, lalu:

```bash
ADMIN_DATABASE_URL=postgresql://postgres:...@127.0.0.1:5432/postgres \
npm run restore:check -- --file apotek-....tar --identity D:/kunci-apotek/backup-key.txt --report hasil.json
```

Perintah ini memulihkan backup ke database sementara, membandingkan isinya dengan catatan saat backup dibuat, menjalankan aplikasi di atasnya, lalu menghapus database itu. Catat hasilnya di menu Backup → **Catat uji restore** dengan memilih `hasil.json`.

Yang diperiksa: checksum, dekripsi, versi skema, jumlah baris tiap tabel, total penjualan dan stok, kecocokan stok dengan mutasi, kuota resep dengan penyerahan, serta login dan pembukaan modul utama.

## 5. Memulihkan setelah bencana

1. Siapkan server dan PostgreSQL 17 baru, lalu pasang aplikasi versi yang sama atau lebih baru (`docs/DEPLOYMENT.md`).
2. Buat role dan database kosong: isi URL database di `server/.env` dengan nama database baru, lalu `npm run db:provision`.
3. Salin backup dan private key ke server itu, lalu pulihkan:
   ```bash
   npm run restore -- --file apotek-....tar --identity backup-key.txt --target postgresql://apotek_owner:...@127.0.0.1:5432/apotek_baru
   ```
   Database yang sudah berisi tabel ditolak, jadi data yang sedang dipakai tidak bisa tertimpa.
4. Pasang hak akses: `npm run db:migrate`.
5. Nyalakan aplikasi, masuk, lalu periksa pasien, resep, transaksi, dan stok terakhir.
6. Arahkan domain ke server baru **setelah pemilik apotek menyetujui**.
7. **Hapus private key dari server.**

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
| Stok, kuota resep, atau subtotal tidak cocok | Hentikan penyesuaian stok dan hubungi pengelola sistem. Jangan memperbaiki langsung di database. |
