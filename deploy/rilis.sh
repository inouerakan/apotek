#!/bin/sh
# Memasang satu versi API: backup, migration, ganti container, lalu periksa kesehatannya.
#   ./rilis.sh 1.2.0
# Gagal sebelum langkah 3: versi lama tidak tersentuh. Gagal di langkah 3: versi lama dijalankan kembali.
set -eu
cd "$(dirname "$0")"
baru=${1:?isi versinya, misalnya ./rilis.sh 1.2.0}
lama=$(sed -n 's/^RILIS=//p' .env)
docker image inspect "apotek-api:$baru" > /dev/null

if [ -n "$lama" ]; then
  echo "1/3 Backup sebelum rilis (versi $lama)"
  RILIS=$lama docker compose run --rm api node dist/scripts/backup.js
else
  echo "1/3 Pemasangan pertama: membuat role dan database"
  RILIS=$baru docker compose run --rm migrate node dist/scripts/db-provision.js
fi

echo "2/3 Migration"
RILIS=$baru docker compose run --rm migrate

echo "3/3 Menjalankan versi $baru"
if ! RILIS=$baru docker compose up -d --wait api; then
  RILIS=$baru docker compose logs --tail 30 api
  echo "Versi $baru gagal menyala."
  [ -z "$lama" ] || { echo "Menjalankan kembali versi $lama."; RILIS=$lama docker compose up -d --wait api; }
  exit 1
fi
sed -i "s/^RILIS=.*/RILIS=$baru/" .env
echo "Versi $baru berjalan."
