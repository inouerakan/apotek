import { generateX25519Identity, identityToRecipient } from "age-encryption";
import { backupDeps, type BackupDeps } from "../../src/modules/backups/backups.service.js";
import { createTestApp, LONG_SESSION } from "./app.js";

export const pgBinDir = process.env["PG_BIN_DIR"] || undefined;

/** Aplikasi uji yang siap membuat backup sungguhan, beserta private key untuk membukanya. */
export async function createBackupApp() {
  const identity = await generateX25519Identity();
  const t = await createTestApp({
    ...LONG_SESSION,
    BACKUP_ENCRYPTION_RECIPIENT: await identityToRecipient(identity),
    ...(pgBinDir ? { PG_BIN_DIR: pgBinDir } : {}),
  });
  /** Kesalahan yang dilaporkan sejak `deps` terakhir dipanggil. */
  const errors: unknown[] = [];
  const deps = (change: Partial<BackupDeps> = {}): BackupDeps => {
    errors.length = 0;
    const { config, clock } = t.app.deps;
    const onError = (message: string, error: unknown) => errors.push([message, error]);
    return { ...backupDeps({ db: t.database.db, config, clock, onError }), ...change };
  };
  return { t, identity, errors, deps };
}
