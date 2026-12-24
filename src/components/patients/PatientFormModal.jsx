import React, { useEffect, useState } from "react";
import { Modal, Button, PillInput, SegmentedControl, Textarea } from "../ui";
import { getNextPatientCode } from "../../services";

const INITIAL_FORM = {
  patient_code: "",
  name: "",
  phone: "",
  birth_date: "",
  gender: "L",
  address: "",
  allergy_notes: "",
  medical_notes: "",
};

/**
 * Modal Tambah / Edit Pasien with auto-increment editable patient code (e.g. L009)
 */
export function PatientFormModal({ open, onClose, onSubmit, patient = null }) {
  const isEdit = Boolean(patient);
  const [form, setForm] = useState(INITIAL_FORM);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    if (patient) {
      setForm({
        patient_code: patient.patient_code || "",
        name: patient.name || "",
        phone: patient.phone === "-" ? "" : patient.phone || "",
        birth_date: patient.birth_date || "",
        gender: patient.gender || "L",
        address: patient.address || "",
        allergy_notes: patient.allergy_notes || "",
        medical_notes: patient.medical_notes || "",
      });
    } else {
      setForm(INITIAL_FORM);
      getNextPatientCode().then((res) => {
        if (res.ok) {
          setForm((prev) => ({ ...prev, patient_code: res.data }));
        }
      });
    }
  }, [open, patient]);

  function setField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (error) setError("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.patient_code.trim()) {
      setError("Kode pasien wajib diisi.");
      return;
    }
    if (!form.name.trim()) {
      setError("Nama lengkap pasien wajib diisi.");
      return;
    }

    setSubmitting(true);
    const res = await onSubmit({
      patient_code: form.patient_code.trim().toUpperCase(),
      name: form.name.trim(),
      phone: form.phone.trim() || "-",
      birth_date: form.birth_date || "",
      gender: form.gender,
      address: form.address.trim(),
      allergy_notes:
        form.allergy_notes.trim() || "Tidak ada alergi obat diketahui",
      medical_notes: form.medical_notes.trim(),
    });
    setSubmitting(false);

    if (res && !res.ok) {
      setError(res.error || "Gagal menyimpan data pasien.");
    } else {
      onClose?.();
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? "Edit Data Pasien" : "Tambah Pasien Baru"}
      subtitle={
        isEdit
          ? `Perbarui identitas dan catatan medis untuk ${patient.name}`
          : "Kode pasien dibuat otomatis berurutan namun dapat disesuaikan manual"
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
            form="patient-form"
            disabled={submitting}
          >
            {submitting
              ? "Menyimpan..."
              : isEdit
              ? "Simpan Perubahan"
              : "Simpan Pasien"}
          </Button>
        </>
      }
    >
      <form id="patient-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-[16px] bg-[#FEECEC] text-[#B91C1C] text-[13px] px-4 py-3">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <PillInput
            label="Kode Pasien *"
            info="Format standar L001, L002, dst. — otomatis naik dan tetap bisa diedit"
            value={form.patient_code}
            onChange={(e) => setField("patient_code", e.target.value.toUpperCase())}
            placeholder="L009"
            inputClassName="font-mono font-medium"
            required
          />
          <div className="sm:col-span-2">
            <PillInput
              label="Nama Lengkap *"
              placeholder="mis. Budi Santoso"
              value={form.name}
              onChange={(e) => setField("name", e.target.value)}
              required
              autoFocus
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <PillInput
            label="No. HP / WhatsApp"
            placeholder="+62 812-0000-0109"
            value={form.phone}
            onChange={(e) => setField("phone", e.target.value)}
            inputClassName="font-mono"
          />
          <PillInput
            label="Tanggal Lahir"
            type="date"
            value={form.birth_date}
            onChange={(e) => setField("birth_date", e.target.value)}
            inputClassName="font-mono"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-[#141416] px-0.5">
              Jenis Kelamin
            </span>
            <SegmentedControl
              value={form.gender}
              onChange={(val) => setField("gender", val)}
              options={[
                { value: "L", label: "Laki-laki" },
                { value: "P", label: "Perempuan" },
              ]}
              className="self-start h-11 p-1.5"
            />
          </div>
          <PillInput
            label="Alamat / Domisili"
            placeholder="mis. Bandung"
            value={form.address}
            onChange={(e) => setField("address", e.target.value)}
          />
        </div>

        <PillInput
          label="Catatan Alergi Obat"
          info="Akan disorot khusus di profil rekam medis pasien"
          placeholder="Kosongkan bila tidak ada alergi obat diketahui"
          value={form.allergy_notes}
          onChange={(e) => setField("allergy_notes", e.target.value)}
          helper="Contoh: Alergi ringan parasetamol / sulfonamida"
        />

        <Textarea
          label="Catatan Rekam Medis Singkat"
          placeholder="Keluhan utama, catatan kontrol rutin dokter, preferensi merek..."
          value={form.medical_notes}
          onChange={(e) => setField("medical_notes", e.target.value)}
          helper="Maksimal 250 karakter"
          maxLength={250}
        />
      </form>
    </Modal>
  );
}
