import { describe, expect, it } from "vitest";
import {
  assertDispensable,
  effectiveStatus,
  nextPeriod,
  normalizeInstruction,
  normalizeSchedule,
  progressOf,
  type Schedule,
} from "../../src/modules/prescriptions/prescriptions.rules.js";

const item = (quantityPrescribed: bigint, quantityDispensed: bigint) => ({ quantityPrescribed, quantityDispensed });

describe("status resep", () => {
  it("selesai hanya bila semua item terpenuhi", () => {
    expect(progressOf([item(10_000n, 0n), item(5_000n, 0n)])).toBe("ACTIVE");
    expect(progressOf([item(10_000n, 10_000n), item(5_000n, 0n)])).toBe("PARTIALLY_DISPENSED");
    expect(progressOf([item(10_000n, 10_000n), item(5_000n, 4_999n)])).toBe("PARTIALLY_DISPENSED");
    expect(progressOf([item(10_000n, 10_000n), item(5_000n, 5_000n)])).toBe("COMPLETED");
  });

  it("kedaluwarsa mulai sehari setelah masa berlaku, dan hanya untuk resep yang masih terbuka", () => {
    expect(effectiveStatus("ACTIVE", "2026-06-15", "2026-06-15")).toBe("ACTIVE");
    expect(effectiveStatus("ACTIVE", "2026-06-15", "2026-06-16")).toBe("EXPIRED");
    expect(effectiveStatus("PARTIALLY_DISPENSED", "2026-06-15", "2026-06-16")).toBe("EXPIRED");
    expect(effectiveStatus("COMPLETED", "2026-06-15", "2026-06-16")).toBe("COMPLETED");
    expect(effectiveStatus("ACTIVE", null, "2099-01-01")).toBe("ACTIVE");
  });

  it("hanya mengizinkan penyerahan pada resep aktif atau yang baru diambil sebagian", () => {
    for (const status of ["ACTIVE", "PARTIALLY_DISPENSED"] as const) expect(() => assertDispensable(status)).not.toThrow();
    for (const status of ["DRAFT", "COMPLETED", "EXPIRED", "ARCHIVED", "CANCELLED"] as const) {
      expect(() => assertDispensable(status), status).toThrow(/tidak bisa diserahkan/);
    }
  });
});

describe("jadwal", () => {
  const base: Schedule = {
    prescriptionDate: "2026-06-01",
    validUntil: null,
    repeatSchedule: "MONTHLY",
    periodStart: "2026-06-01",
    periodEnd: "2026-07-01",
  };
  const check = (changes: Partial<Schedule>) => () => normalizeSchedule({ ...base, ...changes }, "2026-06-15");

  it("membatasi satu periode bulanan pada 31 hari", () => {
    expect(check({})).not.toThrow();
    expect(check({ periodEnd: "2026-07-02" })).toThrow(/31 hari/);
    expect(check({ periodEnd: "2026-05-31" })).toThrow(/sebelum awal/);
    expect(check({ periodEnd: null })).toThrow(/awal dan akhir/);
  });

  it("menerima tanggal mundur, menolak tanggal di masa depan", () => {
    expect(check({ prescriptionDate: "2025-12-31" })).not.toThrow();
    expect(check({ prescriptionDate: "2026-06-16" })).toThrow(/masa depan/);
    expect(check({ validUntil: "2026-05-31" })).toThrow(/Masa berlaku/);
  });

  it("mengosongkan periode untuk resep sekali pakai", () => {
    expect(check({ repeatSchedule: "ONCE" })()).toMatchObject({ periodStart: null, periodEnd: null });
  });

  it("mengusulkan periode berikutnya tepat setelah periode berakhir, juga di akhir bulan dan tahun kabisat", () => {
    expect(nextPeriod("2026-05-31")).toEqual({ start: "2026-06-01", end: "2026-06-30" });
    expect(nextPeriod("2026-01-31")).toEqual({ start: "2026-02-01", end: "2026-02-28" });
    expect(nextPeriod("2028-01-31")).toEqual({ start: "2028-02-01", end: "2028-02-29" });
    expect(nextPeriod("2026-12-14")).toEqual({ start: "2026-12-15", end: "2027-01-14" });
    for (let day = 0; day < 400; day++) {
      const end = new Date(Date.UTC(2027, 0, 1 + day)).toISOString().slice(0, 10);
      const next = nextPeriod(end);
      expect(() =>
        normalizeSchedule({ ...base, periodStart: next.start, periodEnd: next.end }, "2030-01-01"),
      ).not.toThrow();
    }
  });
});

it("menyamakan instruksi yang hanya berbeda spasi dan huruf besar", () => {
  expect(normalizeInstruction("  3 x 1   Tablet\nsesudah makan ")).toBe("3 x 1 tablet sesudah makan");
});
