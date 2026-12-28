import { z } from "zod";
import type { Dump } from "./dump.js";

export const DUMP_ENTRY = "database.dump.age";
export const MANIFEST_ENTRY = "manifest.json";
export const GUIDE_ENTRY = "CARA-MEMULIHKAN.txt";

export const manifestSchema = z.object({
  format: z.literal(1),
  application: z.literal("apotek-mandala-medika"),
  backup_id: z.uuid(),
  backup_type: z.enum(["DAILY", "WEEKLY", "QUARTERLY", "MANUAL"]),
  created_at: z.iso.datetime(),
  server_version: z.string(),
  facts: z.object({
    schema_version: z.number(),
    tables: z.record(z.string(), z.number()),
    totals: z.record(z.string(), z.string()),
    violations: z.record(z.string(), z.number()),
  }),
  dump: z.object({
    file: z.literal(DUMP_ENTRY),
    format: z.literal("pg_dump custom"),
    size_bytes: z.number(),
    sha256: z.string(),
    encrypted_size_bytes: z.number(),
    encrypted_sha256: z.string(),
    /** Public key, bukan rahasia: menunjukkan private key mana yang dibutuhkan. */
    recipients: z.array(z.string()),
  }),
});

export type Manifest = z.output<typeof manifestSchema>;

export function buildManifest(input: {
  id: string;
  type: Manifest["backup_type"];
  createdAt: Date;
  recipients: readonly string[];
  dump: Dump;
}): Manifest {
  const { dump } = input;
  return {
    format: 1,
    application: "apotek-mandala-medika",
    backup_id: input.id,
    backup_type: input.type,
    created_at: input.createdAt.toISOString(),
    server_version: dump.server_version,
    facts: dump.facts,
    dump: {
      file: DUMP_ENTRY,
      format: "pg_dump custom",
      size_bytes: dump.plain.size,
      sha256: dump.plain.sha256,
      encrypted_size_bytes: dump.encrypted.size,
      encrypted_sha256: dump.encrypted.sha256,
      recipients: [...input.recipients],
    },
  };
}

/** Ikut di setiap arsip, karena saat dibutuhkan server dan dokumentasinya mungkin sudah tidak ada. */
export const guide = (manifest: Manifest) => `CARA MEMULIHKAN BACKUP APOTEK MANDALA MEDIKA

Dibuat        : ${manifest.created_at}
PostgreSQL    : ${manifest.server_version}
Versi skema   : ${manifest.facts.schema_version}
Kunci publik  : ${manifest.dump.recipients.join(", ")}

${DUMP_ENTRY} berisi data pasien yang terenkripsi. Untuk membukanya dibutuhkan private key (AGE-SECRET-KEY-...)
pasangan kunci publik di atas. Tanpa private key, isinya tidak bisa dipulihkan oleh siapa pun.

Pulihkan selalu ke database BARU yang terpisah. Jangan menimpa database yang sedang dipakai.

CARA A - dengan folder "server" aplikasi ini (checksum dan isi diperiksa otomatis)

  npm run restore -- --file <berkas ini> --identity <berkas private key> --target postgresql://pemilik:sandi@host/apotek_restore

CARA B - tanpa aplikasi; butuh "tar", "age", dan PostgreSQL ${manifest.server_version.split(".")[0]} atau lebih baru

  1. tar -xf <berkas ini>
  2. sha256sum ${DUMP_ENTRY}
     Hasilnya harus: ${manifest.dump.encrypted_sha256}
  3. createdb apotek_restore
  4. age -d -i <berkas private key> ${DUMP_ENTRY} | pg_restore --no-owner --no-privileges --exit-on-error -d apotek_restore
  5. Bandingkan jumlah baris tiap tabel dengan "facts.tables" di ${MANIFEST_ENTRY}.

SETELAH ITU

  npm run db:migrate    memasang hak akses role aplikasi
  Arahkan DATABASE_URL ke database hasil restore hanya setelah disetujui pemilik apotek.
`;
