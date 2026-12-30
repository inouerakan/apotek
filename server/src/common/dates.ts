import { sql, type SQL } from "drizzle-orm";

export const TIMEZONE = "Asia/Jakarta";

const wibDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Tanggal kalender WIB (YYYY-MM-DD) dari sebuah waktu. */
export const toWibDate = (instant: Date) => wibDate.format(instant);

/** Tanggal kalender yang benar-benar ada; 2026-02-30 ditolak. */
export function isCalendarDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const parsed = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(text);
}

export function addDays(date: string, days: number): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

/** Tanggal yang sama di bulan berikutnya; 31 Jan → 28/29 Feb. */
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Awal hari WIB sebagai timestamptz, sehingga index pada kolom waktu tetap terpakai. */
export const startOfWibDay = (date: string): SQL => sql`(${date}::date::timestamp at time zone ${TIMEZONE})`;

/** Kolom timestamptz berada di rentang tanggal WIB, kedua ujung termasuk. */
export function withinWibDates(column: SQL.Aliased | SQL | { name: string }, from?: string, to?: string): SQL[] {
  const conditions: SQL[] = [];
  if (from) conditions.push(sql`${column} >= ${startOfWibDay(from)}`);
  if (to) conditions.push(sql`${column} < ${startOfWibDay(addDays(to, 1))}`);
  return conditions;
}

/** Tanggal WIB dari kolom timestamptz, untuk pengelompokan harian. */
export const wibDateOf = (column: unknown): SQL<string> =>
  sql<string>`to_char(${column} at time zone 'Asia/Jakarta', 'YYYY-MM-DD')`;
