import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { seedReference } from "./seed-reference.js";
import * as schema from "./schema/index.js";

export const MIGRATIONS_FOLDER = fileURLToPath(new URL("./migrations", import.meta.url));

const quote = (name: string) => pg.escapeIdentifier(name);
export const roleOf = (url: string) => decodeURIComponent(new URL(url).username);

/** Tabel yang barisnya boleh dihapus aplikasi. Sisanya hanya bisa ditambah atau diubah. */
const DELETABLE = [
  "idempotency_keys",
  "user_roles",
  "role_permissions",
  "purchase_invoice_items",
  "purchase_order_items",
  "dosage_instruction_history",
];
const APPEND_ONLY = [
  "stock_movements",
  "audit_logs",
  "sale_items",
  "sale_payments",
  "sale_voids",
  "dispensing_event_items",
  "purchase_order_documents",
];

async function applyGrants(client: pg.Client, appRole: string, backupRole?: string) {
  const app = quote(appRole);
  await client.query(`
    GRANT USAGE ON SCHEMA public, drizzle TO ${app};
    GRANT SELECT ON ALL TABLES IN SCHEMA drizzle TO ${app};
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${app};
    GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO ${app};
    REVOKE UPDATE ON ${APPEND_ONLY.join(", ")} FROM ${app};
    GRANT DELETE ON ${DELETABLE.join(", ")} TO ${app};
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${app};
  `);
  if (backupRole) {
    const backup = quote(backupRole);
    await client.query(`
      GRANT USAGE ON SCHEMA public, drizzle TO ${backup};
      GRANT SELECT ON ALL TABLES IN SCHEMA public, drizzle TO ${backup};
      GRANT SELECT ON ALL SEQUENCES IN SCHEMA public, drizzle TO ${backup};
    `);
  }
}

/** Migration, hak akses, dan data referensi. Aman dijalankan berulang. */
export async function migrateDatabase(options: { ownerUrl: string; appRole: string; backupRole?: string }) {
  const client = new pg.Client({ connectionString: options.ownerUrl, application_name: "apotek-migrate" });
  await client.connect();
  try {
    // Dua rilis yang berjalan bersamaan tidak boleh memigrasi berbarengan.
    await client.query("SELECT pg_advisory_lock(hashtext('apotek-migrate'))");
    const db = drizzle({ client, schema });
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    await applyGrants(client, options.appRole, options.backupRole);
    await seedReference(db);
  } finally {
    await client.end();
  }
}
