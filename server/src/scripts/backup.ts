/**
 * Membuat satu backup sekarang, misalnya sebelum migration atau rilis:
 *   npm run backup
 * Kunci enkripsi dibuat sekali di komputer owner, bukan di server:
 *   npm run backup:keygen -- --out D:/kunci-apotek/backup-key.txt
 */
import { loadConfig } from "../config/env.js";
import { createDatabase } from "../db/client.js";
import { backupDeps, runBackup } from "../modules/backups/backups.service.js";

const config = loadConfig();
const database = createDatabase(config.DATABASE_URL, { max: 2 });
try {
  const deps = backupDeps({
    db: database.db,
    config,
    clock: () => new Date(),
    onError: (message, error) => console.error(`${message}:`, error),
  });
  const run = await runBackup(deps, "MANUAL", null);
  console.log(`Status : ${run.status}`);
  if (run.fileKey) {
    console.log(`Berkas : ${deps.local.pathOf(run.fileKey)}`);
    console.log(`SHA-256: ${run.checksumSha256}`);
    console.log(`Di luar server: ${run.offsiteStatus}`);
  }
  if (run.errorMessage) console.error(run.errorMessage);
  if (run.status !== "SUCCESS") process.exitCode = 1;
} finally {
  await database.close();
}
