import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { useForm, useQuery } from "../../hooks/useApp";
import { listUnits, setMedicineConversions } from "../../services";
import { toQtyInput } from "../../utils/format";
import { notify } from "../../utils/notify";
import { FormModal, medicineLabel } from "../common";
import { Button, QtyInput, SelectInput } from "../ui";

/** Isi satuan besar, misalnya 1 Box = 100 Tab, supaya faktur bisa diisi per box. */
export function ConversionsModal({ medicine, onClose, onSaved }) {
  const units = useQuery(listUnits);
  const form = useForm({
    rows: medicine.conversions.map((item) => ({ unitId: item.unit_id, factor: toQtyInput(item.to_base_factor) })),
  });
  const { rows } = form.values;
  const setRow = (index, patch) => form.set("rows", rows.map((row, position) => (position === index ? { ...row, ...patch } : row)));

  async function save() {
    const result = await form.submit(() =>
      setMedicineConversions(
        medicine.id,
        rows.map((row) => ({ unitId: row.unitId, toBaseFactor: row.factor.replace(",", ".") }))
      )
    );
    if (!result?.ok) return;
    notify("Konversi satuan disimpan.");
    onSaved();
    onClose();
  }

  return (
    <FormModal
      open
      onClose={onClose}
      title="Konversi satuan"
      subtitle={`${medicineLabel(medicine)}, stok dihitung per ${medicine.unit}`}
      onSubmit={save}
      pending={form.pending}
      error={form.error}
      overlayClassName="z-[55]"
    >
      {rows.length === 0 && <p className="text-[13px] text-[#5C5C60]">Belum ada satuan lain. Faktur diisi per {medicine.unit}.</p>}
      {rows.map((row, index) => (
        <div key={index} className="flex items-end gap-2">
          <SelectInput
            label={index === 0 ? "1 satuan" : undefined}
            aria-label={`Satuan besar ${index + 1}`}
            required
            placeholder="Pilih"
            value={row.unitId}
            onChange={(event) => setRow(index, { unitId: event.target.value })}
            options={(units.data ?? []).filter((unit) => unit.id !== medicine.unit_id).map((unit) => ({ value: unit.id, label: unit.name }))}
            className="flex-1 min-w-0"
          />
          <QtyInput
            label={index === 0 ? `Isi (${medicine.unit})` : undefined}
            aria-label={`Isi satuan ${index + 1} dalam ${medicine.unit}`}
            required
            value={row.factor}
            onChange={(factor) => setRow(index, { factor })}
            className="w-[120px]"
          />
          <Button variant="icon-soft" className="md:w-11 md:h-11" aria-label={`Hapus konversi ${index + 1}`} onClick={() => form.set("rows", rows.filter((_, position) => position !== index))}>
            <Trash2 className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
          </Button>
        </div>
      ))}
      <Button variant="soft" size="sm" onClick={() => form.set("rows", [...rows, { unitId: "", factor: "" }])}>
        <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
        Tambah satuan
      </Button>
    </FormModal>
  );
}
