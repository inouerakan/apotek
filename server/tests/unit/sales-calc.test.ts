import { describe, expect, it } from "vitest";
import {
  assertExpectedTotal,
  calculateTotals,
  consultationCharge,
  settlePayments,
} from "../../src/modules/sales/sales.calc.js";

const line = (qty: bigint, unitPrice: bigint, discount = 0n) => ({ label: "Obat", qty, unitPrice, discount });
const codeOf = (work: () => unknown) => {
  try {
    work();
  } catch (error) {
    return (error as { code: string }).code;
  }
  return "OK";
};

describe("total transaksi", () => {
  it("mengurangkan diskon baris lalu diskon transaksi, dan menambahkan konsultasi di luar diskon", () => {
    const totals = calculateTotals([line(10_000n, 1_500n, 500n), line(2_000n, 25_000n)], 4_500n, 50_000n);
    expect(totals).toEqual({
      lineTotals: [14_500n, 50_000n],
      subtotal: 64_500n,
      discountTotal: 4_500n,
      consultationFee: 50_000n,
      grandTotal: 110_000n,
    });
  });

  it("membulatkan setengah ke atas per baris untuk jumlah pecahan", () => {
    expect(calculateTotals([line(500n, 1_001n)], 0n, 0n).grandTotal).toBe(501n);
    expect(calculateTotals([line(333n, 1_000n), line(333n, 1_000n), line(334n, 1_000n)], 0n, 0n).grandTotal).toBe(1_000n);
  });

  it("menolak diskon yang melebihi nilainya; diskon tidak pernah memotong konsultasi", () => {
    expect(codeOf(() => calculateTotals([line(1_000n, 1_000n, 1_001n)], 0n, 0n))).toBe("VALIDATION_ERROR");
    expect(codeOf(() => calculateTotals([line(1_000n, 1_000n)], 1_001n, 50_000n))).toBe("VALIDATION_ERROR");
    expect(calculateTotals([line(1_000n, 1_000n)], 1_000n, 50_000n).grandTotal).toBe(50_000n);
  });

  it("tetap eksak pada nilai besar yang tidak muat di bilangan pecahan biasa", () => {
    const totals = calculateTotals([line(999_999_999n, 999_999_999n)], 0n, 0n);
    expect(totals.grandTotal).toBe(999_999_998_000_000n);
  });
});

describe("pembayaran", () => {
  it("menghitung kembalian hanya dari uang tunai", () => {
    expect(settlePayments([{ method: "CASH", amount: 50_000n }], 43_000n)).toEqual({ amountPaid: 50_000n, changeAmount: 7_000n });
    const split = [
      { method: "QRIS", amount: 30_000n },
      { method: "CASH", amount: 20_000n },
    ] as const;
    expect(settlePayments(split, 43_000n)).toEqual({ amountPaid: 50_000n, changeAmount: 7_000n });
  });

  it("menolak pembayaran kurang dan non-tunai yang berlebih", () => {
    expect(codeOf(() => settlePayments([{ method: "CASH", amount: 42_999n }], 43_000n))).toBe("PAYMENT_INSUFFICIENT");
    expect(codeOf(() => settlePayments([], 1n))).toBe("PAYMENT_INSUFFICIENT");
    expect(codeOf(() => settlePayments([{ method: "TRANSFER", amount: 43_001n }], 43_000n))).toBe("VALIDATION_ERROR");
    expect(settlePayments([{ method: "DEBIT", amount: 43_000n }], 43_000n).changeAmount).toBe(0n);
  });

  it("mengizinkan transaksi bernilai nol tanpa pembayaran", () => {
    expect(settlePayments([], 0n)).toEqual({ amountPaid: 0n, changeAmount: 0n });
  });

  it("menolak bila total di layar petugas berbeda dari hitungan server", () => {
    expect(codeOf(() => assertExpectedTotal(10_000n, 9_000n))).toBe("CONFLICT");
    expect(codeOf(() => assertExpectedTotal(10_000n, 10_000n))).toBe("OK");
    expect(codeOf(() => assertExpectedTotal(10_000n, undefined))).toBe("OK");
  });
});

it("menagih konsultasi hanya selama belum pernah ditagih atau tagihannya sudah dibalik", () => {
  expect(consultationCharge("UNBILLED", 50_000n)).toEqual({ isDue: true, amount: 50_000n });
  expect(consultationCharge("REVERSED", 50_000n)).toEqual({ isDue: true, amount: 50_000n });
  expect(consultationCharge("BILLED", 50_000n)).toEqual({ isDue: false, amount: 0n });
  expect(consultationCharge("WAIVED", 50_000n)).toEqual({ isDue: false, amount: 0n });
});
