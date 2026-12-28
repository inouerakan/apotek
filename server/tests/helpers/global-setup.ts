import pg from "pg";
import type { TestProject } from "vitest/node";
import { migrateDatabase, roleOf } from "../../src/db/migrate.js";
import { provisionDatabase } from "../../src/db/provision.js";

declare module "vitest" {
  export interface ProvidedContext {
    adminUrl: string;
    template: string;
  }
}

/** Role khusus tes, terpisah dari role database pengembangan. */
export function urlFor(adminUrl: string, database: string, kind: "owner" | "app" | "backup" | "admin"): string {
  const url = new URL(adminUrl);
  url.pathname = `/${database}`;
  if (kind !== "admin") {
    url.username = `apotek_test_${kind}`;
    url.password = `test-only-${kind}`;
  }
  return url.toString();
}

/** Membangun satu database templat dari kosong; tiap berkas tes menyalinnya. */
export default async function setup(project: TestProject) {
  const adminUrl = process.env["TEST_ADMIN_DATABASE_URL"];
  if (!adminUrl) throw new Error("Isi TEST_ADMIN_DATABASE_URL (superuser PostgreSQL khusus tes).");
  const template = `apotek_test_template_${process.pid}`;

  await provisionDatabase({
    adminUrl,
    ownerUrl: urlFor(adminUrl, template, "owner"),
    appUrl: urlFor(adminUrl, template, "app"),
    backupUrl: urlFor(adminUrl, template, "backup"),
  });
  await migrateDatabase({
    ownerUrl: urlFor(adminUrl, template, "owner"),
    appRole: roleOf(urlFor(adminUrl, template, "app")),
    backupRole: roleOf(urlFor(adminUrl, template, "backup")),
  });

  project.provide("adminUrl", adminUrl);
  project.provide("template", template);

  return async () => {
    const client = new pg.Client({ connectionString: adminUrl });
    await client.connect();
    await client.query(`DROP DATABASE IF EXISTS ${template} WITH (FORCE)`);
    await client.end();
  };
}
