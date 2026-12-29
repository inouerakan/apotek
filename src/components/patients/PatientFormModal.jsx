import React from "react";
import { Phone, User } from "lucide-react";
import { useForm } from "../../hooks/useApp";
import { createPatient, updatePatient } from "../../services";
import { getWibTodayISO } from "../../utils/dates";
import { notify } from "../../utils/notify";
import { FormModal } from "../common";
import { DateField, PillInput, SelectInput, Textarea } from "../ui";

const GENDERS = [
  { value: "", label: "Belum diisi" },
  { value: "FEMALE", label: "Perempuan" },
  { value: "MALE", label: "Laki-laki" },
];

/**
 * Pasien baru (`patient` null) atau ubah pasien (`patient` dari getPatient, bukan dari daftar).
 * No. RM adalah pengenal utama; NIK boleh kosong.
 */
export function PatientFormModal({ patient = null, initialName = "", onClose, onSaved, overlayClassName }) {
  const form = useForm({
    medicalRecordNo: patient?.medical_record_no ?? "",
    name: patient?.name ?? initialName,
    birthDate: patient?.birth_date ?? "",
    gender: patient?.gender ?? "",
    phone: patient?.phone ?? "",
    nik: patient?.nik ?? "",
    address: patient?.address ?? "",
    notes: patient?.notes ?? "",
  });
  // Server hanya mengirim NIK kepada role yang boleh melihatnya; tanpa itu isiannya tidak ditampilkan.
  const canEditNik = !patient || "nik" in patient;

  async function save() {
    const result = await form.submit(({ nik, gender, ...values }) => {
      const body = { ...values, gender: gender || null, ...(canEditNik ? { nik } : {}) };
      return patient ? updatePatient(patient.id, body) : createPatient(body);
    });
    if (!result?.ok) return;
    notify(patient ? `Data ${result.data.name} diperbarui.` : `${result.data.name} terdaftar dengan nomor ${result.data.medical_record_no}.`);
    onSaved?.(result.data);
    onClose();
  }

  return (
    <FormModal
      open
      onClose={onClose}
      title={patient ? "Ubah data pasien" : "Pasien baru"}
      subtitle={patient ? patient.medical_record_no : "No. RM membedakan pasien yang namanya sama"}
      submitLabel={patient ? "Simpan perubahan" : "Simpan pasien"}
      onSubmit={save}
      pending={form.pending}
      error={form.error}
      overlayClassName={overlayClassName}
    >
      <PillInput label="Nama lengkap" leftIcon={User} required maxLength={120} autoFocus {...form.field("name")} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <PillInput
          label="No. RM"
          helper={patient ? undefined : "Kosongkan untuk nomor otomatis."}
          required={Boolean(patient)}
          maxLength={40}
          inputClassName="font-mono"
          {...form.field("medicalRecordNo")}
        />
        <SelectInput label="Jenis kelamin" options={GENDERS} {...form.field("gender")} />
        <DateField
          label="Tanggal lahir"
          max={getWibTodayISO()}
          value={form.values.birthDate}
          onChange={(value) => form.set("birthDate", value)}
          error={form.field("birthDate").error}
        />
        <PillInput label="No. HP" leftIcon={Phone} type="tel" inputMode="tel" inputClassName="font-mono" {...form.field("phone")} />
      </div>
      {canEditNik && (
        <PillInput
          label="NIK (boleh kosong)"
          inputMode="numeric"
          autoComplete="off"
          helper="16 angka. Hanya diisi bila memang diperlukan."
          inputClassName="font-mono"
          {...form.field("nik")}
        />
      )}
      <Textarea label="Alamat" maxLength={300} textareaClassName="min-h-[72px]" {...form.field("address")} />
      <Textarea
        label="Catatan"
        maxLength={500}
        helper="Misalnya alergi yang disampaikan pasien."
        textareaClassName="min-h-[72px]"
        {...form.field("notes")}
      />
    </FormModal>
  );
}
