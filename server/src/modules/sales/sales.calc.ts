import { min, multiplyQtyPrice, sum } from "../../common/decimal.js";
import { AppError, invalid } from "../../common/errors.js";

export interface PricedLine {
  label: string;
  qty: bigint;
  unitPrice: bigint;
  discount: bigint;
}

export interface Totals {
  lineTotals: bigint[];
  subtotal: bigint;
  discountTotal: bigint;
  consultationFee: bigint;
  grandTotal: bigint;
}

const rp = (value: bigint) => `Rp${value.toLocaleString("id-ID")}`;

/** Satu-satunya tempat total transaksi dihitung (SDD §6.4). Diskon baris sudah tercermin di subtotal. */
export function calculateTotals(lines: readonly PricedLine[], discountTotal: bigint, consultationFee: bigint): Totals {
  const lineTotals = lines.map(({ label, qty, unitPrice, discount }) => {
    const gross = multiplyQtyPrice(qty, unitPrice);
    if (discount > gross) throw invalid(`Diskon ${label} melebihi nilai barisnya (${rp(gross)}).`);
    return gross - discount;
  });
  const subtotal = sum(lineTotals);
  if (discountTotal > subtotal) throw invalid(`Diskon transaksi melebihi subtotal obat (${rp(subtotal)}).`);
  return { lineTotals, subtotal, discountTotal, consultationFee, grandTotal: subtotal - discountTotal + consultationFee };
}

export function assertExpectedTotal(grandTotal: bigint, expected: bigint | undefined) {
  if (expected === undefined || expected === grandTotal) return;
  throw new AppError("CONFLICT", `Total berubah menjadi ${rp(grandTotal)}. Periksa kembali sebelum melanjutkan.`, {
    grandTotal: Number(grandTotal),
  });
}

export interface Payment {
  method: "CASH" | "QRIS" | "TRANSFER" | "DEBIT" | "OTHER";
  amount: bigint;
}

/** Kembalian hanya keluar dari uang tunai, jadi pembayaran non-tunai tidak boleh melebihi total. */
export function settlePayments(payments: readonly Payment[], grandTotal: bigint) {
  const amountPaid = sum(payments.map((payment) => payment.amount));
  if (amountPaid < grandTotal) {
    throw new AppError("PAYMENT_INSUFFICIENT", `Pembayaran kurang ${rp(grandTotal - amountPaid)}.`, {
      grandTotal: Number(grandTotal),
      amountPaid: Number(amountPaid),
    });
  }
  const nonCash = sum(payments.filter((payment) => payment.method !== "CASH").map((payment) => payment.amount));
  if (nonCash > grandTotal) throw invalid(`Pembayaran non-tunai tidak boleh melebihi total ${rp(grandTotal)}.`);
  return { amountPaid, changeAmount: amountPaid - grandTotal };
}

type FeeStatus = "UNBILLED" | "BILLED" | "REVERSED" | "WAIVED";

/** Biaya konsultasi ditagih sekali per resep: pada penyerahan pertama yang sah (SDD §7.6). */
export function consultationCharge(status: FeeStatus, snapshot: bigint) {
  const isDue = status === "UNBILLED" || status === "REVERSED";
  return { isDue, amount: isDue ? snapshot : 0n };
}

/** Jumlah yang diusulkan saat form penyerahan dibuka: sisa resep, dibatasi stok yang ada. */
export const suggestedQty = (remaining: bigint, available: bigint) => min(remaining, available);
