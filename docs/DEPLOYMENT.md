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

> **Production hanya boleh dipasang setelah UAT di staging lulus dan pemilik apotek menyetujui** (`docs/UAT-CHECKLIST.md`). Data pasien asli tidak dimasukkan sebelum itu.

Ganti `apotek.contoh.com` dengan domain apotek dan `0.1.0` dengan versi di `package.json`.

## 1. Yang perlu disiapkan

- VPS Ubuntu 24.04, minimal 1 vCPU, 2 GB RAM, 40 GB disk. Batas kemampuannya ada di `docs/OPERATIONS.md`.
- Domain yang diarahkan (A record) ke alamat IP VPS.
- Komputer pengembang dengan Git, Node.js 24, dan Docker.
- Public key backup (`age1...`) dari pemilik apotek, lihat `docs/BACKUP-RESTORE.md` bagian 1. Private key-nya tidak pernah disalin ke server.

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
```

## 3. Membangun rilis

Di komputer pengembang, dari folder proyek (Git Bash atau Linux). VPS kecil tidak kuat membangun image sendiri.

```bash
docker build --platform linux/amd64 -t apotek-api:0.1.0 server
docker save apotek-api:0.1.0 | gzip > apotek-api.tar.gz

npm ci
VITE_API_BASE_URL=https://apotek.contoh.com/api/v1 npm run build

scp -r apotek-api.tar.gz deploy dist pengelola@SERVER:
```

Build web gagal dengan sengaja bila alamatnya kosong, bukan HTTPS, atau memakai data demo.

## 4. Pemasangan pertama

Di server sebagai root:

```bash
docker load -i /home/pengelola/apotek-api.tar.gz
cp -r /home/pengelola/deploy /opt/apotek && cd /opt/apotek

./siapkan.sh apotek.contoh.com age1...     # membuat kata sandi acak dan folder data
./rilis.sh 0.1.0                           # membuat database, menjalankan migration, menyalakan API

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

## 7. Staging dengan data contoh

Staging memakai konfigurasi yang sama dengan database dan alamat sendiri. Di VPS 2 GB, pasang staging **sebelum** production lalu hapus, karena batas memori keduanya bila dijumlahkan melebihi 2 GB.

```bash
cp -r /home/pengelola/deploy /opt/apotek-staging && cd /opt/apotek-staging
./siapkan.sh staging.contoh.com age1... apotek_staging
./rilis.sh 0.1.0
docker compose run --rm api node dist/db/seed.js
```

Perintah terakhir membuat pasien, resep, dan transaksi **fiktif** selama 30 hari, lalu mencetak lima akun uji dan kata sandinya. Perintah ini menolak database yang sudah berisi data dan database yang namanya tidak memuat `staging`, `demo`, `dev`, atau `e2e`.

Untuk web, sertifikat, dan Nginx, ulangi bagian 3 dan 5 dengan domain staging dan folder `/var/www/apotek-staging`. Konfigurasi Nginx-nya:

```bash
sed 's/apotek\.contoh\.com/staging.contoh.com/g; s#/var/www/apotek;#/var/www/apotek-staging;#; s/:8080/:8081/' \
  nginx/apotek.conf > /etc/nginx/sites-available/apotek-staging
ln -s /etc/nginx/sites-available/apotek-staging /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
```

Menghapus staging beserta seluruh datanya: `docker compose down -v && rm -r /opt/apotek-staging /var/lib/apotek_staging`.

## 8. Rilis berikutnya

1. Naikkan `version` di `package.json`, lalu bangun dan kirim seperti bagian 3. Pakai nomor versi baru; jangan menimpa versi lama.
2. Di server, di luar jam buka:

   ```bash
   docker load -i /home/pengelola/apotek-api.tar.gz
   cp -r /home/pengelola/deploy/. /opt/apotek/     # tidak menyentuh berkas rahasia
   cd /opt/apotek && ./rilis.sh 0.2.0
   cp -r /home/pengelola/dist/. /var/www/apotek/
   ```

   Bila `nginx/apotek.conf` berubah di rilis itu, pasang ulang seperti bagian 5, lalu `nginx -t && systemctl reload nginx`. Rilis pertama yang memuat surat pesanan **membutuhkan ini**: tanpa `client_max_body_size 12m`, lampiran di atas sekitar 750 KB ditolak.

`rilis.sh` membuat backup, menjalankan migration, mengganti API, lalu memeriksa kesehatannya. API tidak pernah menjalankan migration sendiri saat menyala.

### Kembali ke versi lama

- **Versi baru tidak membawa migration:** jalankan `./rilis.sh` dengan nomor versi lama.
- **Versi baru membawa migration:** versi lama menolak skema yang lebih baru (`/health/ready` menjawab 503). Perbaiki dengan rilis baru. Bila datanya rusak, pulihkan backup yang dibuat `rilis.sh` ke database baru (`docs/BACKUP-RESTORE.md` bagian 5).

Bila versi baru gagal menyala, `rilis.sh` menampilkan log-nya dan menjalankan kembali versi lama.

## 9. Aplikasi Windows

Di Windows dengan Node.js 24, [Rust](https://rustup.rs), dan *Visual Studio Build Tools* (Desktop development with C++):

```powershell
npm ci
$env:VITE_API_BASE_URL = "https://apotek.contoh.com/api/v1"
npm run tauri build
```

Pakai toolchain MSVC, yaitu bawaan rustup di Windows (`rustup default` menampilkan `...-msvc`). Installer dari toolchain GNU bisa tidak memuat `WebView2Loader.dll`, dan aplikasinya gagal dibuka.

Installer ada di `src-tauri/target/release/bundle/nsis/`. Pemasangannya tidak butuh hak admin. Tanpa sertifikat penandatanganan, Windows menampilkan peringatan SmartScreen saat pertama dipasang; lihat [panduan Tauri](https://v2.tauri.app/distribute/sign/windows/) bila sertifikatnya sudah ada.

## 10. Aplikasi Android

Butuh Android SDK 37, NDK, JDK 17 atau lebih baru, dan target Rust `aarch64-linux-android` serta `armv7-linux-androideabi`.

Kunci penandatanganan dibuat sekali dan disimpan pemilik apotek:

```bash
keytool -genkeypair -v -keystore D:/kunci-apotek/apotek.jks -alias apotek -keyalg RSA -keysize 4096 -validity 10000
```

> Kunci ini tidak bisa diganti. Bila hilang, pembaruan tidak bisa dipasang di atas aplikasi lama dan setiap ponsel harus memasang ulang. Jangan pernah memasukkannya ke repository.

Buat `src-tauri/gen/android/keystore.properties` (diabaikan Git):

```ini
storeFile=D:/kunci-apotek/apotek.jks
keyAlias=apotek
password=...
```

Lalu bangun:

```bash
VITE_API_BASE_URL=https://apotek.contoh.com/api/v1 npm run tauri -- android build --apk --target aarch64 --target armv7
```

APK-nya ada di `src-tauri/gen/android/app/build/outputs/apk/universal/release/`. Kirim ke ponsel petugas, lalu izinkan pemasangan dari sumber tersebut. Ponsel memerlukan Android 7 ke atas dan Android System WebView 111 ke atas (diperbarui lewat Play Store).

Aplikasi Windows dan Android hanya bisa menghubungi server yang alamatnya ditulis saat build. Bila domain berubah, keduanya harus dibangun ulang. Domain itu harus mengarah ke IP publik: mulai Android 17, sambungan ke alamat jaringan lokal (misalnya `192.168.x.x`) ditahan sampai pengguna memberi [izin khusus](https://developer.android.com/privacy-and-security/local-network-permission), dan aplikasi rilis sengaja tidak memintanya. Untuk mencoba aplikasi di Wi-Fi sendiri tanpa VPS, pakai APK UAT di [UAT-ANDROID.md](UAT-ANDROID.md).
