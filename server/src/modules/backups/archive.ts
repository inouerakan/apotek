import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

/**
 * Satu backup = satu berkas tar biasa: petunjuk dan manifest terbaca siapa pun, isi database terenkripsi.
 * Format standar dipilih supaya backup tetap bisa dibuka dengan `tar`, `age`, dan `pg_restore` tanpa aplikasi ini.
 */
const BLOCK = 512;
const MAX_SIZE = 0o77777777777;

export interface TarEntry {
  name: string;
  /** Isi langsung, atau path berkas sumber. */
  content: Buffer | string;
  size: number;
}

const octal = (value: number, length: number) => `${value.toString(8).padStart(length - 1, "0")}\0`;
const checksumOf = (header: Buffer) =>
  header.reduce((sum, byte, index) => sum + (index >= 148 && index < 156 ? 32 : byte), 0);

function tarHeader({ name, size }: TarEntry, modifiedAt: Date): Buffer {
  if (size > MAX_SIZE) throw new Error("Backup melebihi batas format arsip (8 GB).");
  const header = Buffer.alloc(BLOCK);
  header.write(name, 0, 100, "utf8");
  header.write(octal(0o600, 8), 100);
  header.write(octal(0, 8), 108);
  header.write(octal(0, 8), 116);
  header.write(octal(size, 12), 124);
  header.write(octal(Math.floor(modifiedAt.getTime() / 1000), 12), 136);
  header.write("0", 156);
  header.write("ustar\0", 257);
  header.write("00", 263);
  header.write(`${checksumOf(header).toString(8).padStart(6, "0")}\0 `, 148);
  return header;
}

async function* tarBytes(entries: readonly TarEntry[], modifiedAt: Date) {
  for (const entry of entries) {
    yield tarHeader(entry, modifiedAt);
    if (typeof entry.content === "string") yield* createReadStream(entry.content) as AsyncIterable<Buffer>;
    else yield entry.content;
    const remainder = entry.size % BLOCK;
    if (remainder > 0) yield Buffer.alloc(BLOCK - remainder);
  }
  yield Buffer.alloc(BLOCK * 2);
}

export async function writeTar(path: string, entries: readonly TarEntry[], modifiedAt: Date) {
  await pipeline(tarBytes(entries, modifiedAt), createWriteStream(path, { mode: 0o600, flush: true }));
}

export interface TarRange {
  start: number;
  size: number;
}

/** Letak setiap isi di dalam arsip, supaya bisa dibaca tanpa diekstrak ke disk. */
export async function readTar(path: string): Promise<Map<string, TarRange>> {
  const entries = new Map<string, TarRange>();
  const file = await open(path, "r");
  try {
    const { size: total } = await file.stat();
    for (let position = 0; position + BLOCK <= total; ) {
      const header = Buffer.alloc(BLOCK);
      await file.read(header, 0, BLOCK, position);
      if (header.every((byte) => byte === 0)) break;
      const text = (start: number, length: number) => header.toString("utf8", start, start + length).replace(/\0.*$/s, "");
      if (parseInt(text(148, 8), 8) !== checksumOf(header)) throw new Error("Arsip backup rusak.");
      const size = parseInt(text(124, 12), 8);
      const start = position + BLOCK;
      if (start + size > total) throw new Error("Arsip backup terpotong.");
      entries.set(text(0, 100), { start, size });
      position = start + Math.ceil(size / BLOCK) * BLOCK;
    }
  } finally {
    await file.close();
  }
  return entries;
}

export const openRange = (path: string, { start, size }: TarRange) =>
  createReadStream(path, { start, end: start + size - 1 });

export async function sha256Of(path: string, range?: TarRange): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(range ? openRange(path, range) : createReadStream(path), hash);
  return hash.digest("hex");
}
