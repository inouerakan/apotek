import { describe, expect, it } from "vitest";
import { grossMarginPercent, pricePreview, sellingPrice } from "../../src/modules/pricing/pricing.calc.js";

const percent = (value: number) => BigInt(Math.round(value * 10_000));

describe("harga jual", () => {
  it("menghitung contoh SDD §6.2", () => {
    expect(sellingPrice(10_000n, "PERCENT", percent(20))).toBe(12_000n);
    expect(sellingPrice(10_000n, "NOMINAL", 25_000_000n)).toBe(12_500n);
  });

  it.each([
    [1_333n, 12.5, 1_500n], // 1499,625
    [1_001n, 50, 1_502n], // 1501,5 → ke atas
    [999n, 10, 1_099n], // 1098,9
    [1n, 49.9999, 1n], // 1,499999
    [3n, 16.6667, 4n], // 3,500001
    [0n, 30, 0n],
    [15_000n, 0, 15_000n],
  ])("pokok %s + %s%% = %s", (cost, markup, expected) => {
    expect(sellingPrice(cost, "PERCENT", percent(markup))).toBe(expected);
  });

  it("membedakan markup dari gross margin", () => {
    expect(pricePreview(10_000n, "PERCENT", percent(20))).toEqual({
      purchase_cost: 10_000,
      markup_mode: "PERCENT",
      markup_value: 20,
      selling_price: 12_000,
      profit_per_unit: 2_000,
      gross_margin_percent: 16.67,
    });
  });

  it("menangani margin tanpa penjualan dan margin negatif", () => {
    expect(grossMarginPercent(0n, 0n)).toBeNull();
    expect(grossMarginPercent(100n, 150n)).toBe(-50);
  });
});
