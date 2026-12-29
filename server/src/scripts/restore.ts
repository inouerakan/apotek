/**
 * Memulihkan arsip backup ke database BARU yang kosong; database yang sudah berisi tabel selalu ditolak:
 *   npm run restore -- --file <arsip.tar> --identity <private key> [--target postgresql://owner:sandi@host:5432/apotek_restore]
 * Tanpa --target, tujuannya database di MIGRATION_DATABASE_URL.
 */
import { parseArgs } from "node:util";
import { openArchive, readIdentities, restoreArchive, StepLog } from "../modules/backups/restore.js";

const { values } = parseArgs({
  options: { file: { type: "string" }, identity: { type: "string" }, target: { type: "string" } },
});
const { file, identity } = values;
const target = values.target ?? process.env["MIGRATION_DATABASE_URL"];
if (!file || !identity || !target) {
  console.error("Pemakaian: npm run restore -- --file <arsip.tar> --identity <private key> --target <URL database kosong>");
  process.exit(1);
}

try {
  const archive = await openArchive(file);
  const { host, pathname } = new URL(target);
  console.log(`Backup ${archive.manifest.backup_type} dari ${archive.manifest.created_at} ke database ${pathname.slice(1)} di ${host}`);
  const log = new StepLog((step) => console.log(`${step.ok ? "OK   " : "GAGAL"} ${step.name}: ${step.detail} (${step.ms} ms)`));
  const pgBinDir = process.env["PG_BIN_DIR"] || undefined;
  await restoreArchive(log, archive, { identities: await readIdentities(identity), targetUrl: target, pgBinDir });
  console.log("\nSelesai. Pasang hak akses dengan menjalankan migration pada database ini, uji aplikasinya,");
  console.log("lalu pakai untuk production hanya setelah disetujui pemilik apotek.");
} catch (error) {
  console.error(`\nRestore dihentikan: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
