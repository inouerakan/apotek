import { describe, expect, it } from "vitest";
import { z } from "zod";
import { maskNik, redact } from "../../src/common/audit.js";
import { hashRequest } from "../../src/common/idempotency.js";
import { camelizeKeys, optionalText, parse, quantity, rupiah } from "../../src/common/validation.js";

describe("masukan request", () => {
  it("menerima snake_case sebagai padanan camelCase", () => {
    expect(camelizeKeys({ expected_version: 3, items: [{ medicine_id: "x" }] })).toEqual({
      expectedVersion: 3,
      items: [{ medicineId: "x" }],
    });
    expect(() => camelizeKeys({ expected_version: 3, expectedVersion: 4 })).toThrow("dua kali");
  });

  it("menolak field yang tidak dikenal", () => {
    expect(() => parse(z.strictObject({ a: z.number() }), { a: 1, grandTotal: 5 })).toThrow("grandTotal");
  });

  it("menerima jumlah sebagai string atau angka", () => {
    expect(parse(quantity("Jumlah"), "10.000")).toBe(10_000n);
    expect(parse(quantity("Jumlah"), 0.5)).toBe(500n);
    for (const bad of [0, -1, "0", "1.2345", "x", null]) expect(() => parse(quantity("Jumlah"), bad)).toThrow();
  });

  it("menolak rupiah pecahan, negatif, dan string", () => {
    expect(parse(rupiah("Harga"), 35_000)).toBe(35_000n);
    for (const bad of [1.5, -1, "35000", Number.NaN, 1e15]) expect(() => parse(rupiah("Harga"), bad)).toThrow();
  });

  it("membedakan kosong dan tidak dikirim", () => {
    expect(parse(optionalText("Catatan"), "  ")).toBeNull();
    expect(parse(optionalText("Catatan"), undefined)).toBeUndefined();
  });
});

describe("jejak audit", () => {
  it("menyamarkan NIK dan membuang rahasia di semua kedalaman", () => {
    const cleaned = redact({ nik: "3200000000001234", nested: { passwordHash: "x", refreshToken: "y", name: "Uji" }, n: 5n });
    expect(cleaned).toEqual({ nik: "••••••••••••1234", nested: { name: "Uji" }, n: "5" });
    expect(maskNik(null)).toBeNull();
  });
});

describe("sidik jari request", () => {
  it("tidak bergantung pada urutan field", () => {
    expect(hashRequest([{ a: 1, b: [1, 2] }])).toBe(hashRequest([{ b: [1, 2], a: 1 }]));
    expect(hashRequest([{ b: [2, 1], a: 1 }])).not.toBe(hashRequest([{ b: [1, 2], a: 1 }]));
  });
});
