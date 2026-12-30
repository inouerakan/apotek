import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { pipeline } from "node:stream/promises";
import { Decrypter } from "age-encryption";
import pg from "pg";
import { openRange, readTar, sha256Of, type TarRange } from "./archive.js";
import { meter } from "./dump.js";
import { databaseFacts } from "./facts.js";
import { DUMP_ENTRY, MANIFEST_ENTRY, manifestSchema, type Manifest } from "./manifest.js";
import { runPgTool } from "./pg-tools.js";

export interface Step {
  name: string;
  ok: boolean;
  detail: string;
  ms: number;
}

/** Menjalankan langkah berurutan dan mencatat hasilnya; berhenti di langkah pertama yang gagal. */
export class StepLog {
  readonly steps: Step[] = [];
  readonly #onStep: (step: Step) => void;

  constructor(onStep: (step: Step) => void = () => {}) {
    this.#onStep = onStep;
  }

  async run(name: string, work: () => Promise<string>): Promise<void> {
    const start = performance.now();
    const finish = (ok: boolean, detail: string) => {
      const step = { name, ok, detail: detail.slice(0, 500), ms: Math.round(performance.now() - start) };
      this.steps.push(step);
      this.#onStep(step);
    };
    try {
      finish(true, await work());
    } catch (error) {
      finish(false, error instanceof Error ? error.message : String(error));
      throw error;
    }
  }
}

export interface Archive {
  path: string;
  manifest: Manifest;
  dump: TarRange;
}

export async function openArchive(path: string): Promise<Archive> {
  const entries = await readTar(path);
  const manifestRange = entries.get(MANIFEST_ENTRY);
  const dump = entries.get(DUMP_ENTRY);
  if (!manifestRange || !dump) throw new Error("Berkas ini bukan arsip backup Apotek Mandala Medika.");
  const text = (await buffer(openRange(path, manifestRange))).toString("utf8");
  return { path, manifest: manifestSchema.parse(JSON.parse(text)), dump };
}

/** Baris kunci dari berkas identitas age; komentar diabaikan. */
export async function readIdentities(path: string): Promise<string[]> {
  const keys = (await readFile(path, "utf8")).split(/\r?\n/).map((line) => line.trim()).filter((line) => /^AGE-SECRET-KEY-/.test(line));
  if (keys.length === 0) throw new Error("Berkas identitas tidak berisi private key age (AGE-SECRET-KEY-...).");
  return keys;
}

async function withClient<T>(url: string, work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url, application_name: "apotek-restore" });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

const differences = (expected: Record<string, number | string>, actual: Record<string, number | string>) =>
  [...new Set([...Object.keys(expected), ...Object.keys(actual)])]
    .filter((key) => String(expected[key]) !== String(actual[key]))
    .map((key) => `${key}: seharusnya ${expected[key] ?? "-"}, ada ${actual[key] ?? "-"}`);

/**
 * Memulihkan arsip ke database kosong lalu membuktikan isinya sama dengan saat backup dibuat.
 * Database yang sudah berisi tabel ditolak, sehingga perintah ini tidak bisa menimpa data yang sedang dipakai.
 */
export async function restoreArchive(
  log: StepLog,
  archive: Archive,
  options: { identities: readonly string[]; targetUrl: string; pgBinDir?: string | undefined },
) {
  const { manifest, dump, path } = archive;
  const { targetUrl } = options;

  await log.run("Checksum arsip", async () => {
    if ((await sha256Of(path, dump)) !== manifest.dump.encrypted_sha256) throw new Error("Checksum tidak cocok; berkas rusak.");
    return `${dump.size} byte, SHA-256 cocok`;
  });
  await log.run("Database tujuan kosong", () =>
    withClient(targetUrl, async (client) => {
      const found = await client.query<{ n: number }>(
        `select count(*)::int as n from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where c.relkind in ('r', 'p', 'v', 'm', 'S') and n.nspname !~ '^pg_' and n.nspname <> 'information_schema'`,
      );
      if (found.rows[0]!.n > 0) throw new Error("Database tujuan sudah berisi tabel. Pakai database baru yang kosong.");
      return "Tidak ada tabel";
    }),
  );
  await log.run("Dekripsi dan pg_restore", async () => {
    const decrypter = new Decrypter();
    for (const identity of options.identities) decrypter.addIdentity(identity);
    let plain;
    try {
      plain = await decrypter.decrypt(Readable.toWeb(openRange(path, dump)));
    } catch (error) {
      throw new Error("Private key tidak cocok dengan backup ini.", { cause: error });
    }
    const { child, finished } = runPgTool(
      "pg_restore",
      ["--no-owner", "--no-privileges", "--no-comments", "--exit-on-error", "--single-transaction", `--dbname=${new URL(targetUrl).pathname.slice(1)}`],
      targetUrl,
      options.pgBinDir,
    );
    const measured = meter();
    // Pesan pg_restore lebih berguna daripada "pipa putus" yang muncul bila prosesnya berhenti lebih dulu.
    const [restored, sent] = await Promise.allSettled([finished, pipeline(Readable.fromWeb(plain), measured.stream, child.stdin)]);
    if (restored.status === "rejected") throw restored.reason;
    if (sent.status === "rejected") throw sent.reason;
    if (measured.result.sha256 !== manifest.dump.sha256) throw new Error("Isi hasil dekripsi tidak cocok dengan manifest.");
    return `${measured.result.size} byte dipulihkan`;
  });

  const facts = await withClient(targetUrl, databaseFacts);
  await log.run("Versi skema", async () => {
    if (facts.schema_version !== manifest.facts.schema_version) throw new Error("Versi skema berbeda dari manifest.");
    return String(facts.schema_version);
  });
  await log.run("Jumlah baris per tabel", async () => {
    const wrong = differences(manifest.facts.tables, facts.tables);
    if (wrong.length > 0) throw new Error(wrong.join("; "));
    const rows = Object.values(facts.tables).reduce((sum, count) => sum + count, 0);
    return `${Object.keys(facts.tables).length} tabel, ${rows} baris, semuanya sama`;
  });
  await log.run("Total penjualan dan stok", async () => {
    const wrong = differences(manifest.facts.totals, facts.totals);
    if (wrong.length > 0) throw new Error(wrong.join("; "));
    return "Sama dengan saat backup dibuat";
  });
  await log.run("Konsistensi data", async () => {
    const wrong = Object.entries(facts.violations).filter(([, count]) => count > 0);
    if (wrong.length > 0) throw new Error(wrong.map(([name, count]) => `${name}: ${count}`).join("; "));
    return "Stok = ledger, kuota resep = penyerahan, subtotal = baris struk, penerimaan surat pesanan = faktur";
  });
}
