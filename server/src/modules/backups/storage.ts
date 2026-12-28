import { constants } from "node:fs";
import { access, copyFile, mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { sha256Of } from "./archive.js";

export interface BackupObject {
  path: string;
  name: string;
  sizeBytes: number;
  sha256: string;
}

/** Tempat penyimpanan backup. Mengulang `store` dengan id yang sama tidak membuat salinan ganda. */
export interface BackupStorage {
  /** Id tujuan, dipesan sebelum mengirim supaya pengiriman yang terputus bisa diulang dengan aman. */
  reserveId(name: string): Promise<string>;
  /** Selesai hanya bila isi yang tersimpan terbukti sama dengan sumbernya. */
  store(object: BackupObject, id: string): Promise<void>;
  remove(id: string): Promise<void>;
}

export class ChecksumMismatch extends Error {
  constructor(where: string) {
    super(`Checksum berkas di ${where} tidak cocok.`);
  }
}

/** Folder privat di server. Id berkas = nama berkasnya. */
export class LocalPrivateStorage implements BackupStorage {
  readonly #directory: string;

  constructor(directory: string) {
    this.#directory = resolve(directory);
  }

  /** Menyiapkan folder dan membuang berkas setengah jadi dari proses yang mati lebih dari sehari lalu. */
  async prepare() {
    await mkdir(this.#directory, { recursive: true, mode: 0o700 });
    for (const name of await readdir(this.#directory)) {
      if (!name.endsWith(".part")) continue;
      const { mtimeMs } = await stat(this.pathOf(name));
      if (Date.now() - mtimeMs > 24 * 3_600_000) await rm(this.pathOf(name), { force: true });
    }
  }

  pathOf(id: string) {
    return join(this.#directory, id);
  }

  exists(id: string) {
    return access(this.pathOf(id), constants.R_OK).then(
      () => true,
      () => false,
    );
  }

  reserveId(name: string) {
    return Promise.resolve(name);
  }

  async store(object: BackupObject, id: string) {
    const partial = `${this.pathOf(id)}.part`;
    if (resolve(object.path) !== partial) await copyFile(object.path, partial);
    if ((await sha256Of(partial)) !== object.sha256) {
      await rm(partial, { force: true });
      throw new ChecksumMismatch("server");
    }
    await rename(partial, this.pathOf(id));
  }

  async remove(id: string) {
    await rm(this.pathOf(id), { force: true });
  }
}
