import { formatQty, QTY_ONE } from "./decimal.js";

const ONES = ["nol", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"];

/** [nilai, sebutan]; "se" menggantikan "satu" sampai ribuan: seratus, seribu, tetapi satu juta. */
const SCALES: [bigint, string][] = [
  [1_000_000_000n, "miliar"],
  [1_000_000n, "juta"],
  [1000n, "ribu"],
  [100n, "ratus"],
  [10n, "puluh"],
];

function whole(value: bigint): string {
  if (value < 12n) return ONES[Number(value)]!;
  if (value < 20n) return `${whole(value - 10n)} belas`;
  const [scale, name] = SCALES.find(([size]) => value >= size)!;
  const count = value / scale;
  const rest = value % scale;
  const head = count === 1n && scale <= 1000n ? `se${name}` : `${whole(count)} ${name}`;
  return rest === 0n ? head : `${head} ${whole(rest)}`;
}

/** Jumlah per-seribu dalam huruf: 12000n → "dua belas", 2500n → "dua koma lima". */
export function qtyInWords(qty: bigint): string {
  const fraction = formatQty(qty % QTY_ONE).split(".")[1]!.replace(/0+$/, "");
  const digits = [...fraction].map((digit) => ONES[Number(digit)]).join(" ");
  return whole(qty / QTY_ONE) + (digits && ` koma ${digits}`);
}
