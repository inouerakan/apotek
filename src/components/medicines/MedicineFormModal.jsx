import React, { useEffect, useState } from "react";
import { Modal, Button, PillInput, SelectInput, Textarea } from "../ui";

const UNIT_OPTIONS = [
  { value: "Tab", label: "Tablet (Tab)" },
  { value: "Kaps", label: "Kapsul (Kaps)" },
  { value: "Strip", label: "Strip" },
  { value: "Botol", label: "Botol" },
  { value: "Ampul", label: "Ampul" },
  { value: "Sachet", label: "Sachet" },
];

const INITIAL_FORM = {
  code: "",
  name: "",
  strength: "",
  generic_group: "",
  unit: "Tab",
  stock: "0",
  min_stock: "30",
  price_per_unit: "0",
  notes: "",
};

/**
 * Modal Tambah / Edit Obat using soft-filled pill inputs matching 02-components-forms.png
 */
export function MedicineFormModal({
  open,
  onClose,
  onSubmit,
  medicine = null,
  existingGroups = [],
}) {
  const isEdit = Boolean(medicine);
  const [form, setForm] = useState(INITIAL_FORM);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    if (medicine) {
      setForm({
        code: medicine.code || "",
        name: medicine.name || "",
        strength: medicine.strength || "",
        generic_group: medicine.generic_group || "",
        unit: medicine.unit || "Tab",
        stock: String(medicine.stock ?? 0),
        min_stock: String(medicine.min_stock ?? 30),
        price_per_unit: String(medicine.price_per_unit ?? 0),
        notes: medicine.notes || "",
      });
    } else {
      setForm(INITIAL_FORM);
    }
  }, [open, medicine]);

  function setField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (error) setError("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.name.trim()) {
      setError("Nama obat wajib diisi.");
      return;
    }
    if (Number(form.stock) < 0 || Number.isNaN(Number(form.stock))) {
      setError("Jumlah stok tidak valid.");
      return;
    }
    if (Number(form.min_stock) < 0 || Number.isNaN(Number(form.min_stock))) {
      setError("Batas stok minimum tidak valid.");
      return;
    }
    if (Number(form.price_per_unit) < 0 || Number.isNaN(Number(form.price_per_unit))) {
      setError("Harga satuan tidak valid.");
      return;
    }

    setSubmitting(true);
    const res = await onSubmit({
      code: form.code.trim(),
      name: form.name.trim(),
      strength: form.strength.trim() || "-",
      generic_group: form.generic_group.trim() || form.name.trim().split(" ")[0],
      unit: form.unit,
      stock: parseInt(form.stock || "0", 10),
      min_stock: parseInt(form.min_stock || "0", 10),
      price_per_unit: parseInt(form.price_per_unit || "0", 10),
      notes: form.notes.trim(),
    });
    setSubmitting(false);

    if (res && !res.ok) {
      setError(res.error || "Gagal menyimpan data obat.");
    } else {
      onClose?.();
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? "Edit Obat" : "Tambah Obat Baru"}
      subtitle={
        isEdit
          ? `Perbarui informasi master untuk ${medicine.name} ${medicine.strength}`
          : "Tambahkan obat baru beserta grup zat aktif untuk dukungan substitusi resep"
      }
      maxWidth="max-w-xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Batal
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="medicine-form"
            disabled={submitting}
          >
            {submitting ? "Menyimpan..." : isEdit ? "Simpan Perubahan" : "Tambah Obat"}
          </Button>
        </>
      }
    >
      <form id="medicine-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-[16px] bg-[#FEECEC] text-[#B91C1C] text-[13px] px-4 py-3">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <PillInput
            label="Kode Obat"
            info="Biarkan kosong untuk generate otomatis (OBT-xxx)"
            placeholder="Otomatis (mis. OBT-013)"
            value={form.code}
            onChange={(e) => setField("code", e.target.value.toUpperCase())}
            inputClassName="font-mono"
            helper="Opsional saat tambah obat baru"
          />
          <PillInput
            label="Dosis / Kekuatan"
            placeholder="mis. 1mg, 0.5mg, 20mg"
            value={form.strength}
            onChange={(e) => setField("strength", e.target.value)}
            inputClassName="font-mono"
            helper="Dicantumkan di samping nama obat"
          />
        </div>

        <PillInput
          label="Nama Obat / Merek *"
          placeholder="mis. Alprazolam Dexa, Calmlet, Riklona"
          value={form.name}
          onChange={(e) => setField("name", e.target.value)}
          required
          autoFocus
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <PillInput
            label="Zat Aktif / Grup Setara"
            info="Digunakan untuk menyarankan substitusi merek/dosis setara saat penebusan"
            placeholder="mis. Alprazolam, Clonazepam"
            value={form.generic_group}
            onChange={(e) => setField("generic_group", e.target.value)}
            list="generic-group-suggestions"
            helper="Membantu substitusi resep otomatis"
          />
          <datalist id="generic-group-suggestions">
            {existingGroups.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>

          <SelectInput
            label="Satuan"
            value={form.unit}
            onChange={(e) => setField("unit", e.target.value)}
            options={UNIT_OPTIONS}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <PillInput
            label="Stok Awal"
            type="number"
            min={0}
            value={form.stock}
            onChange={(e) => setField("stock", e.target.value)}
            inputClassName="font-mono tabular-nums"
            disabled={isEdit}
            helper={isEdit ? "Gunakan tombol ± Stok" : "Jumlah fisik saat ini"}
          />
          <PillInput
            label="Batas Menipis"
            info="Obat akan ditandai Menipis saat stok ≤ batas ini"
            type="number"
            min={0}
            value={form.min_stock}
            onChange={(e) => setField("min_stock", e.target.value)}
            inputClassName="font-mono tabular-nums"
            helper="Notifikasi otomatis"
          />
          <PillInput
            label="Harga Satuan (Rp)"
            type="number"
            min={0}
            step={500}
            value={form.price_per_unit}
            onChange={(e) => setField("price_per_unit", e.target.value)}
            inputClassName="font-mono tabular-nums"
            helper="Per tablet / satuan"
          />
        </div>

        <Textarea
          label="Catatan Penyimpanan / Klinis"
          info="Opsional — mis. instruksi lemari khusus atau substitusi"
          placeholder="Contoh: Simpan di lemari terkunci suhu ruang..."
          value={form.notes}
          onChange={(e) => setField("notes", e.target.value)}
          helper="Maksimal 200 karakter"
          maxLength={200}
        />
      </form>
    </Modal>
  );
}
