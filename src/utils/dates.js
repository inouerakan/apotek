/** Semua tanggal memakai kalender WIB, apa pun zona waktu perangkatnya. */
const WIB = "Asia/Jakarta";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const WEEKDAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: WIB,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const isDateOnly = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Bagian tanggal dan jam WIB; null bila nilainya bukan waktu yang sah. */
function partsOf(value) {
  if (!value) return null;
  if (isDateOnly(value)) {
    const [year, month, day] = value.split("-");
    return { year, month, day, hour: "00", minute: "00" };
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
}

/** Tanggal WIB sebagai YYYY-MM-DD; tanpa argumen berarti hari ini. */
export function getWibTodayISO(value = new Date()) {
  const parts = partsOf(value);
  return parts ? `${parts.year}-${parts.month}-${parts.day}` : "";
}

export function shiftISODate(date, days) {
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

/** Selisih hari kalender; positif bila `to` sesudah `from`. */
export const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

const dayMonth = (parts) => `${Number(parts.day)} ${MONTHS[Number(parts.month) - 1]}`;

/** "Sen" */
export const formatWeekdayShort = (iso) => WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()].slice(0, 3);

/** "25 Des 2026" */
export function formatDateWIB(value) {
  const parts = partsOf(value);
  return parts ? `${dayMonth(parts)} ${parts.year}` : "-";
}

/** "25 Des" */
export function formatDateShortWIB(value) {
  const parts = partsOf(value);
  return parts ? dayMonth(parts) : "-";
}

/** "08:30 WIB" */
export function formatTimeWIB(value) {
  const parts = partsOf(value);
  return parts ? `${parts.hour}:${parts.minute} WIB` : "-";
}

/** "25 Des 2026 • 08:30 WIB" */
export function formatTimestampWIB(value) {
  const parts = partsOf(value);
  return parts ? `${dayMonth(parts)} ${parts.year} • ${parts.hour}:${parts.minute} WIB` : "-";
}

/** "Senin, 28 Des 2026 · 08:30" untuk jam di kepala aplikasi. */
export function formatHeaderClock(value = new Date()) {
  const parts = partsOf(value);
  const weekday = WEEKDAYS[new Date(`${getWibTodayISO(value)}T00:00:00Z`).getUTCDay()];
  return `${weekday}, ${dayMonth(parts)} ${parts.year} · ${parts.hour}:${parts.minute}`;
}

/** "25/12/2026" untuk kolom isian tanggal. */
export function toDateInput(iso) {
  if (!isDateOnly(iso)) return "";
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

/** Menerima 25/12/2026, 25-12-2026, 25.12.2026, atau 25122026. Tanggal yang tidak ada menghasilkan null. */
export function fromDateInput(text) {
  const match = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4})$/.exec(text.trim()) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const iso = `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(iso) ? iso : null;
}

/** Akhir periode sebulan: sehari sebelum tanggal yang sama di bulan berikutnya. Sama dengan hitungan server. */
export function monthPeriodEnd(start) {
  const [year, month, day] = start.split("-").map(Number);
  const lastDayOfNext = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const next = new Date(Date.UTC(year, month, Math.min(day, lastDayOfNext)));
  return shiftISODate(next.toISOString().slice(0, 10), -1);
}
