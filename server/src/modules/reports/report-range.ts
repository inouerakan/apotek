import { addDays, daysBetween } from "../../common/dates.js";
import type { Context } from "../../common/context.js";
import { invalid } from "../../common/errors.js";

const MAX_DAYS = 366;
const DEFAULT_DAYS = 30;

export interface DateRange {
  dateFrom: string;
  dateTo: string;
}

/** Tanpa tanggal: 30 hari terakhir. Rentang dibatasi setahun supaya satu laporan tidak membebani server. */
export function resolveRange(ctx: Context, query: { dateFrom?: string | undefined; dateTo?: string | undefined }): DateRange {
  const dateTo = query.dateTo ?? ctx.today;
  const dateFrom = query.dateFrom ?? addDays(dateTo, 1 - DEFAULT_DAYS);
  if (dateFrom > dateTo) throw invalid("Tanggal awal tidak boleh setelah tanggal akhir.", { dateFrom: "Setelah tanggal akhir." });
  if (daysBetween(dateFrom, dateTo) >= MAX_DAYS) throw invalid(`Rentang laporan maksimal ${MAX_DAYS} hari.`);
  return { dateFrom, dateTo };
}

export function eachDay({ dateFrom, dateTo }: DateRange): string[] {
  return Array.from({ length: daysBetween(dateFrom, dateTo) + 1 }, (_, index) => addDays(dateFrom, index));
}
