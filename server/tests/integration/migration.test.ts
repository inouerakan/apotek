import { randomBytes } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateX25519Identity, identityToRecipient } from "age-encryption";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { afterAll, beforeAll, expect, inject, it } from "vitest";
import { loadConfig } from "../../src/config/env.js";
import { migrateDatabase, MIGRATIONS_FOLDER, roleOf } from "../../src/db/migrate.js";
import { provisionDatabase } from "../../src/db/provision.js";
import * as schema from "../../src/db/schema/index.js";
import { backupDeps, runBackup } from "../../src/modules/backups/backups.service.js";
import { restoreDrill } from "../../src/modules/backups/drill.js";
import { pgBinDir } from "../helpers/backup.js";
import { urlFor } from "../helpers/global-setup.js";

const name = `apotek_test_upgrade_${randomBytes(4).toString("hex")}`;
const url = (kind: "owner" | "app" | "backup") => urlFor(inject("adminUrl"), name, kind);
let folder: string;
let db: pg.Client;

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), "apotek-migrasi-"));
  await provisionDatabase({ adminUrl: inject("adminUrl"), ownerUrl: url("owner"), appUrl: url("app"), backupUrl: url("backup") });
  db = new pg.Client({ connectionString: url("owner") });
  await db.connect();
  await migrate(drizzle({ client: db }), { migrationsFolder: previousVersion() });
  await insertOldData();
});
afterAll(async () => {
  await db.end();
  const admin = new pg.Client({ connectionString: inject("adminUrl") });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.end();
  rmSync(folder, { recursive: true, force: true });
});

/** Salinan folder migration tanpa berkas terakhir: keadaan database satu rilis sebelumnya. */
function previousVersion(): string {
  const journal = JSON.parse(readFileSync(join(MIGRATIONS_FOLDER, "meta/_journal.json"), "utf8"));
  journal.entries.pop();
  mkdirSync(join(folder, "meta"));
  writeFileSync(join(folder, "meta/_journal.json"), JSON.stringify(journal));
  for (const { tag } of journal.entries) copyFileSync(join(MIGRATIONS_FOLDER, `${tag}.sql`), join(folder, `${tag}.sql`));
  return folder;
}

async function insertOldData() {
  await db.query(`
    insert into patients (medical_record_no, name) values ('RM-000001', 'Pasien Uji Lama');
    insert into units (code, name) values ('UJI', 'Satuan Uji');
    insert into medicines (name, base_unit_id, min_stock) select 'Obat Uji Lama', id, 12.5 from units where code = 'UJI';
    insert into medicine_prices (medicine_id, purchase_cost, selling_price, markup_mode, markup_value, effective_from)
      select id, 1000, 1200, 'PERCENT', 20, '2026-01-01' from medicines;
    insert into users (username, display_name, password_hash) values ('uji.lama', 'Petugas Uji Lama', 'x');
    insert into pharmacy_settings (pharmacy_name) values ('Apotek Uji Lama');
    insert into purchase_invoices (invoice_no, purchase_date, status, subtotal_cost, grand_total_cost, created_by)
      select 'PB-LAMA', '2026-01-02', 'POSTED', 5000, 5000, id from users;
    insert into purchase_invoice_items (purchase_invoice_id, medicine_id, medicine_name_snapshot, unit_id, unit_label_snapshot,
        qty, unit_cost, line_total, to_base_factor, base_qty, sort_order)
      select p.id, m.id, m.name, m.base_unit_id, 'UJI', 5, 1000, 5000, 1, 5, 0 from purchase_invoices p, medicines m;
    insert into inventory_batches (medicine_id, purchase_invoice_item_id, source, received_qty, remaining_qty, unit_cost)
      select medicine_id, id, 'PURCHASE', 5, 5, 1000 from purchase_invoice_items;
    insert into stock_movements (medicine_id, batch_id, movement_type, quantity_delta, unit_cost_snapshot, reference_type,
        reference_id, reference_line_id, actor_user_id)
      select b.medicine_id, b.id, 'PURCHASE_IN', 5, 1000, 'PURCHASE_INVOICE', p.id, b.purchase_invoice_item_id, p.created_by
      from inventory_batches b, purchase_invoices p;
  `);
}

// `deploy/rilis.sh` membuat backup tepat sebelum migration, jadi berkas itulah yang dipulihkan bila rilisnya bermasalah.
it("backup dari versi skema sebelumnya tetap bisa dipulihkan oleh versi ini", async () => {
  const identity = await generateX25519Identity();
  const config = loadConfig({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    DATABASE_URL: url("app"),
    BACKUP_DATABASE_URL: url("owner"),
    ACCESS_TOKEN_SECRET: randomBytes(32).toString("hex"),
    REFRESH_TOKEN_SECRET: randomBytes(32).toString("hex"),
    BACKUP_DIR: join(folder, "backup"),
    BACKUP_ENCRYPTION_RECIPIENT: await identityToRecipient(identity),
    ...(pgBinDir ? { PG_BIN_DIR: pgBinDir } : {}),
  });
  const onError = (message: string, error: unknown) => {
    throw new Error(message, { cause: error });
  };
  const deps = backupDeps({ db: drizzle({ client: db, schema }), config, clock: () => new Date(), onError });
  const run = await runBackup(deps, "MANUAL", null);
  const report = await restoreDrill({
    archivePath: join(config.BACKUP_DIR, run.fileKey!),
    identities: [identity],
    adminUrl: inject("adminUrl"),
    pgBinDir,
  });
  expect(report.steps.filter((step) => !step.ok)).toEqual([]);
  expect(report.ok).toBe(true);
});

it("naik dari versi skema sebelumnya tanpa mengubah data yang sudah ada", async () => {
  const applied = async () => Number((await db.query("select count(*) as n from drizzle.__drizzle_migrations")).rows[0].n);
  const before = await applied();
  const TABLES = ["patients", "medicines", "medicine_prices", "pharmacy_settings", "purchase_invoices", "purchase_invoice_items",
    "inventory_batches", "stock_movements"];
  const read = async () => {
    const rows: Record<string, unknown[]> = {};
    for (const table of TABLES) rows[table] = (await db.query(`select * from ${table} order by id`)).rows;
    return rows;
  };
  const saved = await read();
  expect(Object.values(saved).map((rows) => rows.length)).toEqual(TABLES.map(() => 1));

  await migrateDatabase({ ownerUrl: url("owner"), appRole: roleOf(url("app")), backupRole: roleOf(url("backup")) });

  expect(await applied()).toBe(before + 1);
  // Kolom baru boleh bertambah; yang sudah ada harus sama persis.
  expect(await read()).toMatchObject(saved);
  // Aturan versi baru langsung berlaku untuk data lama.
  await expect(
    db.query(`insert into medicine_prices (medicine_id, purchase_cost, selling_price, markup_mode, markup_value, effective_from, effective_to)
      select id, 1, 1, 'PERCENT', 0, '2026-02-01', '2026-03-01' from medicines`),
  ).rejects.toThrow(/medicine_prices_no_overlap/);
  await expect(
    db.query(`insert into stock_movements (medicine_id, batch_id, movement_type, quantity_delta, unit_cost_snapshot, reference_type,
        reference_id, reference_line_id, actor_user_id)
      select medicine_id, batch_id, movement_type, quantity_delta, unit_cost_snapshot, reference_type, reference_id, reference_line_id,
        actor_user_id from stock_movements`),
  ).rejects.toThrow(/stock_movements_receipt_uq/);
  const roles = await db.query("select count(*)::int as n from roles");
  expect(roles.rows[0].n).toBe(4);
});
