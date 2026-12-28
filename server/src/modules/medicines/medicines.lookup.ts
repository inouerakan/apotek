import { sql } from "drizzle-orm";
import { formatQty, qtyLabel, QTY_SCALE } from "../../common/decimal.js";
import { AppError, invalid } from "../../common/errors.js";
import type { Executor } from "../../db/client.js";
import { inIds } from "../../db/sql.js";

/** Data obat yang dibutuhkan transaksi, termasuk harga yang sedang berlaku. */
export interface MedicineInfo {
  id: string;
  /** Nama untuk snapshot dokumen, mis. "Paracetamol 500 mg". */
  label: string;
  sku: string | null;
  unitId: string;
  unit: string;
  unitPrecision: number;
  isActive: boolean;
  sellingPrice: bigint | null;
}

const squash = (text: string) => text.toLowerCase().replace(/\s+/g, "");

/** Kekuatan ditambahkan ke nama kecuali sudah tertulis di sana. */
export const medicineLabel = (name: string, strength: string | null) =>
  strength && !squash(name).includes(squash(strength)) ? `${name} ${strength}` : name;

export async function lookupMedicines(db: Executor, ids: readonly string[]): Promise<Map<string, MedicineInfo>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const result = await db.execute<{
    id: string;
    name: string;
    strength: string | null;
    sku: string | null;
    unit_id: string;
    unit: string;
    precision_scale: number;
    is_active: boolean;
    selling_price: string | null;
  }>(sql`
    select m.id, m.name, m.strength, m.sku, m.is_active, u.id as unit_id, u.code as unit, u.precision_scale, p.selling_price
    from medicines m
    join units u on u.id = m.base_unit_id
    left join medicine_prices p on p.medicine_id = m.id and p.effective_to is null
    where ${inIds(sql`m.id`, unique)}
  `);
  const found = new Map(
    result.rows.map((row) => [
      row.id,
      {
        id: row.id,
        label: medicineLabel(row.name, row.strength),
        sku: row.sku,
        unitId: row.unit_id,
        unit: row.unit,
        unitPrecision: row.precision_scale,
        isActive: row.is_active,
        sellingPrice: row.selling_price === null ? null : BigInt(row.selling_price),
      },
    ]),
  );
  for (const id of unique) if (!found.has(id)) throw new AppError("NOT_FOUND", "Obat tidak ditemukan.", { medicineId: id });
  return found;
}

export function assertActive(medicine: MedicineInfo) {
  if (!medicine.isActive) throw new AppError("CONFLICT", `${medicine.label} sudah diarsipkan.`, { medicineId: medicine.id });
}

/** Satuan "Tab" dengan presisi 0 menolak 0,5 tablet. */
export function assertPrecision(qty: bigint, precision: number, label: string, unit: string) {
  const step = 10n ** BigInt(QTY_SCALE - precision);
  if (qty % step === 0n) return;
  throw invalid(
    precision === 0
      ? `Jumlah ${label} harus bilangan bulat ${unit}, bukan ${qtyLabel(qty)}.`
      : `Jumlah ${label} maksimal ${precision} desimal, bukan ${formatQty(qty)}.`,
  );
}
