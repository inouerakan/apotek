import { randomBytes } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { afterAll, beforeAll, expect, inject, it } from "vitest";
import { migrateDatabase, MIGRATIONS_FOLDER, roleOf } from "../../src/db/migrate.js";
import { provisionDatabase } from "../../src/db/provision.js";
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

it("naik dari versi skema sebelumnya tanpa mengubah data yang sudah ada", async () => {
  await migrate(drizzle({ client: db }), { migrationsFolder: previousVersion() });
  const applied = async () => Number((await db.query("select count(*) as n from drizzle.__drizzle_migrations")).rows[0].n);
  const before = await applied();
  await db.query(`
    insert into patients (medical_record_no, name) values ('RM-000001', 'Pasien Uji Lama');
    insert into units (code, name) values ('UJI', 'Satuan Uji');
    insert into medicines (name, base_unit_id, min_stock) select 'Obat Uji Lama', id, 12.5 from units where code = 'UJI';
    insert into medicine_prices (medicine_id, purchase_cost, selling_price, markup_mode, markup_value, effective_from)
      select id, 1000, 1200, 'PERCENT', 20, '2026-01-01' from medicines;
  `);
  const read = async (table: string) => (await db.query(`select * from ${table} order by id`)).rows;
  const saved = { patients: await read("patients"), medicines: await read("medicines"), prices: await read("medicine_prices") };

  await migrateDatabase({ ownerUrl: url("owner"), appRole: roleOf(url("app")), backupRole: roleOf(url("backup")) });

  expect(await applied()).toBe(before + 1);
  expect({ patients: await read("patients"), medicines: await read("medicines"), prices: await read("medicine_prices") }).toEqual(saved);
  // Aturan versi baru langsung berlaku untuk data lama.
  await expect(
    db.query(`insert into medicine_prices (medicine_id, purchase_cost, selling_price, markup_mode, markup_value, effective_from, effective_to)
      select id, 1, 1, 'PERCENT', 0, '2026-02-01', '2026-03-01' from medicines`),
  ).rejects.toThrow(/medicine_prices_no_overlap/);
  const roles = await db.query("select count(*)::int as n from roles");
  expect(roles.rows[0].n).toBe(4);
});
