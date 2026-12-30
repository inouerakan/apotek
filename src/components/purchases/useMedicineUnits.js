import { useCallback } from "react";
import { useQuery } from "../../hooks/useApp";
import { getMedicine } from "../../services";

/** Satuan yang bisa dipakai satu obat: satuan stok lebih dulu, lalu kemasannya. `unit` yang sedang terpilih. */
export function useMedicineUnits(medicineId, unitId) {
  const load = useCallback(() => getMedicine(medicineId), [medicineId]);
  const detail = useQuery(medicineId ? load : null, { keepPrevious: false }).data;
  const units = detail ? [{ unit_id: detail.unit_id, unit: detail.unit, to_base_factor: 1 }, ...detail.conversions] : [];
  return { detail, units, unit: units.find((item) => item.unit_id === unitId) ?? units[0] };
}
