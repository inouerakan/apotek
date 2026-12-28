import { min } from "../../common/decimal.js";

export interface AvailableBatch {
  id: string;
  medicineId: string;
  remaining: bigint;
  unitCost: bigint;
  /** YYYY-MM-DD, atau null bila belum dicatat. */
  expiryDate: string | null;
}

export interface StockLine {
  lineId: string;
  medicineId: string;
  qty: bigint;
}

export interface Allocation {
  lineId: string;
  batch: AvailableBatch;
  qty: bigint;
}

export interface Shortage {
  medicineId: string;
  requested: bigint;
  available: bigint;
}

/** Kedaluwarsa terdekat lebih dulu; batch tanpa tanggal paling akhir; id sebagai penentu agar urutan pasti. */
export function compareFefo(a: AvailableBatch, b: AvailableBatch): number {
  if (a.expiryDate !== b.expiryDate) {
    if (a.expiryDate === null) return 1;
    if (b.expiryDate === null) return -1;
    return a.expiryDate < b.expiryDate ? -1 : 1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Membagi permintaan ke batch secara FEFO. Seluruh baris diperiksa dulu: hasilnya semua terpenuhi,
 * atau daftar kekurangan tanpa alokasi sama sekali.
 */
export function allocateFefo(
  lines: readonly StockLine[],
  batches: readonly AvailableBatch[],
): { allocations: Allocation[]; shortages: Shortage[] } {
  const byMedicine = Map.groupBy(
    batches.filter((batch) => batch.remaining > 0n).toSorted(compareFefo),
    (batch) => batch.medicineId,
  );

  const shortages: Shortage[] = [];
  for (const [medicineId, group] of Map.groupBy(lines, (line) => line.medicineId)) {
    const requested = group.reduce((total, line) => total + line.qty, 0n);
    const available = (byMedicine.get(medicineId) ?? []).reduce((total, batch) => total + batch.remaining, 0n);
    if (requested > available) shortages.push({ medicineId, requested, available });
  }
  if (shortages.length > 0) return { allocations: [], shortages };

  const left = new Map(batches.map((batch) => [batch.id, batch.remaining]));
  const allocations: Allocation[] = [];
  for (const line of lines) {
    let outstanding = line.qty;
    for (const batch of byMedicine.get(line.medicineId) ?? []) {
      if (outstanding === 0n) break;
      const taken = min(outstanding, left.get(batch.id)!);
      if (taken === 0n) continue;
      allocations.push({ lineId: line.lineId, batch, qty: taken });
      left.set(batch.id, left.get(batch.id)! - taken);
      outstanding -= taken;
    }
  }
  return { allocations, shortages };
}
