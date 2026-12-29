import React, { useCallback, useEffect, useState } from "react";
import { Lock, Plus, Trash2, UserPlus } from "lucide-react";
import { useCan, useForm, useQuery, useSession } from "../../hooks/useApp";
import { createPrescription, getPatient, listMedicines, listUnits, suggestDosage, updatePrescription } from "../../services";
import { getWibTodayISO, monthPeriodEnd } from "../../utils/dates";
import { cn, formatQty, toQtyInput } from "../../utils/format";
import { notify } from "../../utils/notify";
import { DoctorPicker, FormModal, MedicinePicker, Notice, PatientPicker } from "../common";
import { PatientFormModal } from "../patients/PatientFormModal";
import { Button, Combobox, DateField, PillInput, QtyInput, SegmentedControl, Textarea } from "../ui";

let nextKey = 0;
const emptyItem = () => ({ key: ++nextKey, id: null, medicine: null, name: "", unit: "", quantity: "", dosage: "", notes: "", dispensed: 0 });
const itemOf = (item) => ({
  key: ++nextKey,
  id: item.id ?? null,
  medicine: item.medicine_id
    ? { id: item.medicine_id, name: item.medicine_name, unit: item.unit, unit_precision: item.unit_precision ?? undefined }
    : null,
  name: item.medicine_id ? "" : item.medicine_name,
  unit: item.unit,
  quantity: toQtyInput(item.quantity_prescribed),
  dosage: item.dosage_instruction ?? "",
  notes: item.notes ?? "",
  dispensed: item.quantity_dispensed ?? 0,
});

const searchMedicines = (search) => listMedicines({ search, pageSize: 8 });
const searchDosage = async (text) => {
  const result = await suggestDosage(text);
  return result.ok ? { ...result, data: result.data.map((row) => ({ ...row, id: row.instruction_text })) } : result;
};

/**
 * Resep baru, ubah resep (`prescription`), atau lanjutan bulanan (`continuation` dari getContinuation).
 * Aplikasi hanya mencatat tulisan dokter: aturan pakai berupa teks bebas, dan saran berasal dari resep sebelumnya.
 */
export function PrescriptionFormModal({ prescription = null, continuation = null, patientId = null, onClose, onSaved }) {
  const allow = useCan();
  const { user } = useSession();
  const canChooseDoctor = allow("prescriptions.update.any");
  const source = prescription ?? continuation;
  const today = getWibTodayISO();
  const units = useQuery(listUnits);
  const [addingPatient, setAddingPatient] = useState(null);
  const form = useForm({
    patient: prescription
      ? { id: prescription.patient_id, name: prescription.patient_name, medical_record_no: prescription.medical_record_no }
      : null,
    doctor: null,
    prescriptionDate: prescription?.prescription_date ?? today,
    validUntil: prescription?.valid_until ?? "",
    repeatSchedule: source?.repeat_schedule ?? "ONCE",
    periodStart: source?.period_start ?? today,
    periodEnd: source?.period_end ?? monthPeriodEnd(today),
    notes: prescription?.notes ?? "",
    reason: "",
    items: source ? source.items.map(itemOf) : [emptyItem()],
  });
  const { values, set, setValues, error } = form;
  const { items } = values;
  const fields = error?.details?.fields ?? {};
  const isMonthly = values.repeatSchedule === "MONTHLY";
  const isDraft = prescription?.status === "DRAFT";
  const wasDispensed = items.some((item) => item.dispensed > 0);
  const needsReason = wasDispensed || Boolean(fields.reason) || values.reason !== "";

  // Pasien dari tautan "Buat resep" atau dari resep yang dilanjutkan.
  const startingPatientId = continuation?.patient_id ?? patientId;
  const loadPatient = useCallback(() => getPatient(startingPatientId), [startingPatientId]);
  const startingPatient = useQuery(startingPatientId ? loadPatient : null).data;
  useEffect(() => {
    if (startingPatient) set("patient", startingPatient);
  }, [startingPatient, set]);

  const setItem = useCallback(
    (key, patch) => setValues((current) => ({ ...current, items: current.items.map((item) => (item.key === key ? { ...item, ...patch } : item)) })),
    [setValues]
  );

  async function save(status) {
    const result = await form.submit((current) => {
      const monthly = current.repeatSchedule === "MONTHLY";
      const body = {
        patientId: current.patient.id,
        prescriptionDate: current.prescriptionDate,
        validUntil: current.validUntil,
        repeatSchedule: current.repeatSchedule,
        periodStart: monthly ? current.periodStart : null,
        periodEnd: monthly ? current.periodEnd : null,
        notes: current.notes,
        items: current.items.map((item) => ({
          ...(item.id ? { id: item.id } : {}),
          ...(item.medicine ? { medicineId: item.medicine.id } : { medicineId: null, medicineName: item.name, unit: item.unit }),
          quantityPrescribed: item.quantity.replace(",", "."),
          dosageInstruction: item.dosage,
          notes: item.notes,
        })),
      };
      if (prescription) {
        return updatePrescription(prescription.id, {
          ...body,
          expectedVersion: prescription.version,
          ...(isDraft && status === "ACTIVE" ? { status } : {}),
          ...(current.reason ? { reason: current.reason } : {}),
        });
      }
      return createPrescription({
        ...body,
        status,
        ...(canChooseDoctor ? { doctorId: current.doctor?.id } : {}),
        ...(continuation ? { parentPrescriptionId: continuation.parent_prescription_id } : {}),
      });
    });
    if (!result?.ok) return;
    const { prescription_no: number } = result.data;
    notify(status === "DRAFT" ? `Draf ${number} disimpan.` : prescription && !isDraft ? `Resep ${number} diperbarui.` : `Resep ${number} disimpan.`);
    onSaved(result.data);
    onClose();
  }

  const title = continuation ? "Resep bulan berikutnya" : isDraft ? "Lanjutkan draf resep" : prescription ? "Ubah resep" : "Resep baru";
  return (
    <>
      <FormModal
        open
        onClose={onClose}
        title={title}
        subtitle={prescription?.prescription_no}
        submitLabel={prescription && !isDraft ? "Simpan perubahan" : "Simpan resep"}
        secondary={!prescription || isDraft ? { label: "Simpan sebagai draf", onSubmit: () => save("DRAFT") } : undefined}
        onSubmit={() => save("ACTIVE")}
        pending={form.pending}
        error={error}
        maxWidth="max-w-3xl"
      >
        {continuation && (
          <Notice tone={continuation.already_continued ? "warning" : "muted"}>
            {continuation.already_continued
              ? "Resep untuk periode sesudahnya sudah pernah dibuat. Pastikan ini bukan resep ganda."
              : "Obat dan aturan pakai disalin dari resep sebelumnya. Periksa dan ubah seperlunya sebelum disimpan."}
          </Notice>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <PatientPicker
            label="Pasien"
            value={values.patient}
            onSelect={(patient) => set("patient", patient)}
            requireSelection
            disabled={wasDispensed || Boolean(continuation)}
            helper={wasDispensed ? "Tidak bisa diganti karena obatnya sudah diserahkan." : undefined}
            error={fields.patientId}
            footer={
              allow("patients.create")
                ? ({ text, close }) => (
                    <Button
                      variant="ghost"
                      size="sm"
                      write
                      className="w-full justify-start"
                      onClick={() => {
                        close();
                        setAddingPatient(text);
                      }}
                    >
                      <UserPlus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                      {text ? `Daftarkan pasien baru "${text}"` : "Daftarkan pasien baru"}
                    </Button>
                  )
                : undefined
            }
          />
          {canChooseDoctor && !prescription ? (
            <DoctorPicker label="Dokter penulis" value={values.doctor} onSelect={(doctor) => set("doctor", doctor)} requireSelection error={fields.doctorId} />
          ) : (
            <PillInput label="Dokter penulis" readOnly value={prescription?.doctor_name ?? user.display_name} />
          )}
          <DateField
            label="Tanggal resep"
            helper="Tanggal yang tertulis di resep. Waktu pencatatan disimpan otomatis."
            required
            max={today}
            value={values.prescriptionDate}
            onChange={(value) => set("prescriptionDate", value)}
            error={fields.prescriptionDate}
          />
          <DateField
            label="Berlaku sampai (boleh kosong)"
            helper="Setelah tanggal ini obat tidak bisa diserahkan lagi."
            align="right"
            min={values.prescriptionDate || undefined}
            value={values.validUntil}
            onChange={(value) => set("validUntil", value)}
            error={fields.validUntil}
          />
        </div>

        <fieldset className="rounded-[20px] bg-[#F9F9F9] border border-[#EFEFEF] p-4 space-y-3.5">
          <legend className="sr-only">Jadwal resep</legend>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[13px] font-medium">Jadwal</span>
            <SegmentedControl
              label="Jadwal"
              value={values.repeatSchedule}
              onChange={(value) => set("repeatSchedule", value)}
              options={[
                { value: "ONCE", label: "Sekali" },
                { value: "MONTHLY", label: "Bulanan" },
              ]}
              onCanvas
            />
          </div>
          {isMonthly && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <DateField
                  label="Awal periode"
                  required
                  value={values.periodStart}
                  onChange={(value) => setValues((current) => ({ ...current, periodStart: value, periodEnd: value ? monthPeriodEnd(value) : current.periodEnd }))}
                  error={fields.periodStart}
                />
                <DateField
                  label="Akhir periode"
                  required
                  align="right"
                  min={values.periodStart || undefined}
                  value={values.periodEnd}
                  onChange={(value) => set("periodEnd", value)}
                  error={fields.periodEnd}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12.5px] text-[#5C5C60] max-w-md">
                  Obat masih bisa diambil setelah periode berakhir, kecuali resepnya diberi batas berlaku.
                </p>
                {values.periodEnd && values.validUntil !== values.periodEnd && (
                  <Button variant="soft" size="sm" onClick={() => set("validUntil", values.periodEnd)}>
                    Batasi sampai akhir periode
                  </Button>
                )}
              </div>
            </>
          )}
        </fieldset>

        <div className="space-y-3">
          <h3 className="text-[14px] font-semibold text-[#141416]">Obat</h3>
          <ol className="space-y-2.5">
            {items.map((item, index) => (
              <ItemRow
                key={item.key}
                item={item}
                number={index + 1}
                units={units.data ?? []}
                errorOf={(name) => fields[`items.${index}.${name}`]}
                onChange={(patch) => setItem(item.key, patch)}
                onRemove={items.length > 1 && !item.dispensed ? () => set("items", items.filter((row) => row !== item)) : null}
              />
            ))}
          </ol>
          <Button variant="soft" size="sm" onClick={() => set("items", [...items, emptyItem()])}>
            <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
            Tambah obat
          </Button>
        </div>

        <Textarea
          label="Catatan resep (boleh kosong)"
          maxLength={1000}
          textareaClassName="min-h-[72px]"
          {...form.field("notes")}
        />
        {needsReason && (
          <Textarea
            label="Alasan perubahan"
            helper="Wajib diisi karena obat resep ini sudah pernah diserahkan."
            required
            maxLength={500}
            textareaClassName="min-h-[72px]"
            {...form.field("reason")}
          />
        )}
      </FormModal>
      {addingPatient !== null && (
        <PatientFormModal
          initialName={addingPatient}
          overlayClassName="z-[60]"
          onClose={() => setAddingPatient(null)}
          onSaved={(patient) => set("patient", patient)}
        />
      )}
    </>
  );
}

function ItemRow({ item, number, units, errorOf, onChange, onRemove }) {
  const { medicine } = item;
  const listId = `satuan-${item.key}`;
  const locked = item.dispensed > 0;
  return (
    <li className="rounded-[20px] bg-[#F9F9F9] border border-[#EFEFEF] p-3.5 md:p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 min-h-8">
        <span className="font-mono text-[12px] font-medium text-[#5C5C60]">
          Obat {number}
          {locked && (
            <span className="ml-2 text-[#A85010] inline-flex items-center gap-1 font-sans">
              <Lock className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
              Sudah diserahkan {formatQty(item.dispensed, item.unit)}
            </span>
          )}
        </span>
        {onRemove && (
          <Button variant="icon-sm" className="bg-transparent text-[#5C5C60] hover:text-[#B91C1C] hover:bg-[#FEECEC]" aria-label={`Hapus obat ${number}`} onClick={onRemove}>
            <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-12 gap-3 items-start">
        <MedicinePicker
          label="Nama obat"
          required
          maxLength={160}
          placeholder="Cari di master atau ketik sendiri"
          search={searchMedicines}
          value={medicine}
          onSelect={(value) => onChange(value ? { medicine: value, name: "", unit: value.unit } : { medicine: null })}
          text={item.name}
          onText={(name) => onChange({ name })}
          disabled={locked}
          emptyText="Belum ada di master. Nama yang diketik tetap bisa dipakai."
          error={errorOf("medicineName")}
          className="col-span-2 sm:col-span-6"
          inputClassName="bg-white"
        />
        <QtyInput
          label="Jumlah"
          required
          precision={medicine?.unit_precision ?? 3}
          value={item.quantity}
          onChange={(quantity) => onChange({ quantity })}
          error={errorOf("quantityPrescribed")}
          className="sm:col-span-3"
          inputClassName="bg-white"
        />
        {medicine ? (
          <PillInput label="Satuan" readOnly value={medicine.unit} className="sm:col-span-3" />
        ) : (
          <>
            <PillInput
              label="Satuan"
              required
              maxLength={20}
              list={listId}
              placeholder="Tab, mL"
              value={item.unit}
              onChange={(event) => onChange({ unit: event.target.value })}
              disabled={locked}
              error={errorOf("unit")}
              className="sm:col-span-3"
              inputClassName="bg-white"
            />
            <datalist id={listId}>
              {units.map((unit) => (
                <option key={unit.id} value={unit.code}>
                  {unit.name}
                </option>
              ))}
            </datalist>
          </>
        )}
      </div>

      <p className={cn("text-[12.5px] px-1", medicine?.stock_qty === 0 ? "text-[#A85010]" : "text-[#5C5C60]")}>
        {medicine
          ? "stock_qty" in medicine
            ? medicine.stock_qty > 0
              ? `Stok ${formatQty(medicine.stock_qty, medicine.unit)}`
              : "Stok habis. Resep tetap bisa ditulis."
            : "Terhubung ke master obat."
          : item.name.trim()
          ? "Obat ditulis manual. Petugas apotek mencocokkannya dengan master sebelum diserahkan."
          : "Pilih dari daftar, atau ketik nama obat yang belum ada di master."}
      </p>

      <Combobox
        label="Aturan pakai"
        placeholder="Contoh: 3 x 1 tablet sesudah makan"
        maxLength={300}
        search={searchDosage}
        getLabel={(row) => row.instruction_text}
        renderOption={(row) => (
          <span className="flex items-baseline justify-between gap-3">
            <span>{row.instruction_text}</span>
            {row.is_own && <span className="text-[12px] text-[#5C5C60] shrink-0">Pernah dipakai</span>}
          </span>
        )}
        text={item.dosage}
        onText={(dosage) => onChange({ dosage })}
        onSelect={(row) => row && onChange({ dosage: row.instruction_text })}
        emptyText="Belum ada tulisan yang mirip. Teks yang diketik tetap disimpan."
        error={errorOf("dosageInstruction")}
        inputClassName="bg-white"
      />
      <PillInput
        label="Catatan obat (boleh kosong)"
        maxLength={300}
        value={item.notes}
        onChange={(event) => onChange({ notes: event.target.value })}
        inputClassName="bg-white"
      />
    </li>
  );
}
