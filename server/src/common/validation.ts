import { z } from "zod";
import { isCalendarDate } from "./dates.js";
import { MAX_QTY, MAX_RUPIAH, parseScaled, QTY_SCALE } from "./decimal.js";
import { AppError } from "./errors.js";

z.config(z.locales.id());

export const uuid = z.uuid("ID tidak valid.");
export const idParams = z.strictObject({ id: uuid });

export const requiredText = (label: string, max = 200) =>
  z
    .string({ error: `${label} wajib diisi.` })
    .trim()
    .min(1, `${label} wajib diisi.`)
    .max(max, `${label} maksimal ${max} karakter.`);

/** Teks kosong disimpan sebagai null. `undefined` berarti tidak diubah. */
export const optionalText = (label: string, max = 500) =>
  z
    .string()
    .trim()
    .max(max, `${label} maksimal ${max} karakter.`)
    .nullish()
    .transform((value) => (value === undefined ? undefined : value || null));

export const reasonText = (label = "Alasan") =>
  z
    .string({ error: `${label} wajib diisi.` })
    .trim()
    .min(5, `${label} minimal 5 karakter.`)
    .max(500, `${label} maksimal 500 karakter.`);

export const dateText = (label: string) =>
  z.string({ error: `${label} wajib diisi.` }).refine(isCalendarDate, `${label} harus tanggal yang valid (YYYY-MM-DD).`);

export const optionalDate = (label: string) =>
  z
    .union([dateText(label), z.literal("")])
    .nullish()
    .transform((value) => (value === undefined ? undefined : value || null));

/** Rupiah bulat → bigint. */
export const rupiah = (label: string) =>
  z
    .number({ error: `${label} harus berupa angka rupiah.` })
    .int(`${label} harus rupiah bulat, tanpa desimal.`)
    .min(0, `${label} tidak boleh negatif.`)
    .max(Number(MAX_RUPIAH), `${label} melebihi batas.`)
    .transform((value) => BigInt(value));

/** Jumlah obat, "10.000" atau 10 → bigint per-seribu. */
export const quantity = (label: string, options: { allowZero?: boolean } = {}) =>
  z.union([z.string().trim(), z.number()], { error: `${label} wajib diisi.` }).transform((value, issues) => {
    const parsed = parseScaled(String(value), QTY_SCALE);
    const fail = (message: string) => {
      issues.addIssue({ code: "custom", message });
      return z.NEVER;
    };
    if (parsed === null) return fail(`${label} harus berupa angka dengan maksimal 3 desimal.`);
    if (parsed < 0n || (parsed === 0n && !options.allowZero)) return fail(`${label} harus lebih dari 0.`);
    if (parsed > MAX_QTY) return fail(`${label} melebihi batas.`);
    return parsed;
  });

export const queryFlag = z.enum(["true", "false"]).transform((value) => value === "true");

export const pagination = {
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
};

export const dateRange = {
  dateFrom: dateText("Tanggal awal").optional(),
  dateTo: dateText("Tanggal akhir").optional(),
};

export const search = z.string().trim().max(100).optional();

/** Satu halaman hasil; route helper memindahkan angkanya ke `meta`. */
export class Page<T> {
  constructor(
    readonly items: T[],
    readonly total: number,
    readonly page: number,
    readonly pageSize: number,
  ) {}
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Menerima `snake_case` sebagai padanan `camelCase` pada body request. */
export function camelizeKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(camelizeKeys);
  if (!isPlainObject(value)) return value;
  const result: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(value)) {
    const camel = key.replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());
    if (Object.hasOwn(result, camel)) {
      throw new AppError("VALIDATION_ERROR", `Field ${camel} dikirim dua kali.`, { fields: { [camel]: "Duplikat" } });
    }
    result[camel] = camelizeKeys(inner);
  }
  return result;
}

export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const path = issue.path.join(".");
    const message =
      issue.code === "unrecognized_keys" ? `Field tidak dikenal: ${issue.keys.join(", ")}.` : issue.message;
    fields[path] ??= message;
  }
  throw new AppError("VALIDATION_ERROR", Object.values(fields)[0] ?? "Data tidak valid.", { fields });
}
