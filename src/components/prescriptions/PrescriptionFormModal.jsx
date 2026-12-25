import React, { useEffect, useState } from "react";
import { Plus, Trash2, CalendarDays, Lock, X } from "lucide-react";
import {
  Button,
  MinimalCalendar,
  Modal,
  PillInput,
  SelectInput,
  Textarea,
} from "../ui";
import {
  ERROR_CODES,
  createPrescription,
  updatePrescription,
} from "../../services";
import { formatDateWIB } from "../../utils/platform";

const UNIT_OPTIONS = [
  { value: "Tab", label: "Tab" },
  { value: "Kapsul", label: "Kapsul" },
  { value: "Strip", label: "Strip" },
  { value: "Botol", label: "Botol" },
  { value: "Sachet", label: "Sachet" },
  { value: "Tube", label: "Tube" },
  { value: "Pcs", label: "Pcs" },
];

function createEmptyItemRow() {
  return {
    key: `row-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    id: null,
    medicine_name: "",
    unit: "Tab",
    dosage_notes: "",
    initial_limit: "10",
    already_taken: 0,
  };
}

/**
 * Create / Edit Prescription Modal (Dialog on Desktop, Bottom Sheet on Mobile).
 */
export function PrescriptionFormModal({
  open,
  onClose,
  prescription = null,
  onSuccess,
  onVersionConflict,
}) {
  const isEdit = Boolean(prescription?.id);

  const [patientName, setPatientName] = useState("");
  const [patientIdentifier, setPatientIdentifier] = useState("");
  const [prescriptionNo, setPrescriptionNo] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState([createEmptyItemRow()]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    setCalendarOpen(false);
    setSubmitting(false);

    if (prescription) {
      setPatientName(prescription.patient_name || "");
      setPatientIdentifier(prescription.patient_identifier || "");
      setPrescriptionNo(prescription.prescription_no || "");
      setExpiresAt(prescription.expires_at || "");
      setNotes(prescription.notes || "");
      setItems(
        (prescription.items || []).length > 0
          ? prescription.items.map((it) => ({
              key: it.id,
              id: it.id,
              medicine_name: it.medicine_name || "",
              unit: it.unit || "Tab",
              dosage_notes: it.dosage_notes || "",
              initial_limit: String(it.initial_limit ?? 1),
              already_taken: Math.max(
                0,
                (Number(it.initial_limit) || 0) - (Number(it.remaining_limit) || 0)
              ),
            }))
          : [createEmptyItemRow()]
      );
    } else {
      setPatientName("");
      setPatientIdentifier("");
      setPrescriptionNo("");
      setExpiresAt("");
      setNotes("");
      setItems([createEmptyItemRow()]);
    }
  }, [open, prescription]);

  function updateItem(key, field, value) {
    setItems((prev) =>
      prev.map((row) => (row.key === key ? { ...row, [field]: value } : row))
    );
    if (error) setError("");
  }

  function addItemRow() {
    setItems((prev) => [...prev, createEmptyItemRow()]);
  }

  function removeItemRow(key) {
    setItems((prev) => {
      if (prev.length <= 1) return prev;
      const target = prev.find((r) => r.key === key);
      if (target && target.already_taken > 0) return prev;
      return prev.filter((r) => r.key !== key);
    });
  }

  async function handleSubmit(e) {
    e?.preventDefault?.();

    const trimmedName = patientName.trim();
    if (!trimmedName) {
      setError("Nama pasien wajib diisi.");
      return;
    }

    const preparedItems = [];
    for (let i = 0; i < items.length; i++) {
      const row = items[i];
      const medName = row.medicine_name.trim();
      if (!medName) {
        setError(`Nama obat pada baris #${i + 1} wajib diisi.`);
        return;
      }
      const limitNum = Number(row.initial_limit);
      if (!Number.isInteger(limitNum) || limitNum <= 0) {
        setError(`Limit awal untuk ${medName} harus berupa bilangan bulat > 0.`);
        return;
      }
      if (row.already_taken > 0 && limitNum < row.already_taken) {
        setError(
          `Limit awal ${medName} (${limitNum}) tidak boleh kurang dari jumlah yang sudah diambil (${row.already_taken}).`
        );
        return;
      }
      preparedItems.push({
        ...(row.id ? { id: row.id } : {}),
        medicine_name: medName,
        unit: row.unit || "Tab",
        dosage_notes: row.dosage_notes.trim() || null,
        initial_limit: limitNum,
      });
    }

    setError("");
    setSubmitting(true);

    const payload = {
      ...(isEdit ? { expected_version: prescription.version } : {}),
      patient_name: trimmedName,
      patient_identifier: patientIdentifier.trim() || null,
      prescription_no: prescriptionNo.trim() || null,
      expires_at: expiresAt.trim() || null,
      notes: notes.trim() || null,
      items: preparedItems,
    };

    const res = isEdit
      ? await updatePrescription(prescription.id, payload)
      : await createPrescription(payload);

    setSubmitting(false);

    if (!res.ok) {
      if (res.code === ERROR_CODES.VERSION_CONFLICT) {
        onVersionConflict?.(res.error);
        onClose?.();
        return;
      }
      setError(res.error || "Gagal menyimpan resep.");
      return;
    }

    onSuccess?.(res.data, isEdit);
    onClose?.();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? "Edit Resep Pasien" : "Resep Baru"}
      subtitle={
        isEdit
          ? `Perbarui informasi atau batas limit resep ${prescription?.prescription_no || ""}`
          : "Catat identitas pasien dan batas limit awal tiap obat"
      }
      maxWidth="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Batal
          </Button>
          <Button variant="primary" loading={submitting} onClick={handleSubmit}>
            {isEdit ? "Simpan Perubahan" : "Simpan Resep"}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div
            role="alert"
            className="rounded-[16px] bg-[#FEECEC] border border-[#B91C1C]/20 px-4 py-3 text-[13px] text-[#B91C1C] font-medium leading-snug"
          >
            {error}
          </div>
        )}

        {/* Data Pasien */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <PillInput
            label="Nama Pasien *"
            value={patientName}
            onChange={(e) => {
              setPatientName(e.target.value);
              if (error) setError("");
            }}
            placeholder="Contoh: Budi Santoso"
          />

          <PillInput
            label="Identitas Pembeda (Opsional)"
            info="Berguna untuk membedakan pasien dengan nama yang sama"
            value={patientIdentifier}
            onChange={(e) => setPatientIdentifier(e.target.value)}
            placeholder="Mis. Lahir 12/03/1990 atau HP •••• 8841"
            inputClassName="font-mono md:text-[13px]"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <PillInput
            label="No. Resep (Opsional)"
            helper={!isEdit ? "Kosongkan untuk nomor otomatis (RX-YYMM-XXX)" : undefined}
            value={prescriptionNo}
            onChange={(e) => setPrescriptionNo(e.target.value)}
            placeholder="Contoh: RX-2612-015"
            inputClassName="font-mono md:text-[13px]"
          />

          {/* Inline collapsible MinimalCalendar (never clipped by modal scroll) */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <label className="text-[13px] font-medium text-[#141416] leading-tight">
                Kedaluwarsa (Opsional)
              </label>
              {expiresAt && (
                <button
                  type="button"
                  onClick={() => {
                    setExpiresAt("");
                    setCalendarOpen(false);
                  }}
                  className="tap-clean inline-flex items-center gap-0.5 text-[11.5px] text-[#8E8E93] hover:text-[#B91C1C] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  Hapus
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setCalendarOpen((v) => !v)}
              className="tap-clean w-full h-11 rounded-full bg-[#F1F1F1] hover:bg-[#E8E8E8] px-4 flex items-center justify-between gap-2 text-base md:text-sm text-[#141416] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 font-mono text-[13px] tabular-nums">
                <CalendarDays className="w-4 h-4 text-[#5C5C60]" strokeWidth={1.75} />
                {expiresAt ? formatDateWIB(expiresAt) : "Tidak ada batas tanggal"}
              </span>
            </button>
          </div>
        </div>

        {calendarOpen && (
          <div className="flex justify-center md:justify-end">
            <MinimalCalendar
              value={expiresAt}
              onChange={(iso) => {
                setExpiresAt(iso);
                setCalendarOpen(false);
              }}
              onClose={() => setCalendarOpen(false)}
            />
          </div>
        )}

        <Textarea
          label="Catatan / Aturan Pakai Umum (Opsional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Contoh: Ambil bertahap sesuai jadwal kontrol bulanan..."
          textareaClassName="min-h-[76px]"
        />

        {/* Daftar Item Obat */}
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div>
              <h3 className="text-[13.5px] font-semibold text-[#141416]">
                Daftar Item Obat &amp; Limit Awal *
              </h3>
              <p className="text-[12px] text-[#8E8E93]">
                Setiap obat akan melacak sisa limitnya masing-masing secara presisi.
              </p>
            </div>
            <Button variant="soft" size="sm" onClick={addItemRow}>
              <Plus className="w-3.5 h-3.5" strokeWidth={2} />
              Tambah Obat
            </Button>
          </div>

          <div className="space-y-2.5">
            {items.map((row, index) => {
              const cannotDelete = items.length <= 1 || row.already_taken > 0;
              return (
                <div
                  key={row.key}
                  className="rounded-[20px] bg-[#F9F9F9] border border-[#EFEFEF] p-3.5 md:p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11.5px] font-medium text-[#8E8E93]">
                      Obat #{index + 1}
                      {row.already_taken > 0 && (
                        <span className="ml-2 text-[#A85010] inline-flex items-center gap-1 font-sans">
                          <Lock className="w-3 h-3" />
                          Sudah diambil {row.already_taken}
                        </span>
                      )}
                    </span>

                    <button
                      type="button"
                      disabled={cannotDelete}
                      onClick={() => removeItemRow(row.key)}
                      title={
                        row.already_taken > 0
                          ? "Tidak bisa dihapus karena sudah pernah diambil"
                          : "Hapus baris obat"
                      }
                      aria-label={`Hapus obat ${index + 1}`}
                      className="tap-clean w-11 h-11 md:w-8 md:h-8 rounded-full flex items-center justify-center text-[#8E8E93] hover:text-[#B91C1C] hover:bg-[#FEECEC] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-6">
                      <PillInput
                        label="Nama Obat *"
                        value={row.medicine_name}
                        onChange={(e) =>
                          updateItem(row.key, "medicine_name", e.target.value)
                        }
                        placeholder="Mis. Paracetamol 500mg"
                        inputClassName="bg-white"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <SelectInput
                        label="Satuan"
                        value={row.unit}
                        onChange={(e) => updateItem(row.key, "unit", e.target.value)}
                        options={UNIT_OPTIONS}
                        selectClassName="bg-white"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <PillInput
                        label="Limit Awal *"
                        type="text"
                        inputMode="numeric"
                        value={row.initial_limit}
                        onChange={(e) =>
                          updateItem(
                            row.key,
                            "initial_limit",
                            e.target.value.replace(/[^0-9]/g, "")
                          )
                        }
                        placeholder="10"
                        inputClassName="bg-white font-mono text-center tabular-nums"
                      />
                    </div>
                  </div>

                  <PillInput
                    label="Aturan Pakai (Opsional)"
                    value={row.dosage_notes}
                    onChange={(e) =>
                      updateItem(row.key, "dosage_notes", e.target.value)
                    }
                    placeholder="Contoh: 3x1 sesudah makan"
                    inputClassName="bg-white"
                  />
                </div>
              );
            })}
          </div>
        </div>
      </form>
    </Modal>
  );
}
