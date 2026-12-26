import React, { useEffect, useState } from "react";
import { CalendarDays, Phone, User, X } from "lucide-react";
import {
  Button,
  MinimalCalendar,
  Modal,
  PillInput,
  Textarea,
} from "../ui";
import { createPatient, updatePatient } from "../../services";
import { formatDateWIB } from "../../utils/platform";

/**
 * Create / Edit Patient Modal (Dialog on Desktop, Bottom Sheet on Mobile).
 * Validates unique NIK via patientService.
 */
export function PatientFormModal({
  open,
  onClose,
  patient = null,
  initialQuery = "",
  overlayClassName = "z-50",
  onSuccess,
}) {
  const isEdit = Boolean(patient?.id);

  const [nik, setNik] = useState("");
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    setCalendarOpen(false);
    setSubmitting(false);

    if (patient) {
      setNik(patient.nik || "");
      setName(patient.name || "");
      setBirthDate(patient.birth_date || "");
      setPhone(patient.phone || "");
      setAddress(patient.address || "");
    } else {
      const q = String(initialQuery || "").trim();
      const looksLikeNik = /^\d{4,}$/.test(q.replace(/\s+/g, ""));
      setNik(looksLikeNik ? q.replace(/\s+/g, "") : "");
      setName(looksLikeNik ? "" : q);
      setBirthDate("");
      setPhone("");
      setAddress("");
    }
  }, [open, patient, initialQuery]);

  async function handleSubmit(e) {
    e?.preventDefault?.();

    const cleanNik = nik.replace(/\s+/g, "").trim();
    const cleanName = name.trim();

    if (!cleanNik || cleanNik.length < 4) {
      setError("NIK / identitas pasien wajib diisi minimal 4 karakter.");
      return;
    }
    if (!cleanName) {
      setError("Nama lengkap pasien wajib diisi.");
      return;
    }

    setError("");
    setSubmitting(true);

    const payload = {
      nik: cleanNik,
      name: cleanName,
      birth_date: birthDate || null,
      phone: phone.trim() || null,
      address: address.trim() || null,
    };

    const res = isEdit
      ? await updatePatient(patient.id, payload)
      : await createPatient(payload);

    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || "Gagal menyimpan data pasien.");
      return;
    }

    onSuccess?.(res.data, isEdit);
    onClose?.();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? "Edit Data Pasien" : "Pasien Baru"}
      subtitle="NIK harus unik agar nama pasien ganda mudah dibedakan"
      maxWidth="max-w-lg"
      overlayClassName={overlayClassName}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Batal
          </Button>
          <Button variant="primary" loading={submitting} onClick={handleSubmit}>
            {isEdit ? "Simpan Perubahan" : "Simpan Pasien"}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-[16px] bg-[#FEECEC] border border-[#B91C1C]/20 px-4 py-3 text-[13px] text-[#B91C1C] font-medium leading-snug"
          >
            {error}
          </div>
        )}

        <PillInput
          label="NIK / Identitas Unik *"
          value={nik}
          onChange={(e) => {
            setNik(e.target.value);
            if (error) setError("");
          }}
          placeholder="Contoh: 3273011504850001"
          helper="16 digit NIK atau string identitas unik"
          inputClassName="font-mono md:text-[13px]"
        />

        <PillInput
          label="Nama Lengkap *"
          leftIcon={User}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError("");
          }}
          placeholder="Contoh: Budi Santoso"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <label className="text-[13px] font-medium text-[#141416] leading-tight">
                Tanggal Lahir (Opsional)
              </label>
              {birthDate && (
                <button
                  type="button"
                  onClick={() => {
                    setBirthDate("");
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
              className="tap-clean w-full h-11 rounded-full bg-[#F1F1F1] hover:bg-[#E8E8E8] px-4 flex items-center gap-2 text-base md:text-sm text-[#141416] transition-colors cursor-pointer"
            >
              <CalendarDays className="w-4 h-4 text-[#5C5C60]" strokeWidth={1.75} />
              <span className="font-mono text-[13px] tabular-nums">
                {birthDate ? formatDateWIB(birthDate) : "Pilih tanggal"}
              </span>
            </button>
          </div>

          <PillInput
            label="No. HP (Opsional)"
            leftIcon={Phone}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="0812-0000-0101"
            inputClassName="font-mono md:text-[13px]"
          />
        </div>

        {calendarOpen && (
          <div className="flex justify-center sm:justify-start">
            <MinimalCalendar
              value={birthDate}
              onChange={(iso) => {
                setBirthDate(iso);
                setCalendarOpen(false);
              }}
              onClose={() => setCalendarOpen(false)}
            />
          </div>
        )}

        <Textarea
          label="Alamat (Opsional)"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Jl. Sukajadi No. 12, Bandung"
          textareaClassName="min-h-[72px]"
        />
      </form>
    </Modal>
  );
}
