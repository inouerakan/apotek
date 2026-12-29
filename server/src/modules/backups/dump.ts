import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { PassThrough, Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { Encrypter } from "age-encryption";
import pg from "pg";
import { databaseFacts, type DatabaseFacts } from "./facts.js";
import { runPgTool } from "./pg-tools.js";

/** Meneruskan isi stream sambil menghitung ukuran dan SHA-256-nya. */
export function meter() {
  const hash = createHash("sha256");
  const result = { size: 0, sha256: "" };
  const stream = new PassThrough({
    transform(chunk: Buffer, _encoding, done) {
      hash.update(chunk);
      result.size += chunk.length;
      done(null, chunk);
    },
    flush(done) {
      result.sha256 = hash.digest("hex");
      done();
    },
  });
  return { stream, result };
}

export interface Dump {
  facts: DatabaseFacts;
  server_version: string;
  plain: { size: number; sha256: string };
  encrypted: { size: number; sha256: string };
}

/**
 * pg_dump → age → berkas. Isi database tidak pernah menyentuh disk dalam keadaan terbuka.
 * Angka pembanding dihitung pada snapshot yang sama dengan dump, jadi transaksi kasir yang masuk
 * selama backup tidak membuat keduanya berbeda.
 */
export async function dumpEncrypted(options: {
  databaseUrl: string;
  recipients: readonly string[];
  path: string;
  pgBinDir?: string | undefined;
}): Promise<Dump> {
  const encrypter = new Encrypter();
  for (const recipient of options.recipients) encrypter.addRecipient(recipient);

  const client = new pg.Client({ connectionString: options.databaseUrl, application_name: "apotek-backup" });
  await client.connect();
  try {
    await client.query("begin isolation level repeatable read, read only");
    const snapshot = await client.query<{ id: string }>("select pg_export_snapshot() as id");
    const version = await client.query<{ server_version: string }>("show server_version");
    const facts = await databaseFacts(client);

    const { child, finished } = runPgTool(
      "pg_dump",
      ["--format=custom", "--no-owner", "--no-privileges", `--snapshot=${snapshot.rows[0]!.id}`],
      options.databaseUrl,
      options.pgBinDir,
    );
    const plain = meter();
    const encrypted = meter();
    const writing = encrypter
      .encrypt(Readable.toWeb(child.stdout.pipe(plain.stream)))
      .then((cipher) =>
        pipeline(
          Readable.fromWeb(cipher),
          encrypted.stream,
          createWriteStream(options.path, { mode: 0o600, flush: true }),
        ),
      );
    // Kegagalan di satu sisi menghentikan sisi lainnya. Keduanya ditunggu supaya berkasnya sudah tertutup saat dihapus.
    const failures: unknown[] = [];
    const stop = (error: unknown) => {
      failures.push(error);
      plain.stream.destroy();
      child.kill();
    };
    await Promise.all([finished.catch(stop), writing.catch(stop)]);
    if (failures.length > 0) throw failures[0];
    return {
      facts,
      server_version: version.rows[0]!.server_version,
      plain: plain.result,
      encrypted: encrypted.result,
    };
  } finally {
    await client.end();
  }
}
