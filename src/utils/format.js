/** Format angka Indonesia dan pembantu kelas CSS. */
const number = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });
const percent = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });

export const formatNumber = (value) => number.format(Number(value) || 0);

/** "Rp 35.000". Nilai yang tidak ada ditulis "-", bukan Rp 0. */
export const formatRupiah = (value) => (value === null || value === undefined ? "-" : `Rp ${formatNumber(value)}`);

export const formatPercent = (value) => (value === null || value === undefined ? "-" : `${percent.format(value)}%`);

/** Jumlah obat beserta satuannya: "12,5 mL". */
export const formatQty = (value, unit) => `${formatNumber(value)}${unit ? ` ${unit}` : ""}`;

/** Sebagian jumlah sebuah baris surat pesanan: dalam satuan yang dipesan bila pas, selain itu dalam satuan stok. */
export function inOrderUnit(item, baseQty) {
  const packs = baseQty / item.to_base_factor;
  return Number.isInteger(packs) ? formatQty(packs, item.unit) : formatQty(baseQty, item.base_unit);
}

/** "Rp 1,2jt" untuk sumbu grafik dan ruang sempit. */
export function formatRupiahCompact(value) {
  const amount = Number(value) || 0;
  if (Math.abs(amount) >= 1_000_000) return `Rp ${percent.format(amount / 1_000_000)}jt`;
  if (Math.abs(amount) >= 1_000) return `Rp ${Math.round(amount / 1_000)}rb`;
  return `Rp ${amount}`;
}

/** Isian jumlah memakai koma desimal tanpa pemisah ribuan, supaya "1.000" tidak tertukar dengan "1,000". */
export const toQtyInput = (value) => (value === null || value === undefined || value === "" ? "" : String(value).replace(".", ","));

/** Membaca "12,5" atau "12.5". Mengembalikan null bila bukan angka atau desimalnya melebihi presisi satuan. */
export function fromQtyInput(text, precision = 0) {
  const match = /^(\d+)(?:[.,](\d*))?$/.exec(text.trim());
  if (!match || (match[2]?.length ?? 0) > precision) return null;
  return Number(`${match[1]}.${match[2] || 0}`);
}

export function formatBytes(value) {
  if (!value) return "-";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  return `${percent.format(value / 1024 ** index)} ${units[index]}`;
}

export const cn = (...classes) => classes.filter(Boolean).join(" ");
