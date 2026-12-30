#!/bin/sh
# Membuat berkas konfigurasi dengan kata sandi acak dan folder data. Berkas yang sudah ada tidak pernah ditimpa.
# Jalankan sebagai root:
#   ./siapkan.sh apotek.contoh.com age1...                    production
#   ./siapkan.sh staging.contoh.com age1... apotek_staging    staging, boleh di server yang sama
set -eu
cd "$(dirname "$0")"
domain=${1:?isi nama domain}
kunci=${2:?isi public key backup (age1...), dibuat dengan backup:keygen di komputer pemilik}
database=${3:-apotek}
case $kunci in age1*) ;; *) echo "Kunci backup harus public key yang diawali age1."; exit 1 ;; esac
case $database in apotek) port=8080 subnet=172.30.5 ;; *) port=8081 subnet=172.30.6 ;; esac
for berkas in .env api.env migrate.env; do
  [ ! -e "$berkas" ] || { echo "$berkas sudah ada, tidak ada yang diubah."; exit 1; }
done
# 1000 adalah user `node` di dalam container.
install -d -m 700 -o 1000 -g 1000 "/var/lib/$database"

acak() { openssl rand -hex "$1"; }
super=$(acak 24) owner=$(acak 24) app=$(acak 24) backup=$(acak 24)
umask 077

cat > .env <<ISI
PROYEK=$database
RILIS=
POSTGRES_PASSWORD=$super
API_PORT=$port
DATA_DIR=/var/lib/$database
SUBNET=$subnet
ISI

cat > api.env <<ISI
APP_ORIGIN=https://$domain,http://tauri.localhost
DATABASE_URL=postgresql://${database}_app:$app@db:5432/$database
BACKUP_DATABASE_URL=postgresql://${database}_backup:$backup@db:5432/$database
ACCESS_TOKEN_SECRET=$(acak 48)
REFRESH_TOKEN_SECRET=$(acak 48)
SCHEDULER_ENABLED=true
BACKUP_ENCRYPTION_RECIPIENT=$kunci
GOOGLE_DRIVE_ENABLED=false
GOOGLE_DRIVE_FOLDER_ID=
GOOGLE_APPLICATION_CREDENTIALS=
ISI

cat > migrate.env <<ISI
ADMIN_DATABASE_URL=postgresql://postgres:$super@db:5432/postgres
MIGRATION_DATABASE_URL=postgresql://${database}_owner:$owner@db:5432/$database
ISI

echo "Konfigurasi dibuat: .env, api.env, migrate.env. API akan mendengarkan di 127.0.0.1:$port."
