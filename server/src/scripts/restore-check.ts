/**
 * Uji restore berkala. Memulihkan arsip ke database sementara, menjalankan aplikasi di atasnya, lalu menghapusnya:
 *   npm run restore:check -- --file <arsip.tar> --identity <private key> [--report hasil.json]
 * Butuh ADMIN_DATABASE_URL: superuser PostgreSQL khusus uji, bukan server production.
 * Berkas laporan dicatat di aplikasi lewat menu Backup → Catat uji restore.
 */
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { restoreDrill } from "../modules/backups/drill.js";
import { readIdentities } from "../modules/backups/restore.js";

const { values } = parseArgs({
  options: { file: { type: "string" }, identity: { type: "string" }, report: { type: "string" } },
});
const adminUrl = process.env["ADMIN_DATABASE_URL"];
if (!values.file || !values.identity || !adminUrl) {
  console.error("Isi ADMIN_DATABASE_URL, lalu: npm run restore:check -- --file <arsip.tar> --identity <private key>");
  process.exit(1);
}
try {
  const report = await restoreDrill({
    archivePath: values.file,
    identities: await readIdentities(values.identity),
    adminUrl,
    pgBinDir: process.env["PG_BIN_DIR"] || undefined,
    onStep: (step) => console.log(`${step.ok ? "OK   " : "GAGAL"} ${step.name}: ${step.detail} (${step.ms} ms)`),
  });
  if (values.report) await writeFile(values.report, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(`\nUji restore ${report.ok ? "BERHASIL" : "GAGAL"} dalam ${(report.durationMs / 1000).toFixed(1)} detik.`);
  if (!report.ok) process.exitCode = 1;
} catch (error) {
  console.error(`Uji restore tidak bisa dijalankan: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
