/**
 * Membuat pasangan kunci backup. Jalankan di komputer owner, bukan di server:
 *   npm run backup:keygen -- --out <berkas private key>
 */
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { generateX25519Identity, identityToRecipient } from "age-encryption";

const { values } = parseArgs({ options: { out: { type: "string" } } });
if (!values.out) {
  console.error("Sebutkan tempat menyimpan private key: --out <berkas>");
  process.exit(1);
}
const identity = await generateX25519Identity();
const recipient = await identityToRecipient(identity);
const content = `# Private key backup Apotek Mandala Medika. RAHASIA. Tanpa berkas ini backup tidak bisa dibuka.\n# Public key: ${recipient}\n${identity}\n`;
// "wx": kunci lama tidak pernah tertimpa, karena backup lama hanya bisa dibuka dengan kunci lama.
await writeFile(values.out, content, { flag: "wx", mode: 0o600 });
console.log(`Private key disimpan di ${values.out}. Simpan dua salinan di tempat berbeda, jangan di server.`);
console.log(`Isi di server: BACKUP_ENCRYPTION_RECIPIENT=${recipient}`);
