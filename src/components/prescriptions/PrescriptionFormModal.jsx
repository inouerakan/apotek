import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Check,
  Lock,
  Pill,
  Plus,
  RefreshCw,
  Search,
  Stethoscope,
  Trash2,
  User,
  UserPlus,
  X,
} from "lucide-react";
import {
  Button,
  MinimalCalendar,
  Modal,
  PillInput,
  SelectInput,
  Textarea,
} from "../ui";
import { PatientFormModal } from "../patients/PatientFormModal";
import {
  ERROR_CODES,
  createPrescription,
  getMedicines,
  getPatients,
  updatePrescription,
} from "../../services";
import { formatDateWIB } from "../../utils/platform";
import { cn } from "../../utils/format";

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
    medicine_id: null,
    medicine_name: "",
    unit: "Tab",
    dosage_notes: "",
    initial_limit: "10",
    already_taken: 0,
  };
}

function derivePatientIdentifier(patient) {
  if (!patient) return "";
  if (patient.birth_date) {
    return `Lahir ${formatDateWIB(patient.birth_date)}`;
  }
  const digits = String(patient.phone || "").replace(/\D/g, "");
  if (digits.length >= 4) {
    return `HP •••• ${digits.slice(-4)}`;
  }
  return "";
}

function getStockToneClass(qty) {
  const num = Number(qty) || 0;
  if (num <= 0) return "text-[#B91C1C] bg-[#FEECEC]";
  if (num <= 10) return "text-[#A85010] bg-[#FFF3EB]";
  return "text-[#5C5C60] bg-[#F1F1F1]";
}

function MedicineComboboxRowInput({
  value,
  medicineId,
  medicines,
  onType,
  onSelect,
}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const linkedMedicine = useMemo(() => {
    if (medicineId) {
      const byId = medicines.find((m) => m.id === medicineId);
      if (byId) return byId;
    }
    const clean = String(value || "").trim().toLowerCase();
    if (!clean) return null;
    return (
      medicines.find((m) => String(m.name || "").trim().toLowerCase() === clean) ||
      null
    );
  }, [medicines, medicineId, value]);

  const suggestions = useMemo(() => {
    const q = String(value || "").trim().toLowerCase();
    if (!q) return medicines.slice(0, 6);
    return medicines
      .filter((m) => `${m.name} ${m.unit}`.toLowerCase().includes(q))
      .slice(0, 6);
  }, [medicines, value]);

  return (
    <div ref={wrapperRef} className="relative space-y-1">
      <PillInput
        label="Nama Obat *"
        leftIcon={Pill}
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onType(e.target.value);
          setOpen(true);
        }}
        placeholder="Pilih indeks atau ketik nama obat..."
        inputClassName="bg-white"
      />

      {open && (
        <div
          role="listbox"
          aria-label="Daftar indeks obat"
          className="absolute left-0 right-0 top-[calc(100%-2px)] z-30 rounded-[18px] bg-white border border-[#E5E5E5] shadow-[0_12px_28px_rgba(0,0,0,0.1)] p-1.5 max-h-52 overflow-y-auto"
        >
          {suggestions.length === 0 ? (
            <div className="px-3 py-2.5 text-[12px] text-[#8E8E93] leading-snug">
              Belum ada di indeks — obat akan dicatat sebagai input manual.
            </div>
          ) : (
            suggestions.map((med) => {
              const isSelected = linkedMedicine?.id === med.id;
              return (
                <button
                  key={med.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onSelect(med);
                    setOpen(false);
                  }}
                  className={cn(
                    "tap-clean w-full rounded-[12px] px-3 py-2.5 md:py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer",
                    isSelected ? "bg-[#F1F1F1]" : "hover:bg-[#F7F7F7]"
                  )}
                >
                  <div className="min-w-0 flex items-center gap-2">
                    {isSelected && (
                      <Check
                        className="w-3.5 h-3.5 text-[#E07028] shrink-0"
                        strokeWidth={2.5}
                      />
                    )}
                    <span className="text-[13px] font-medium text-[#141416] truncate">
                      {med.name}
                    </span>
                  </div>
                  <span
                    className={cn(
                      "font-mono text-[11px] font-medium px-2 py-0.5 rounded-full tabular-nums shrink-0",
                      getStockToneClass(med.stock_qty)
                    )}
                  >
                    Stok {med.stock_qty} {med.unit}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}

      {/* Subtle linked stock / manual indicator */}
      {String(value || "").trim() && (
        <div className="px-1 text-[11px] leading-tight">
          {linkedMedicine ? (
            <span className="inline-flex items-center gap-1.5 text-[#5C5C60]">
              <span>Terhubung ke indeks</span>
              <span
                className={cn(
                  "font-mono px-1.5 py-0.5 rounded-full tabular-nums font-medium",
                  getStockToneClass(linkedMedicine.stock_qty)
                )}
              >
                Stok {linkedMedicine.stock_qty} {linkedMedicine.unit}
              </span>
            </span>
          ) : (
            <span className="text-[#8E8E93]">
              Input manual — belum ada di indeks obat
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Create / Edit Prescription Modal (v2.1 — terhubung ke Indeks Pasien & Indeks Obat).
 * Dialog on Desktop, Bottom Sheet on Mobile.
 */
export function PrescriptionFormModal({
  open,
  onClose,
  prescription = null,
  preselectedPatient = null,
  onSuccess,
  onVersionConflict,
}) {
  const isEdit = Boolean(prescription?.id);

  // Master index caches loaded on open
  const [patients, setPatients] = useState([]);
  const [medicines, setMedicines] = useState([]);
  const [loadingMaster, setLoadingMaster] = useState(false);

  // Patient combobox state
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [legacyPatientName, setLegacyPatientName] = useState("");
  const [legacyPatientNik, setLegacyPatientNik] = useState("");
  const [patientQuery, setPatientQuery] = useState("");
  const [patientDropdownOpen, setPatientDropdownOpen] = useState(false);
  const [newPatientModalOpen, setNewPatientModalOpen] = useState(false);
  const patientBoxRef = useRef(null);

  // Prescription header state
  const [patientIdentifier, setPatientIdentifier] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [prescriptionNo, setPrescriptionNo] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState([createEmptyItemRow()]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Close patient dropdown on outside click
  useEffect(() => {
    if (!patientDropdownOpen) return;
    function handleOutside(e) {
      if (patientBoxRef.current && !patientBoxRef.current.contains(e.target)) {
        setPatientDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [patientDropdownOpen]);

  // Reset form & fetch latest patients/medicines when modal opens
  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setError("");
    setCalendarOpen(false);
    setSubmitting(false);
    setPatientDropdownOpen(false);
    setPatientQuery("");
    setNewPatientModalOpen(false);

    if (prescription) {
      setSelectedPatient(null);
      setLegacyPatientName(prescription.patient_name || "");
      setLegacyPatientNik(prescription.patient_nik || "");
      setPatientIdentifier(prescription.patient_identifier || "");
      setDoctorName(prescription.doctor_name || "");
      setPrescriptionNo(prescription.prescription_no || "");
      setExpiresAt(prescription.expires_at || "");
      setNotes(prescription.notes || "");
      setItems(
        (prescription.items || []).length > 0
          ? prescription.items.map((it) => ({
              key: it.id,
              id: it.id,
              medicine_id: it.medicine_id || null,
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
    } else if (preselectedPatient) {
      setSelectedPatient(preselectedPatient);
      setLegacyPatientName("");
      setLegacyPatientNik("");
      setPatientIdentifier(derivePatientIdentifier(preselectedPatient));
      setDoctorName("");
      setPrescriptionNo("");
      setExpiresAt("");
      setNotes("");
      setItems([createEmptyItemRow()]);
    } else {
      setSelectedPatient(null);
      setLegacyPatientName("");
      setLegacyPatientNik("");
      setPatientIdentifier("");
      setDoctorName("");
      setPrescriptionNo("");
      setExpiresAt("");
      setNotes("");
      setItems([createEmptyItemRow()]);
    }

    async function loadMasterData() {
      setLoadingMaster(true);
      const [patRes, medRes] = await Promise.all([
        getPatients({}),
        getMedicines({}),
      ]);
      if (cancelled) return;
      setLoadingMaster(false);

      if (patRes.ok) {
        setPatients(patRes.data);
        if (prescription?.patient_id) {
          const found = patRes.data.find((p) => p.id === prescription.patient_id);
          if (found) setSelectedPatient(found);
        }
      }
      if (medRes.ok) {
        setMedicines(medRes.data);
      }
    }

    loadMasterData();
    return () => {
      cancelled = true;
    };
  }, [open, prescription, preselectedPatient]);

  const filteredPatients = useMemo(() => {
    const q = patientQuery.trim().toLowerCase();
    const qCompact = patientQuery.replace(/\s+/g, "").toLowerCase();
    if (!q) return patients.slice(0, 6);
    return patients
      .filter((pat) => {
        const hay = `${pat.name || ""} ${pat.nik || ""} ${pat.phone || ""}`.toLowerCase();
        return (
          hay.includes(q) ||
          (qCompact && String(pat.nik || "").toLowerCase().includes(qCompact))
        );
      })
      .slice(0, 8);
  }, [patients, patientQuery]);

  function handleSelectPatient(pat) {
    setSelectedPatient(pat);
    setLegacyPatientName("");
    setLegacyPatientNik("");
    setPatientQuery("");
    setPatientDropdownOpen(false);
    const derived = derivePatientIdentifier(pat);
    if (derived && !isEdit) {
      setPatientIdentifier(derived);
    } else if (derived && !patientIdentifier.trim()) {
      setPatientIdentifier(derived);
    }
    if (error) setError("");
  }

  function handleChangePatient() {
    setSelectedPatient(null);
    setLegacyPatientName("");
    setLegacyPatientNik("");
    setPatientQuery("");
    setPatientDropdownOpen(true);
  }

  function handleNewPatientCreated(createdPatient) {
    setPatients((prev) => [
      createdPatient,
      ...prev.filter((p) => p.id !== createdPatient.id),
    ]);
    handleSelectPatient(createdPatient);
  }

  function updateItem(key, patch) {
    setItems((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row))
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

  function handleRequestClose() {
    // Prevent Escape from dismissing both modals when inline PatientFormModal is open
    if (newPatientModalOpen) return;
    onClose?.();
  }

  async function handleSubmit(e) {
    e?.preventDefault?.();

    const effectivePatientName = selectedPatient
      ? selectedPatient.name
      : legacyPatientName.trim();

    if (!effectivePatientName) {
      setError(
        "Pilih pasien dari indeks (atau daftarkan pasien baru) terlebih dahulu."
      );
      setPatientDropdownOpen(true);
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
        medicine_id: row.medicine_id || null,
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
      patient_id: selectedPatient ? selectedPatient.id : null,
      patient_nik: selectedPatient
        ? selectedPatient.nik
        : legacyPatientNik.trim() || null,
      patient_name: effectivePatientName,
      patient_identifier: patientIdentifier.trim() || null,
      doctor_name: doctorName.trim() || null,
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

  const hasChosenPatient = Boolean(selectedPatient || legacyPatientName.trim());

  return (
    <>
      <Modal
        open={open}
        onClose={handleRequestClose}
        title={isEdit ? "Edit Resep Pasien" : "Resep Baru"}
        subtitle={
          isEdit
            ? `Perbarui informasi atau batas limit resep ${prescription?.prescription_no || ""}`
            : "Pilih pasien & obat dari indeks, lalu tentukan batas limit tiap obat"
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

          {/* Bagian Pasien (Combobox Indeks Pasien + Registrasi Inline) */}
          <div className="space-y-1.5" ref={patientBoxRef}>
            <div className="flex items-center justify-between gap-2 px-0.5">
              <label className="text-[13px] font-medium text-[#141416] leading-tight">
                Pasien *
              </label>
              {!hasChosenPatient && (
                <button
                  type="button"
                  onClick={() => {
                    setPatientDropdownOpen(false);
                    setNewPatientModalOpen(true);
                  }}
                  className="tap-clean inline-flex items-center gap-1 text-[12px] font-medium text-[#A85010] hover:text-[#E07028] transition-colors cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" strokeWidth={2} />
                  Daftarkan Pasien Baru
                </button>
              )}
            </div>

            {hasChosenPatient ? (
              <div className="rounded-[18px] bg-[#F9F9F9] border border-[#E5E5E5] px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-[#18181A] text-white flex items-center justify-center shrink-0">
                    <User className="w-4 h-4" strokeWidth={1.9} />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[14px] font-semibold text-[#141416] truncate">
                      {selectedPatient ? selectedPatient.name : legacyPatientName}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-mono tabular-nums text-[#5C5C60]">
                      {selectedPatient?.nik || legacyPatientNik ? (
                        <span className="px-2 py-0.5 rounded-full bg-white border border-[#E5E5E5] text-[#141416]">
                          NIK {selectedPatient?.nik || legacyPatientNik}
                        </span>
                      ) : (
                        <span className="font-sans text-[#8E8E93]">
                          Belum terhubung ke indeks pasien
                        </span>
                      )}
                      {selectedPatient?.birth_date && (
                        <span className="text-[#8E8E93]">
                          · {formatDateWIB(selectedPatient.birth_date)}
                        </span>
                      )}
                      {selectedPatient?.phone && (
                        <span className="text-[#8E8E93]">
                          · {selectedPatient.phone}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleChangePatient}
                  className="shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.85} />
                  Ganti
                </Button>
              </div>
            ) : (
              <div className="relative">
                <PillInput
                  leftIcon={Search}
                  value={patientQuery}
                  onFocus={() => setPatientDropdownOpen(true)}
                  onChange={(e) => {
                    setPatientQuery(e.target.value);
                    setPatientDropdownOpen(true);
                    if (error) setError("");
                  }}
                  placeholder="Ketik NIK atau nama pasien..."
                />

                {patientDropdownOpen && (
                  <div
                    role="listbox"
                    aria-label="Daftar indeks pasien"
                    className="absolute left-0 right-0 top-[calc(100%+6px)] z-40 rounded-[20px] bg-white border border-[#E5E5E5] shadow-[0_14px_34px_rgba(0,0,0,0.12)] overflow-hidden"
                  >
                    <div className="max-h-56 overflow-y-auto p-1.5 space-y-0.5">
                      {loadingMaster && patients.length === 0 ? (
                        <div className="px-3 py-3 text-[12.5px] text-[#8E8E93]">
                          Memuat indeks pasien...
                        </div>
                      ) : filteredPatients.length === 0 ? (
                        <div className="px-3 py-3 text-[12.5px] text-[#8E8E93] leading-snug">
                          Pasien dengan kata kunci{" "}
                          <strong className="text-[#141416]">
                            &ldquo;{patientQuery}&rdquo;
                          </strong>{" "}
                          belum terdaftar.
                        </div>
                      ) : (
                        filteredPatients.map((pat) => (
                          <button
                            key={pat.id}
                            type="button"
                            role="option"
                            aria-selected={false}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => handleSelectPatient(pat)}
                            className="tap-clean w-full rounded-[14px] px-3 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#F5F5F5] transition-colors cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-[13.5px] font-semibold text-[#141416] truncate">
                                {pat.name}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-[#8E8E93] font-mono tabular-nums mt-0.5">
                                <span>{pat.nik}</span>
                                {pat.birth_date && (
                                  <span>· {formatDateWIB(pat.birth_date)}</span>
                                )}
                                {pat.phone && <span>· {pat.phone}</span>}
                              </div>
                            </div>
                            <span className="text-[11px] font-medium text-[#5C5C60] bg-[#F1F1F1] px-2.5 py-1 rounded-full shrink-0">
                              Pilih
                            </span>
                          </button>
                        ))
                      )}
                    </div>

                    {/* Inline quick register patient action */}
                    <div className="border-t border-[#EFEFEF] bg-[#F9F9F9] p-1.5">
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setPatientDropdownOpen(false);
                          setNewPatientModalOpen(true);
                        }}
                        className="tap-clean w-full min-h-[44px] md:min-h-[38px] rounded-[14px] px-3 flex items-center gap-2 text-[13px] font-semibold text-[#A85010] hover:bg-[#FFF3EB] transition-colors cursor-pointer"
                      >
                        <UserPlus className="w-4 h-4 shrink-0" strokeWidth={2} />
                        <span className="truncate">
                          + Daftarkan Pasien Baru
                          {patientQuery.trim() ? ` "${patientQuery.trim()}"` : ""}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Identitas Pembeda & Nama Dokter */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <PillInput
              label="Identitas Pembeda (Opsional)"
              info="Otomatis terisi dari tanggal lahir / HP pasien, tetap bisa disesuaikan"
              value={patientIdentifier}
              onChange={(e) => setPatientIdentifier(e.target.value)}
              placeholder="Mis. Lahir 12/03/1990 atau HP •••• 8841"
              inputClassName="font-mono md:text-[13px]"
            />

            <PillInput
              label="Nama Dokter (Opsional)"
              leftIcon={Stethoscope}
              value={doctorName}
              onChange={(e) => setDoctorName(e.target.value)}
              placeholder="Mis. dr. Hendri Wijaya"
            />
          </div>

          {/* No. Resep & Tanggal Kedaluwarsa */}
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
                  Pilih dari indeks untuk melihat stok saat ini, atau ketik nama manual.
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
                        <MedicineComboboxRowInput
                          value={row.medicine_name}
                          medicineId={row.medicine_id}
                          medicines={medicines}
                          onType={(text) =>
                            updateItem(row.key, {
                              medicine_name: text,
                              medicine_id: null,
                            })
                          }
                          onSelect={(med) =>
                            updateItem(row.key, {
                              medicine_id: med.id,
                              medicine_name: med.name,
                              unit: med.unit || row.unit || "Tab",
                            })
                          }
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <SelectInput
                          label="Satuan"
                          value={row.unit}
                          onChange={(e) =>
                            updateItem(row.key, { unit: e.target.value })
                          }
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
                            updateItem(row.key, {
                              initial_limit: e.target.value.replace(/[^0-9]/g, ""),
                            })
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
                        updateItem(row.key, { dosage_notes: e.target.value })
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

      {/* Inline Quick Register Patient Modal (stacked above PrescriptionFormModal) */}
      <PatientFormModal
        open={newPatientModalOpen}
        onClose={() => setNewPatientModalOpen(false)}
        initialQuery={patientQuery}
        overlayClassName="z-[60]"
        onSuccess={handleNewPatientCreated}
      />
    </>
  );
}
