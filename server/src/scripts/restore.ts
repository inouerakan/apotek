/**
 * Memulihkan arsip backup ke database BARU yang kosong:
 *   npm run restore -- --file <arsip.tar> --identity <private key> --target postgresql://owner:sandi@host:5432/apotek_restore
 */
import { parseArgs } from "node:util";
import { openArchive, readIdentities, restoreArchive, StepLog } from "../modules/backups/restore.js";

const { values } = parseArgs({
  options: { file: { type: "string" }, identity: { type: "string" }, target: { type: "string" } },
});
const { file, identity, target } = values;
if (!file || !identity || !target) {
  console.error("Pemakaian: npm run restore -- --file <arsip.tar> --identity <private key> --target <URL database kosong>");
  process.exit(1);
}

const sameDatabase = (a: string, b: string) => {
  const [first, second] = [new URL(a), new URL(b)];
  return first.hostname === second.hostname && (first.port || "5432") === (second.port || "5432") && first.pathname === second.pathname;
};
const inUse = [process.env["DATABASE_URL"], process.env["MIGRATION_DATABASE_URL"]].filter((url) => url !== undefined && url !== "");
if (inUse.some((url) => sameDatabase(url!, target))) {
  console.error("Target sama dengan database yang sedang dipakai aplikasi. Pakai database baru.");
  process.exit(1);
}

try {
  const archive = await openArchive(file);
  console.log(`Backup ${archive.manifest.backup_type} dari ${archive.manifest.created_at}`);
  const log = new StepLog((step) => console.log(`${step.ok ? "OK   " : "GAGAL"} ${step.name}: ${step.detail} (${step.ms} ms)`));
  const pgBinDir = process.env["PG_BIN_DIR"] || undefined;
  await restoreArchive(log, archive, { identities: await readIdentities(identity), targetUrl: target, pgBinDir });
  console.log("\nSelesai. Pasang hak akses dengan `npm run db:migrate` pada database ini, uji aplikasinya,");
  console.log("lalu alihkan DATABASE_URL hanya setelah disetujui pemilik apotek.");
} catch (error) {
  console.error(`\nRestore dihentikan: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
