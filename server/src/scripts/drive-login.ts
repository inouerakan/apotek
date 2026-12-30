/**
 * Menghubungkan Google Drive untuk salinan backup. Dijalankan sekali di komputer owner yang punya browser:
 *   npm run backup:drive-login -- --client <client_secret.json> --out <berkas kredensial>
 * Langkah menyiapkan client OAuth ada di docs/BACKUP-RESTORE.md.
 */
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { signInToDrive } from "../modules/backups/drive-login.js";
import { GoogleDriveStorage } from "../modules/backups/google-drive.js";

const { values } = parseArgs({
  options: {
    client: { type: "string" },
    out: { type: "string" },
    folder: { type: "string", default: "Backup Apotek Mandala Medika" },
  },
});
if (!values.client || !values.out) {
  console.error("Pemakaian: npm run backup:drive-login -- --client <client_secret.json> --out <berkas kredensial>");
  process.exit(1);
}
const credentials = await signInToDrive(await readFile(values.client, "utf8"), (url) => {
  console.log(`Buka alamat ini di browser lalu setujui aksesnya:\n\n${url}\n`);
});
await writeFile(values.out, `${JSON.stringify(credentials, null, 2)}\n`, { flag: "wx", mode: 0o600 });
const folderId = await new GoogleDriveStorage({ credentialsPath: values.out, folderId: "" }).createFolder(values.folder);
console.log(`Terhubung. Pindahkan ${values.out} ke server, lalu isi di server/.env:\n`);
console.log(`GOOGLE_DRIVE_ENABLED=true\nGOOGLE_DRIVE_FOLDER_ID=${folderId}\nGOOGLE_APPLICATION_CREDENTIALS=<letak berkas itu di server>`);
