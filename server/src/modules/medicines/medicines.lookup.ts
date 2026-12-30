import { and, eq, inArray, sql } from "drizzle-orm";
import { formatQty, QTY_ONE, qtyLabel, QTY_SCALE } from "../../common/decimal.js";
import { AppError, invalid } from "../../common/errors.js";
import type { Executor } from "../../db/client.js";
import { medicineUnitConversions, type purchaseOrderType, units } from "../../db/schema/index.js";
import { inIds } from "../../db/sql.js";

export type OrderType = (typeof purchaseOrderType.enumValues)[number];

/** Data obat yang dibutuhkan transaksi, termasuk harga yang sedang berlaku. */
export interface MedicineInfo {
  id: string;
  /** Nama untuk snapshot dokumen, mis. "Paracetamol 500 mg". */
  label: string;
  genericName: string | null;
  dosageForm: string | null;
  strength: string | null;
  /** Null = golongannya belum ditetapkan apoteker. */
  orderType: OrderType | null;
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
    generic_name: string | null;
    dosage_form: string | null;
    strength: string | null;
    purchase_order_type: OrderType | null;
    sku: string | null;
    unit_id: string;
    unit: string;
    precision_scale: number;
    is_active: boolean;
    selling_price: string | null;
  }>(sql`
    select m.id, m.name, m.generic_name, m.dosage_form, m.strength, m.purchase_order_type, m.sku, m.is_active,
      u.id as unit_id, u.code as unit, u.precision_scale, p.selling_price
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
        genericName: row.generic_name,
        dosageForm: row.dosage_form,
        strength: row.strength,
        orderType: row.purchase_order_type,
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

interface UnitLine {
  medicineId: string;
  unitId?: string | null | undefined;
  quantity: bigint;
}

/** Jumlah tiap baris dalam satuan dasar. Satuan selain satuan dasar harus punya konversi aktif pada obatnya. */
export async function convertToBase(db: Executor, lines: readonly UnitLine[], medicines: Map<string, MedicineInfo>) {
  const conversions = await db
    .select({
      medicineId: medicineUnitConversions.medicineId,
      unitId: medicineUnitConversions.fromUnitId,
      factor: medicineUnitConversions.toBaseFactor,
      unit: units.code,
    })
    .from(medicineUnitConversions)
    .innerJoin(units, eq(units.id, medicineUnitConversions.fromUnitId))
    .where(
      and(inArray(medicineUnitConversions.medicineId, [...medicines.keys()]), eq(medicineUnitConversions.isActive, true)),
    );

  return lines.map((line) => {
    const medicine = medicines.get(line.medicineId)!;
    const isBaseUnit = !line.unitId || line.unitId === medicine.unitId;
    const conversion = isBaseUnit
      ? { factor: QTY_ONE, unit: medicine.unit, unitId: medicine.unitId }
      : conversions.find((row) => row.medicineId === medicine.id && row.unitId === line.unitId);
    if (!conversion) {
      throw invalid(`${medicine.label}: isi per satuan belum diatur. Lengkapi konversi satuan obat ini terlebih dahulu.`);
    }
    const scaled = line.quantity * conversion.factor;
    if (scaled % QTY_ONE !== 0n) throw invalid(`${medicine.label}: hasil konversi tidak genap dalam satuan dasar.`);
    const baseQty = scaled / QTY_ONE;
    assertPrecision(baseQty, medicine.unitPrecision, medicine.label, medicine.unit);
    return { unitId: conversion.unitId, unit: conversion.unit, factor: conversion.factor, baseQty };
  });
}
