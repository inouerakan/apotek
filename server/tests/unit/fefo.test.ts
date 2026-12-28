import { describe, expect, it } from "vitest";
import { allocateFefo, type AvailableBatch } from "../../src/modules/inventory/fefo.js";

const batch = (id: string, remaining: bigint, expiryDate: string | null, medicineId = "obat"): AvailableBatch => ({
  id,
  medicineId,
  remaining,
  expiryDate,
  unitCost: 100n,
});
const line = (qty: bigint, lineId = "baris", medicineId = "obat") => ({ lineId, medicineId, qty });
const summary = (result: ReturnType<typeof allocateFefo>) =>
  result.allocations.map(({ lineId, batch: { id }, qty }) => [lineId, id, qty]);

describe("alokasi FEFO", () => {
  it("menghabiskan kedaluwarsa terdekat lebih dulu; batch tanpa tanggal paling akhir", () => {
    const result = allocateFefo(
      [line(25_000n)],
      [batch("tanpa", 50_000n, null), batch("jauh", 10_000n, "2027-12-31"), batch("dekat", 8_000n, "2026-07-01")],
    );
    expect(summary(result)).toEqual([
      ["baris", "dekat", 8_000n],
      ["baris", "jauh", 10_000n],
      ["baris", "tanpa", 7_000n],
    ]);
  });

  it("memberi urutan pasti pada tanggal yang sama", () => {
    const batches = [batch("b", 5_000n, "2026-07-01"), batch("a", 5_000n, "2026-07-01")];
    expect(summary(allocateFefo([line(6_000n)], batches))).toEqual(
      summary(allocateFefo([line(6_000n)], batches.toReversed())),
    );
  });

  it("berbagi batch antarbaris obat yang sama tanpa menghitung ganda", () => {
    const result = allocateFefo([line(6_000n, "satu"), line(6_000n, "dua")], [batch("a", 10_000n, null), batch("b", 2_000n, null)]);
    expect(summary(result)).toEqual([
      ["satu", "a", 6_000n],
      ["dua", "a", 4_000n],
      ["dua", "b", 2_000n],
    ]);
  });

  it("tidak mengalokasikan apa pun bila satu obat saja kurang", () => {
    const result = allocateFefo(
      [line(1_000n, "cukup", "x"), line(4_000n, "k1", "y"), line(4_001n, "k2", "y")],
      [batch("bx", 9_000n, null, "x"), batch("by", 8_000n, null, "y")],
    );
    expect(result).toEqual({ allocations: [], shortages: [{ medicineId: "y", requested: 8_001n, available: 8_000n }] });
  });

  it("menjaga invarian pada ribuan kombinasi acak", () => {
    let seed = 20_260_615;
    const random = (max: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed % max;
    };
    for (let round = 0; round < 2_000; round++) {
      const batches = Array.from({ length: 1 + random(6) }, (_, i) =>
        batch(`b${i}`, BigInt(random(20_000)), random(4) === 0 ? null : `2026-0${1 + random(9)}-01`),
      );
      const lines = Array.from({ length: 1 + random(4) }, (_, i) => line(BigInt(1 + random(15_000)), `l${i}`));
      const { allocations, shortages } = allocateFefo(lines, batches);
      const available = batches.reduce((total, b) => total + b.remaining, 0n);
      const requested = lines.reduce((total, l) => total + l.qty, 0n);
      expect(shortages.length > 0).toBe(requested > available);
      if (shortages.length > 0) continue;
      for (const l of lines) {
        expect(allocations.filter((a) => a.lineId === l.lineId).reduce((total, a) => total + a.qty, 0n)).toBe(l.qty);
      }
      for (const b of batches) {
        const used = allocations.filter((a) => a.batch.id === b.id).reduce((total, a) => total + a.qty, 0n);
        expect(used <= b.remaining).toBe(true);
      }
      expect(allocations.every((a) => a.qty > 0n)).toBe(true);
    }
  });
});
