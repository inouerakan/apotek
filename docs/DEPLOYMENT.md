# Pemasangan Server dan Rilis

Untuk pengelola server. Hasil akhirnya satu alamat HTTPS yang melayani aplikasi web dan API, dipakai bersama oleh aplikasi Windows dan Android.

```
Perangkat ── HTTPS ──> Nginx ──┬── /               aplikasi web di /var/www/apotek
                               └── /api, /health   API di 127.0.0.1:8080 (container)
                                                      └── PostgreSQL 17 (container, tanpa port keluar)
```

| Tempat di server | Isi |
| :-- | :-- |
| `/opt/apotek` | `compose.yml`, skrip, dan tiga berkas rahasia: `.env`, `api.env`, `migrate.env` |
| `/var/lib/apotek` | Backup terenkripsi dan berkas ekspor |
| Volume Docker `apotek_db` | Database |

> **Production hanya boleh dipasang setelah UAT online lulus dan pemilik apotek serta APJ menyetujui** (`docs/UAT-CHECKLIST.md`). Data pasien asli tidak dimasukkan sebelum itu.

Ganti `apotek.contoh.com` dengan domain apotek dan `1.0.0-rc.1` dengan nama rilis yang dipasang.

**Urutan untuk pemasangan pertama:** bagian 1 sampai 3, lalu staging dan UAT online (bagian 7), lalu production (bagian 8). Bagian 4 dan 5 berisi perintah yang dipakai keduanya. Status rilis dan hal yang masih ditunggu ada di [RILIS-1.0.0.md](RILIS-1.0.0.md).

## 1. Yang perlu disiapkan

- VPS Ubuntu 24.04 LTS kosong, tanpa panel atau aplikasi bawaan. Minimal 1 vCPU, 2 GB RAM, 40 GB disk; disarankan 2 vCPU dan 4 GB, lihat tabel di bawah.
- Domain yang diarahkan (A record) ke alamat IP VPS.
- Komputer dengan Git, OpenSSH, dan `keytool` (bagian dari JDK) untuk membuat kunci Android.
- Public key backup (`age1...`) dari pemilik apotek, lihat `docs/BACKUP-RESTORE.md` bagian 1. Private key-nya tidak pernah disalin ke server.

| Kapasitas | Pemakaian | Artinya |
| :-- | :-- | :-- |
| 1 vCPU, 2 GB, 40 GB | Satu lingkungan memakai paling banyak 1,4 GB (database 640 MB, API 768 MB) | Staging harus dihentikan sebelum production dinyalakan |
| 2 vCPU, 4 GB, 60 GB | Staging dan production bersama paling banyak 2,8 GB | Keduanya boleh menyala selama masa peralihan. `compose.yml` dipakai tanpa perubahan |

Peringatan disk muncul di 70%, yaitu sekitar 42 GB pada disk 60 GB. Hasil uji beban ada di `docs/OPERATIONS.md`.

### Yang berjalan di server

Node.js 24 dan PostgreSQL 17 berjalan di container Docker, sedangkan Nginx dan Certbot langsung di Ubuntu. Paket bawaan Ubuntu 24.04 berisi Node.js 18 dan PostgreSQL 16, keduanya bukan versi yang diuji.

`systemd` menyalakan Docker dan Nginx saat server hidup, lalu Docker menyalakan database dan API, juga bila prosesnya berhenti. Docker **tidak** menyalakan ulang API yang macet tetapi masih berjalan, jadi pemantau dari luar di `docs/OPERATIONS.md` wajib dipasang.

## 2. Menyiapkan VPS (sekali)

Dari komputer sendiri, buat akun dan pasang kunci SSH:

```bash
ssh -t root@SERVER 'adduser --disabled-password --gecos "" pengelola && adduser pengelola sudo && passwd pengelola'
ssh-copy-id pengelola@SERVER
ssh pengelola@SERVER
```

Setelah masuk sebagai `pengelola` tanpa ditanya kata sandi SSH, jalankan `sudo -i` lalu:

```bash
# Hanya login dengan kunci. Biarkan sesi ini terbuka sampai login baru terbukti berhasil.
printf 'PermitRootLogin no\nPasswordAuthentication no\n' > /etc/ssh/sshd_config.d/00-apotek.conf
sshd -t && systemctl reload ssh

apt update && apt full-upgrade -y
apt install -y docker.io docker-compose-v2 nginx certbot ufw unattended-upgrades
timedatectl set-timezone Asia/Jakarta

# Hanya SSH dan web yang bisa dijangkau dari luar.
ufw allow OpenSSH
ufw allow 80,443/tcp
ufw --force enable

# Pembaruan keamanan otomatis, dengan restart pukul 04.00 bila diperlukan.
printf 'Unattended-Upgrade::Automatic-Reboot "true";\nUnattended-Upgrade::Automatic-Reboot-Time "04:00";\n' > /etc/apt/apt.conf.d/52apotek
dpkg-reconfigure -f noninteractive unattended-upgrades

# Cadangan memori untuk VPS 2 GB.
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab

systemctl is-enabled docker nginx        # keduanya harus "enabled"
```

## 3. Membangun rilis

GitHub Actions membangun semua berkas dari satu commit: paket server dan web, installer Windows, dan APK bertanda tangan (`.github/workflows/rilis.yml`).

### Sekali saja

1. **Kunci Android.** Pemilik apotek membuatnya di komputernya sendiri:

   ```bash
   keytool -genkeypair -v -keystore apotek.jks -alias apotek -keyalg RSA -keysize 4096 -validity 10000
   base64 -w0 apotek.jks > apotek.jks.txt       # Git Bash atau Linux
   ```

   > Kunci ini tidak bisa diganti. Bila hilang, setiap ponsel harus mencopot lalu memasang ulang aplikasinya. Simpan `apotek.jks` dan kata sandinya di dua tempat, dan jangan pernah memasukkannya ke repository.

2. **Pengaturan GitHub**, di **Settings → Secrets and variables → Actions**:

   | Nama | Jenis | Isi |
   | :-- | :-- | :-- |
   | `ANDROID_KEYSTORE_BASE64` | Secret | Isi `apotek.jks.txt`. Hapus berkas itu sesudahnya |
   | `ANDROID_KEYSTORE_PASSWORD` | Secret | Kata sandi kunci |
   | `RELEASE_API_URL` | Variable | `https://apotek.contoh.com/api/v1` |
   | `ANDROID_CERT_SHA256` | Variable | Diisi setelah build pertama, dari `android_sertifikat_sha256` di `manifest.json`. Sesudahnya build dengan kunci lain ditolak |

### Setiap rilis

```bash
git tag v1.0.0-rc.1 COMMIT && git push origin v1.0.0-rc.1
```

Tag harus sama dengan `version` di `package.json`, ditambah `-rc.N` untuk kandidat. Setelah selesai, unduh artifact `rilis-v1.0.0-rc.1` dari tab **Actions** dan periksa keutuhannya:

```bash
sha256sum -c SHA256SUMS
```

| Berkas | Isi |
| :-- | :-- |
| `mandala-medika-server-1.0.0-rc.1.tar.gz` | Image server, web, dan folder `deploy` |
| `mandala-medika-1.0.0-rc.1-setup.exe` | Installer Windows |
| `mandala-medika-1.0.0-rc.1.apk` | APK Android |
| `manifest.json` | Versi, commit, alamat API, status tanda tangan, dan checksum |

Artifact terhapus setelah 7 hari, jadi pindahkan ke tempat penyimpanan rilis yang disetujui pemilik. Selama repository publik, siapa pun yang punya akun GitHub bisa mengunduhnya. Berkasnya tidak memuat kunci atau kata sandi, tetapi memuat alamat server.

**Berkas yang lulus UAT adalah berkas yang dipakai.** Jangan membangun ulang untuk production; build baru berarti UAT diulang. Bila ada perbaikan, buat `-rc.2`.

Kirim paket server ke VPS, lalu buka di sana:

```bash
scp mandala-medika-server-1.0.0-rc.1.tar.gz pengelola@SERVER:
ssh pengelola@SERVER 'rm -rf deploy dist && tar -xzf mandala-medika-server-1.0.0-rc.1.tar.gz'
```

## 4. Pemasangan pertama

Di server sebagai root:

```bash
docker load -i /home/pengelola/apotek-api.tar.gz
cp -r /home/pengelola/deploy /opt/apotek && cd /opt/apotek

./siapkan.sh apotek.contoh.com age1...     # membuat kata sandi acak dan folder data
./rilis.sh 1.0.0-rc.1                      # membuat database, menjalankan migration, menyalakan API

docker compose run --rm api node dist/scripts/create-admin.js --username NAMA --name "Nama Lengkap" --temporary
```

Perintah terakhir mencetak kata sandi sementara satu kali. Admin wajib menggantinya saat masuk pertama. Tidak ada akun atau kata sandi bawaan.

## 5. HTTPS dan aplikasi web

```bash
mkdir -p /var/www/apotek && cp -r /home/pengelola/dist/. /var/www/apotek/

certbot certonly --webroot -w /var/www/html -d apotek.contoh.com --deploy-hook "systemctl reload nginx"

cp nginx/apotek-web.conf /etc/nginx/snippets/
sed 's/apotek\.contoh\.com/DOMAIN-ANDA/g' nginx/apotek.conf > /etc/nginx/sites-available/apotek
ln -s /etc/nginx/sites-available/apotek /etc/nginx/sites-enabled/apotek
rm /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

curl https://DOMAIN-ANDA/health/ready      # {"ok":true,"data":{"status":"ready"}}
certbot renew --dry-run                    # perpanjangan otomatis berfungsi
```

## 6. Setelah menyala

1. Masuk sebagai admin, isi **Pengaturan → Apotek** dengan data resmi, lalu buat akun petugas di **Pengaturan → Pengguna**.
2. Tekan **Pengaturan → Backup → Backup sekarang**, lalu lakukan uji restore (`docs/BACKUP-RESTORE.md` bagian 4).
3. Aktifkan salinan ke Google Drive (`docs/BACKUP-RESTORE.md` bagian 3).
4. Pasang pemantau dari luar (`docs/OPERATIONS.md`).

## 7. Staging dan UAT online

Alamat server ditulis di dalam installer dan APK. Supaya berkas yang diuji sama persis dengan yang dipakai nanti, **domain apotek melayani staging dulu**, lalu dipindah ke production setelah disetujui.

```bash
docker load -i /home/pengelola/apotek-api.tar.gz
cp -r /home/pengelola/deploy /opt/apotek-staging && cd /opt/apotek-staging
./siapkan.sh apotek.contoh.com age1... apotek_staging      # port 8081, database apotek_staging
./rilis.sh 1.0.0-rc.1
docker compose run --rm api node dist/db/seed.js
```

Perintah terakhir membuat pasien, resep, dan transaksi **fiktif** selama 30 hari, lalu mencetak lima akun uji dan kata sandi acaknya satu kali. Perintah ini menolak database yang sudah berisi data dan database yang namanya tidak memuat `staging`, `uat`, `demo`, `dev`, atau `e2e`.

Untuk HTTPS dan web, ikuti bagian 5 dengan satu perubahan: arahkan Nginx ke port staging.

```bash
sed 's/apotek\.contoh\.com/DOMAIN-ANDA/g; s/:8080/:8081/' nginx/apotek.conf > /etc/nginx/sites-available/apotek
```

Lalu:

1. Uji restore dari backup staging (`docs/BACKUP-RESTORE.md` bagian 4).
2. Nyalakan ulang server (`reboot`), lalu pastikan `https://DOMAIN-ANDA/health/ready` menjawab tanpa perintah apa pun.
3. Isi [UAT-CHECKLIST.md](UAT-CHECKLIST.md) dengan installer dan APK dari rilis yang sama.

Bila memakai Google Drive, pakai folder yang berbeda untuk staging dan production.

## 8. Pindah ke production, dan rilis berikutnya

### Pindah ke production, sekali

Hanya setelah UAT online lulus dan disetujui pemilik serta APJ:

1. Jalankan bagian 4 untuk `/opt/apotek`, dengan nama rilis yang lulus UAT. Database production mulai kosong; staging tidak pernah disalin ke sana.
2. Pastikan tidak ada akun uji. Jawabannya harus `0`:

   ```bash
   docker compose exec db psql -U postgres -d apotek -Atc "select count(*) from users where username like '%.demo'"
   ```

3. Arahkan domain ke production, lalu ulangi pemeriksaannya:

   ```bash
   sed -i 's/:8081/:8080/' /etc/nginx/sites-available/apotek && nginx -t && systemctl reload nginx
   curl https://DOMAIN-ANDA/health/ready
   ```

4. Hentikan staging: `cd /opt/apotek-staging && docker compose stop`. Semua orang harus masuk lagi dengan akun production. Akun `.demo` harus ditolak.
5. Kerjakan bagian 6.

Untuk kembali ke staging, ganti lagi portnya di langkah 3. Hapus staging beserta seluruh datanya setelah production berjalan baik dan pemilik menyetujui: `docker compose down -v && rm -r /opt/apotek-staging /var/lib/apotek_staging`.

### Rilis berikutnya

1. Naikkan `version` di `package.json`, `server/package.json`, dan `src-tauri/Cargo.toml` beserta berkas lock-nya, lalu bangun seperti bagian 3. Jangan memakai ulang nama rilis yang sudah pernah dipasang.
2. Di server, di luar jam buka:

   ```bash
   docker load -i /home/pengelola/apotek-api.tar.gz
   cp -r /home/pengelola/deploy/. /opt/apotek/     # tidak menyentuh berkas rahasia
   cd /opt/apotek && ./rilis.sh 1.1.0
   cp -r /home/pengelola/dist/. /var/www/apotek/
   ```

   Bila `nginx/apotek.conf` berubah di rilis itu, pasang ulang seperti bagian 5, lalu `nginx -t && systemctl reload nginx`.
3. Simpan paket server dari dua rilis terakhir, untuk kembali ke versi lama.

`rilis.sh` membuat backup, menjalankan migration, mengganti API, lalu memeriksa kesehatannya. API tidak pernah menjalankan migration sendiri saat menyala.

### Kembali ke versi lama

- **Versi baru tidak membawa migration:** jalankan `./rilis.sh` dengan nomor versi lama.
- **Versi baru membawa migration:** versi lama menolak skema yang lebih baru (`/health/ready` menjawab 503). Perbaiki dengan rilis baru. Bila datanya rusak, pulihkan backup yang dibuat `rilis.sh` ke database baru (`docs/BACKUP-RESTORE.md` bagian 5).

Bila versi baru gagal menyala, `rilis.sh` menampilkan log-nya dan menjalankan kembali versi lama.

| Bagian | Cara kembali |
| :-- | :-- |
| Web | Buka paket server versi lama, lalu salin `dist`-nya ke `/var/www/apotek/` |
| Aplikasi Windows | Jalankan installer versi lama |
| Aplikasi Android | Android menolak versi yang lebih rendah. Copot aplikasinya, pasang APK lama, lalu masuk lagi. Datanya ada di server, jadi tidak ada yang hilang |

## 9. Aplikasi Windows

Installer-nya dari bagian 3. Pemasangannya per pengguna dan tidak butuh hak admin. Tanpa sertifikat penandatanganan, Windows menampilkan peringatan SmartScreen saat pertama dipasang: pilih **More info → Run anyway** setelah checksum-nya cocok. Bila sertifikatnya sudah ada, lihat [panduan Tauri](https://v2.tauri.app/distribute/sign/windows/).

Untuk membangunnya sendiri di Windows dengan Node.js 24, [Rust](https://rustup.rs) (toolchain MSVC), dan *Visual Studio Build Tools* (Desktop development with C++):

```powershell
npm ci
$env:VITE_API_BASE_URL = "https://apotek.contoh.com/api/v1"
npm run tauri build
```

Hasilnya di `src-tauri/target/release/bundle/nsis/`. Installer dari toolchain GNU bisa tidak memuat `WebView2Loader.dll`, dan aplikasinya gagal dibuka.

## 10. Aplikasi Android

APK-nya dari bagian 3. Kirim ke ponsel petugas, lalu izinkan pemasangan dari sumber tersebut. Ponsel memerlukan Android 7 ke atas dan Android System WebView 111 ke atas (diperbarui lewat Play Store).

Pembaruan dipasang langsung di atas aplikasi lama selama kunci penandatanganannya sama dan versinya tidak lebih rendah.

Untuk membangunnya sendiri dibutuhkan Android SDK 37, NDK, JDK 17 atau lebih baru, serta target Rust `aarch64-linux-android` dan `armv7-linux-androideabi`. Buat `src-tauri/gen/android/keystore.properties` (diabaikan Git) berisi `storeFile`, `keyAlias=apotek`, dan `password`, lalu:

```bash
VITE_API_BASE_URL=https://apotek.contoh.com/api/v1 npm run tauri -- android build --apk --target aarch64 armv7
```

Hasilnya di `src-tauri/gen/android/app/build/outputs/apk/universal/release/`.

## 11. Alamat server di dalam aplikasi

Aplikasi Windows dan Android hanya bisa menghubungi server yang alamatnya ditulis saat build. Bila domain berubah, keduanya harus dibangun ulang. Domain itu harus mengarah ke IP publik: mulai Android 17, sambungan ke alamat jaringan lokal (misalnya `192.168.x.x`) ditahan sampai pengguna memberi [izin khusus](https://developer.android.com/privacy-and-security/local-network-permission), dan aplikasi rilis sengaja tidak memintanya. Untuk mencoba aplikasi di Wi-Fi sendiri tanpa VPS, pakai APK UAT di [UAT-ANDROID.md](UAT-ANDROID.md).
