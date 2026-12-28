/** Membuat role dan database dari URL di environment. Butuh ADMIN_DATABASE_URL (superuser). */
import { provisionDatabase } from "../db/provision.js";

const { ADMIN_DATABASE_URL, MIGRATION_DATABASE_URL, DATABASE_URL, BACKUP_DATABASE_URL } = process.env;
if (!ADMIN_DATABASE_URL || !MIGRATION_DATABASE_URL || !DATABASE_URL) {
  console.error("Isi ADMIN_DATABASE_URL, MIGRATION_DATABASE_URL, dan DATABASE_URL terlebih dahulu.");
  process.exit(1);
}
await provisionDatabase({
  adminUrl: ADMIN_DATABASE_URL,
  ownerUrl: MIGRATION_DATABASE_URL,
  appUrl: DATABASE_URL,
  backupUrl: BACKUP_DATABASE_URL || undefined,
});
console.log("Role dan database siap. Kosongkan ADMIN_DATABASE_URL, lalu jalankan: npm run db:migrate");
