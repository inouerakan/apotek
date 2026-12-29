import pg from "pg";

interface RoleUrl {
  role: string;
  password: string;
}

function credentials(url: string): RoleUrl {
  const parsed = new URL(url);
  return { role: decodeURIComponent(parsed.username), password: decodeURIComponent(parsed.password) };
}

/**
 * Membuat role database dan database kosong. Dijalankan sekali oleh superuser PostgreSQL.
 * Role aplikasi dan backup tidak memiliki tabel dan bukan superuser.
 */
export async function provisionDatabase(options: {
  adminUrl: string;
  ownerUrl: string;
  appUrl: string;
  backupUrl?: string | undefined;
}) {
  const owner = credentials(options.ownerUrl);
  const others = [options.appUrl, options.backupUrl].filter((url) => url !== undefined).map(credentials);
  if (others.some((other) => other.role === owner.role)) {
    throw new Error("DATABASE_URL harus memakai role yang berbeda dari MIGRATION_DATABASE_URL.");
  }

  const client = new pg.Client({ connectionString: options.adminUrl });
  await client.connect();
  try {
    for (const { role, password } of [owner, ...others]) {
      const name = pg.escapeIdentifier(role);
      const exists = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);
      if (exists.rowCount === 0) await client.query(`CREATE ROLE ${name}`);
      await client.query(
        `ALTER ROLE ${name} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD ${pg.escapeLiteral(password)}`,
      );
    }
    const database = new URL(options.ownerUrl).pathname.slice(1);
    const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [database]);
    if (exists.rowCount === 0) {
      await client.query(`CREATE DATABASE ${pg.escapeIdentifier(database)} OWNER ${pg.escapeIdentifier(owner.role)}`);
      await client.query(`REVOKE ALL ON DATABASE ${pg.escapeIdentifier(database)} FROM PUBLIC`);
    }
    for (const { role } of others) {
      await client.query(`GRANT CONNECT ON DATABASE ${pg.escapeIdentifier(database)} TO ${pg.escapeIdentifier(role)}`);
    }
  } finally {
    await client.end();
  }
}
