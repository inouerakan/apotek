/**
 * Aritmetika eksak dengan bigint. Tidak ada float di seluruh perhitungan uang dan stok.
 *
 * - Uang: bigint rupiah.
 * - Qty: bigint per-seribu (1 tablet = 1000n), sepadan dengan numeric(18,3).
 * - Rate: bigint per-sepuluh-ribu (20% = 200000n), sepadan dengan numeric(18,4).
 */

export const QTY_SCALE = 3;
export const RATE_SCALE = 4;
export const QTY_ONE = 1000n;

/** Batas masukan; jauh di bawah batas bilangan bulat aman JSON. */
export const MAX_RUPIAH = 1_000_000_000_000n;
export const MAX_QTY = 1_000_000_000n * QTY_ONE;

/** Pembulatan setengah ke atas. Untuk nilai negatif, setengah menjauhi nol. */
export function divideRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new RangeError("Penyebut harus positif.");
  const negative = numerator < 0n;
  const magnitude = negative ? -numerator : numerator;
  const rounded = (magnitude * 2n + denominator) / (denominator * 2n);
  return negative ? -rounded : rounded;
}

/** Mengubah teks desimal menjadi bilangan bulat berskala. Null bila format atau presisinya tidak sah. */
export function parseScaled(text: string, scale: number): bigint | null {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) return null;
  const fraction = (match[3] ?? "").replace(/0+$/, "");
  if (fraction.length > scale) return null;
  const magnitude = BigInt(match[2] + fraction.padEnd(scale, "0"));
  return match[1] ? -magnitude : magnitude;
}

export function formatScaled(value: bigint, scale: number): string {
  const sign = value < 0n ? "-" : "";
  const digits = (value < 0n ? -value : value).toString().padStart(scale + 1, "0");
  return `${sign}${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
}

function fromDatabase(text: string, scale: number): bigint {
  const value = parseScaled(text, scale);
  if (value === null) throw new Error(`Nilai numeric tidak dikenali: ${text}`);
  return value;
}

export const qtyFromDb = (text: string) => fromDatabase(text, QTY_SCALE);
export const rateFromDb = (text: string) => fromDatabase(text, RATE_SCALE);
export const formatQty = (value: bigint) => formatScaled(value, QTY_SCALE);
export const formatRate = (value: bigint) => formatScaled(value, RATE_SCALE);

/** Angka untuk JSON. Aman karena masukan dibatasi MAX_QTY. */
export const qtyToNumber = (value: bigint) => Number(formatQty(value));
export const rateToNumber = (value: bigint) => Number(formatRate(value));

export function moneyToNumber(value: bigint): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result)) throw new RangeError("Nilai rupiah di luar batas aman.");
  return result;
}

/** "2" untuk 2000n, "0,5" untuk 500n. Dipakai di pesan untuk pengguna. */
export const qtyLabel = (value: bigint) => qtyToNumber(value).toLocaleString("id-ID", { maximumFractionDigits: 3 });

/** qty × harga, dibulatkan ke rupiah. */
export const multiplyQtyPrice = (qty: bigint, price: bigint) => divideRoundHalfUp(qty * price, QTY_ONE);

export const sum = (values: Iterable<bigint>) => {
  let total = 0n;
  for (const value of values) total += value;
  return total;
};

export const min = (a: bigint, b: bigint) => (a < b ? a : b);
