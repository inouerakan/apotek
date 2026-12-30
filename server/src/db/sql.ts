import { sql, type SQL } from "drizzle-orm";
import { Page } from "../common/validation.js";

/** Pola ILIKE dengan karakter khusus dari pengguna dinetralkan. */
export const contains = (search: string) => `%${search.replace(/[\\%_]/g, "\\$&")}%`;

/** Setiap kata yang diketik ada di salah satu kolom, sehingga "amox 500" menemukan Amoxicillin 500 mg. */
export const hasWords = (search: string, columns: SQL) =>
  sql`concat_ws(' ', ${columns}) ilike all(${sql.param(search.split(/\s+/).map(contains))}::text[])`;

/** timestamptz sebagai teks ISO-8601; query mentah tidak mengubahnya menjadi Date. */
export const iso = (column: unknown) => sql<string | null>`to_json(${column}) #>> '{}'`;

export const totalRows = sql<number>`(count(*) over())::int`;

/**
 * Pengganti `totalRows` untuk tabel yang terus membesar. `count(*) over()` menyusun semua baris beserta join-nya,
 * sedangkan ini cukup menghitung, dan halamannya sendiri dibaca lewat indeks. Pakai `left join` di `source`
 * supaya PostgreSQL bisa melewati tabel yang tidak ikut disaring.
 */
export const countOf = (source: SQL, filter: SQL) => sql`(select count(*)::int from ${source} ${filter})`;

export const limitOffset = (query: { page: number; pageSize: number }) =>
  sql`limit ${query.pageSize} offset ${(query.page - 1) * query.pageSize}`;

export function pageOf<R extends { total: number }, T>(
  rows: readonly R[],
  query: { page: number; pageSize: number },
  toDto: (row: R) => T,
): Page<T> {
  return new Page(rows.map(toDto), rows[0]?.total ?? 0, query.page, query.pageSize);
}

/** Menggabungkan syarat dengan AND; tanpa syarat berarti semua baris. */
export const where = (conditions: (SQL | undefined | false)[]) => {
  const active = conditions.filter((condition): condition is SQL => Boolean(condition));
  return active.length > 0 ? sql`where ${sql.join(active, sql` and `)}` : sql``;
};

/** `kolom = any(array)`: satu parameter berapa pun jumlah id-nya. */
export const inIds = (column: SQL, ids: readonly string[]) => sql`${column} = any(${sql.param(ids)}::uuid[])`;
