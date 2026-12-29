import { randomBytes, randomInt } from "node:crypto";
import argon2 from "argon2";
import { z } from "zod";

/** Parameter minimum OWASP untuk Argon2id; muat di VPS 2 GB. */
const OPTIONS = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

const COMMON = /^(password|qwerty|admin|apotek|mandala|rahasia|12345|abcde)/i;

export const newPassword = z
  .string({ error: "Kata sandi wajib diisi." })
  .min(10, "Kata sandi minimal 10 karakter.")
  .max(128, "Kata sandi maksimal 128 karakter.")
  .refine((value) => !COMMON.test(value) && new Set(value).size >= 5, "Kata sandi terlalu mudah ditebak.");

export const hashPassword = (password: string) => argon2.hash(password, OPTIONS);

let decoy: Promise<string> | undefined;

/** Waktu proses dibuat sama untuk username yang tidak ada, supaya keberadaan akun tidak bocor. */
export async function verifyPassword(hash: string | null, password: string): Promise<boolean> {
  decoy ??= hashPassword(randomBytes(16).toString("hex"));
  const matches = await argon2.verify(hash ?? (await decoy), password);
  return hash !== null && matches;
}

/** Tanpa 0/O/o dan 1/l/I, karena kata sandi sementara biasanya ditulis tangan lalu diketik ulang. */
const READABLE = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

export const temporaryPassword = () => Array.from({ length: 16 }, () => READABLE[randomInt(READABLE.length)]).join("");
