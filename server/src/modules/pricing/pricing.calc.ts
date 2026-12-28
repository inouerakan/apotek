import { divideRoundHalfUp, moneyToNumber, rateToNumber } from "../../common/decimal.js";

export type MarkupMode = "PERCENT" | "NOMINAL";

/** 100% dalam satuan rate (per-sepuluh-ribu dari satu persen). */
const HUNDRED_PERCENT = 1_000_000n;
const RATE_ONE = 10_000n;

/**
 * Harga jual dari harga pokok.
 * PERCENT adalah markup atas harga pokok, bukan gross margin: 10.000 + 20% = 12.000.
 */
export function sellingPrice(purchaseCost: bigint, mode: MarkupMode, markupValue: bigint): bigint {
  if (mode === "NOMINAL") return purchaseCost + markupValue / RATE_ONE;
  return divideRoundHalfUp(purchaseCost * (HUNDRED_PERCENT + markupValue), HUNDRED_PERCENT);
}

/** Laba terhadap harga jual, dalam persen dengan dua desimal. Null bila harga jual nol. */
export function grossMarginPercent(revenue: bigint, cost: bigint): number | null {
  if (revenue <= 0n) return null;
  return Number(divideRoundHalfUp((revenue - cost) * 10_000n, revenue)) / 100;
}

export const pricePreview = (purchaseCost: bigint, mode: MarkupMode, markupValue: bigint) => {
  const selling = sellingPrice(purchaseCost, mode, markupValue);
  return {
    purchase_cost: moneyToNumber(purchaseCost),
    markup_mode: mode,
    markup_value: rateToNumber(markupValue),
    selling_price: moneyToNumber(selling),
    profit_per_unit: moneyToNumber(selling - purchaseCost),
    gross_margin_percent: grossMarginPercent(selling, purchaseCost),
  };
};
