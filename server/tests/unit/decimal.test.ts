import { describe, expect, it } from "vitest";
import {
  divideRoundHalfUp,
  formatQty,
  moneyToNumber,
  multiplyQtyPrice,
  parseScaled,
  qtyToNumber,
} from "../../src/common/decimal.js";

describe("pembulatan setengah ke atas", () => {
  it.each([
    [5n, 2n, 3n],
    [4n, 2n, 2n],
    [1n, 3n, 0n],
    [2n, 3n, 1n],
    [-5n, 2n, -3n],
    [-1n, 3n, 0n],
    [0n, 7n, 0n],
  ])("%s / %s = %s", (numerator, denominator, expected) => {
    expect(divideRoundHalfUp(numerator, denominator)).toBe(expected);
  });

  it("menolak penyebut nol atau negatif", () => {
    expect(() => divideRoundHalfUp(1n, 0n)).toThrow(RangeError);
  });
});

describe("jumlah obat", () => {
  it.each([
    ["1", 1000n],
    ["10.000", 10_000n],
    ["0.5", 500n],
    ["0.125", 125n],
    ["1.5000", 1500n],
  ])("membaca %s", (text, expected) => {
    expect(parseScaled(text, 3)).toBe(expected);
  });

  it.each(["", "abc", "1.2345", "1,5", "1e3", " 1", "Infinity", "0x10"])("menolak %j", (text) => {
    expect(parseScaled(text, 3)).toBeNull();
  });

  it("bolak-balik tanpa kehilangan presisi", () => {
    for (const milli of [1n, 10n, 999n, 1000n, 123_456_789n, 1_000_000_000_000n]) {
      expect(parseScaled(formatQty(milli), 3)).toBe(milli);
      expect(parseScaled(String(qtyToNumber(milli)), 3)).toBe(milli);
    }
  });
});

describe("qty × harga", () => {
  it("eksak pada kasus yang meleset bila memakai float", () => {
    // 1.005 * 1000 = 1004.9999999999999 dalam float
    expect(multiplyQtyPrice(1005n, 1000n)).toBe(1005n);
    expect(multiplyQtyPrice(500n, 1333n)).toBe(667n); // 666,5 → 667
    expect(multiplyQtyPrice(333n, 1000n)).toBe(333n);
  });

  it("tetap eksak pada nilai besar", () => {
    expect(multiplyQtyPrice(999_999_999_999n, 1_000_000_007n)).toBe(1_000_000_006_999_000_000n);
  });

  it("menolak nilai yang tidak aman untuk JSON", () => {
    expect(() => moneyToNumber(2n ** 60n)).toThrow(RangeError);
  });
});
