import React from "react";
import { useForm } from "../../hooks/useApp";
import { linkPrescriptionItem, updateConsultationFee } from "../../services";
import { formatQty } from "../../utils/format";
import { notify } from "../../utils/notify";
import { FormModal, MedicinePicker, medicineLabel } from "../common";
import { MoneyInput, QtyInput, SegmentedControl, Textarea } from "../ui";

/** Menghubungkan obat yang ditulis manual ke master. Tulisan dokter tidak berubah. */
export function LinkMedicineModal({ prescription, item, onClose, onSaved }) {
  const form = useForm({ medicine: null, quantity: "" });
  const { medicine } = form.values;
  const isOtherUnit = Boolean(medicine) && medicine.unit.toLowerCase() !== item.unit.toLowerCase();

  async function save() {
    const result = await form.submit(({ quantity }) =>
      linkPrescriptionItem(prescription.id, item.id, {
        expectedVersion: prescription.version,
        medicineId: medicine.id,
        ...(isOtherUnit ? { quantityPrescribed: quantity.replace(",", ".") } : {}),
      })
    );
    if (!result?.ok) return;
    notify(`${item.medicine_name} terhubung ke ${medicineLabel(medicine)}.`);
    onSaved();
    onClose();
  }

  return (
    <FormModal
      open
      onClose={onClose}
      title="Hubungkan ke master obat"
      subtitle={`Tulisan dokter: ${item.medicine_name}, ${formatQty(item.quantity_prescribed, item.unit)}`}
      submitLabel="Hubungkan"
      onSubmit={save}
      pending={form.pending}
      error={form.error}
    >
      <MedicinePicker label="Obat di master" autoFocus value={medicine} onSelect={(value) => form.set("medicine", value)} requireSelection />
      {isOtherUnit && (
        <QtyInput
          label={`Jumlah dalam ${medicine.unit}`}
          helper={`Dokter menulis dalam ${item.unit}, sedangkan stok dihitung dalam ${medicine.unit}.`}
          required
          precision={medicine.unit_precision}
          value={form.values.quantity}
          onChange={(quantity) => form.set("quantity", quantity)}
          error={form.field("quantityPrescribed").error}
        />
      )}
    </FormModal>
  );
}

export function ConsultationFeeModal({ prescription, onClose, onSaved }) {
  const form = useForm({ mode: "CHANGE", amount: prescription.consultation_fee, reason: "" });
  const isWaived = form.values.mode === "WAIVE";

  async function save() {
    const result = await form.submit(({ amount, reason }) =>
      updateConsultationFee(prescription.id, {
        expectedVersion: prescription.version,
        reason,
        ...(isWaived ? { waive: true } : { amount: amount ?? 0 }),
      })
    );
    if (!result?.ok) return;
    notify("Biaya konsultasi resep ini diperbarui.");
    onSaved();
    onClose();
  }

  return (
    <FormModal
      open
      onClose={onClose}
      title="Biaya konsultasi"
      subtitle={`Hanya untuk ${prescription.prescription_no}`}
      onSubmit={save}
      pending={form.pending}
      error={form.error}
      maxWidth="max-w-md"
    >
      <SegmentedControl
        fullWidth
        label="Perubahan biaya konsultasi"
        value={form.values.mode}
        onChange={(mode) => form.set("mode", mode)}
        options={[
          { value: "CHANGE", label: "Ubah nominal" },
          { value: "WAIVE", label: "Bebaskan" },
        ]}
      />
      {!isWaived && (
        <MoneyInput label="Nominal" required value={form.values.amount} onChange={(amount) => form.set("amount", amount)} error={form.field("amount").error} />
      )}
      <Textarea label="Alasan" required minLength={5} maxLength={500} textareaClassName="min-h-[72px]" {...form.field("reason")} />
    </FormModal>
  );
}
