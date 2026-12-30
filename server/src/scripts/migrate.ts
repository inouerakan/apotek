/** Migration sebagai langkah rilis. API tidak pernah menjalankan migration saat start. */
import { migrateDatabase, roleOf } from "../db/migrate.js";

const { MIGRATION_DATABASE_URL, DATABASE_URL, BACKUP_DATABASE_URL } = process.env;
if (!MIGRATION_DATABASE_URL || !DATABASE_URL) {
  console.error("Isi MIGRATION_DATABASE_URL dan DATABASE_URL terlebih dahulu.");
  process.exit(1);
}
await migrateDatabase({
  ownerUrl: MIGRATION_DATABASE_URL,
  appRole: roleOf(DATABASE_URL),
  ...(BACKUP_DATABASE_URL ? { backupRole: roleOf(BACKUP_DATABASE_URL) } : {}),
});
console.log("Migration, hak akses, dan data referensi selesai.");
