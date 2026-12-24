import React, { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, Stethoscope, Pill } from "lucide-react";
import {
  Modal,
  Button,
  DatePickerField,
  PillInput,
  SelectInput,
  SegmentedControl,
  Stepper,
  Textarea,
} from "../ui";
import { PaymentSplitter } from "./PaymentSplitter";
import {
  getPatients,
  getMedicines,
  createPrescription,
  createRedemption,
} from "../../services";
import { formatRupiah, toISODate } from "../../utils/format";

/**
 * Full "Konsultasi & Resep Baru" operational modal.
 * Supports:
 * - Patient selection (or locked when opened from Patient profile)
 * - MinimalCalendar date picker (from 03-components-tactile.png)
 * - Multi-item prescription quotas with Stepper
 * - Mode: "RESEP" (simpan resep saja), "CONSULT_ONLY" (Hanya Konsul), or "REDEEM_NOW" (langsung tebus Awal + bayar)
 */
export function ConsultationModal({
  open,
  onClose,
  preselectedPatient = null,
  onSuccess,
}) {
  const [patients, setPatients] = useState([]);
  const [medicines, setMedicines] = useState([]);
  const [patientId, setPatientId] = useState("");
  const [consultationDate, setConsultationDate] = useState(toISODate(new Date()));
  const [consultationFee, setConsultationFee] = useState("50000");
  const [doctorNotes, setDoctorNotes] = useState("");
  const [mode, setMode] = useState("RESEP"); // "RESEP" | "REDEEM_NOW" | "CONSULT_ONLY"
  const [rxItems, setRxItems] = useState([]);
  const [payments, setPayments] = useState([{ method: "CASH", amount: "50000" }]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    setConsultationDate(toISODate(new Date()));
    setConsultationFee("50000");
    setDoctorNotes("");
    setMode("RESEP");

    Promise.all([getPatients(), getMedicines({ status: "ALL" })]).then(
      ([pRes, mRes]) => {
        if (pRes.ok) {
          setPatients(pRes.data);
          setPatientId(preselectedPatient?.id || pRes.data[0]?.id || "");
        }
        if (mRes.ok) {
          setMedicines(mRes.data);
          const first = mRes.data.find((m) => m.stock > 0) || mRes.data[0];
          if (first) {
            setRxItems([
              {
                key: `row-${Date.now()}`,
                medicine_id: first.id,
                prescribed_name: `${first.name} ${first.strength}`,
                generic_group: first.generic_group,
                unit: first.unit,
                prescribed_qty: 30,
                initial_redeem_qty: 10,
              },
            ]);
          }
        }
      }
    );
  }, [open, preselectedPatient]);

  const totalBill = useMemo(() => {
    const fee = Math.max(0, parseInt(consultationFee || "0", 10) || 0);
    if (mode === "CONSULT_ONLY") return fee;
    if (mode === "RESEP") return 0;
    const medSum = rxItems.reduce((sum, row) => {
      const med = medicines.find((m) => m.id === row.medicine_id);
      const qty = Math.min(row.initial_redeem_qty || 0, row.prescribed_qty || 0);
      return sum + qty * (med?.price_per_unit || 0);
    }, 0);
    return fee + medSum;
  }, [mode, consultationFee, rxItems, medicines]);

  // Keep single-method payment amount synced when total changes
  useEffect(() => {
    setPayments((prev) => {
      if (prev.length === 1) {
        return [{ ...prev[0], amount: String(totalBill) }];
      }
      return prev;
    });
  }, [totalBill]);

  const paymentSum = payments.reduce(
    (s, p) => s + (parseInt(p.amount || "0", 10) || 0),
    0
  );
  const needsPayment = mode === "CONSULT_ONLY" || mode === "REDEEM_NOW";
  const paymentBalanced = !needsPayment || paymentSum === totalBill;

  function addItemRow() {
    const first = medicines.find((m) => m.stock > 0) || medicines[0];
    if (!first) return;
    setRxItems((prev) => [
      ...prev,
      {
        key: `row-${Date.now()}-${Math.random()}`,
        medicine_id: first.id,
        prescribed_name: `${first.name} ${first.strength}`,
        generic_group: first.generic_group,
        unit: first.unit,
        prescribed_qty: 30,
        initial_redeem_qty: Math.min(10, first.stock || 10),
      },
    ]);
  }

  function updateItem(idx, patch) {
    setRxItems((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
    if (error) setError("");
  }

  function removeItem(idx) {
    setRxItems((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    const activePatientId = preselectedPatient?.id || patientId;
    if (!activePatientId) {
      setError("Pilih pasien terlebih dahulu.");
      return;
    }

    const fee = Math.max(0, parseInt(consultationFee || "0", 10) || 0);
    if (mode !== "CONSULT_ONLY" && rxItems.length === 0) {
      setError("Tambahkan minimal 1 item obat resep atau pilih opsi Hanya Konsul.");
      return;
    }
    if (needsPayment && !paymentBalanced) {
      setError("Total pembayaran split belum sesuai dengan total tagihan.");
      return;
    }

    setSubmitting(true);
    const rxRes = await createPrescription({
      patient_id: activePatientId,
      consultation_date: consultationDate,
      consultation_fee: fee,
      doctor_notes: doctorNotes.trim(),
      is_consult_only: mode === "CONSULT_ONLY",
      items:
        mode === "CONSULT_ONLY"
          ? []
          : rxItems.map((it) => ({
              medicine_id: it.medicine_id,
              prescribed_name: it.prescribed_name,
              generic_group: it.generic_group,
              unit: it.unit,
              prescribed_qty: it.prescribed_qty,
            })),
    });

    if (!rxRes.ok) {
      setSubmitting(false);
      setError(rxRes.error || "Gagal menyimpan resep induk.");
      return;
    }

    const formattedPayments = payments
      .map((p) => ({ method: p.method, amount: parseInt(p.amount || "0", 10) || 0 }))
      .filter((p) => p.amount > 0);

    if (mode === "CONSULT_ONLY" && fee > 0) {
      const redRes = await createRedemption({
        prescription_id: rxRes.data.id,
        is_consult_only: true,
        consultation_fee: fee,
        total_payment: fee,
        session_note: "Konsul",
        redeemed_at: `${consultationDate}T${new Date().toTimeString().slice(0, 8)}`,
        payments: formattedPayments,
        items: [],
      });
      if (!redRes.ok) {
        setSubmitting(false);
        setError(redRes.error || "Resep tersimpan, tetapi gagal mencatat biaya konsul.");
        return;
      }
    } else if (mode === "REDEEM_NOW") {
      const itemsToRedeem = rxRes.data.items
        .map((savedItem, idx) => {
          const draft = rxItems[idx];
          const qty = Number(draft?.initial_redeem_qty) || 0;
          const med = medicines.find((m) => m.id === draft?.medicine_id);
          if (qty <= 0 || !med) return null;
          return {
            prescription_item_id: savedItem.id,
            dispensed_medicine_id: med.id,
            dispensed_qty: qty,
            quota_deducted: qty,
            subtotal: qty * med.price_per_unit,
          };
        })
        .filter(Boolean);

      if (itemsToRedeem.length === 0) {
        setSubmitting(false);
        setError("Atur minimal 1 qty tebus awal > 0 atau pilih mode Simpan Resep Saja.");
        return;
      }

      const redRes = await createRedemption({
        prescription_id: rxRes.data.id,
        is_initial: true,
        is_consult_only: false,
        consultation_fee: fee,
        total_payment: totalBill,
        session_note: "Awal",
        redeemed_at: `${consultationDate}T${new Date().toTimeString().slice(0, 8)}`,
        payments: formattedPayments,
        items: itemsToRedeem,
      });

      if (!redRes.ok) {
        setSubmitting(false);
        setError(redRes.error || "Resep tersimpan, tetapi gagal mencatat penebusan awal.");
        return;
      }
    }

    setSubmitting(false);
    const successMsg =
      mode === "CONSULT_ONLY"
        ? "Kunjungan Hanya Konsul berhasil dicatat."
        : mode === "REDEEM_NOW"
        ? "Resep baru & penebusan Awal berhasil disimpan."
        : "Resep induk baru berhasil ditambahkan.";
    onSuccess?.(successMsg);
    onClose?.();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Konsultasi & Resep Baru"
      subtitle={
        preselectedPatient
          ? `${preselectedPatient.patient_code} · ${preselectedPatient.name}`
          : "Catat konsultasi dokter, kuota obat resep, atau penebusan hari pertama"
      }
      maxWidth="max-w-2xl"
      footer={
        <>
          {needsPayment && (
            <div className="mr-auto text-left">
              <div className="text-[11px] text-[#8E8E93]">Total Tagihan</div>
              <div className="font-mono text-[16px] font-semibold text-[#141416] tabular-nums">
                {formatRupiah(totalBill)}
              </div>
            </div>
          )}
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Batal
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="consultation-modal-form"
            disabled={submitting || !paymentBalanced}
          >
            {submitting
              ? "Menyimpan..."
              : mode === "CONSULT_ONLY"
              ? "Simpan Hanya Konsul"
              : mode === "REDEEM_NOW"
              ? "Simpan & Tebus Awal"
              : "Simpan Resep Induk"}
          </Button>
        </>
      }
    >
      <form id="consultation-modal-form" onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div className="rounded-[16px] bg-[#FEECEC] text-[#B91C1C] text-[13px] px-4 py-3">
            {error}
          </div>
        )}

        {/* Patient Picker (hidden/locked if preselected) */}
        {!preselectedPatient && (
          <SelectInput
            label="Pilih Pasien *"
            value={patientId}
            onChange={(e) => setPatientId(e.target.value)}
            options={patients.map((p) => ({
              value: p.id,
              label: `${p.patient_code} — ${p.name}`,
            }))}
          />
        )}

        {/* Date Picker (MinimalCalendar) & Consultation Fee */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <DatePickerField
            label="Tanggal Konsultasi"
            value={consultationDate}
            onChange={setConsultationDate}
          />
          <PillInput
            label="Biaya Konsultasi (Rp)"
            type="number"
            min={0}
            step={5000}
            value={consultationFee}
            onChange={(e) => setConsultationFee(e.target.value)}
            inputClassName="font-mono tabular-nums"
          />
        </div>

        {/* Mode Segmented Control */}
        <div className="space-y-2">
          <span className="text-[13px] font-medium text-[#141416] px-0.5">
            Tindak Lanjut Hari Ini
          </span>
          <div>
            <SegmentedControl
              value={mode}
              onChange={(val) => {
                setMode(val);
                setError("");
              }}
              options={[
                { value: "RESEP", label: "Simpan Resep Saja" },
                { value: "REDEEM_NOW", label: "Langsung Tebus Awal" },
                { value: "CONSULT_ONLY", label: "Hanya Konsul" },
              ]}
              className="flex-wrap"
            />
          </div>
        </div>

        {mode === "CONSULT_ONLY" ? (
          <div className="rounded-[20px] bg-[#F7F7F7] px-4 py-3.5 flex items-center gap-3 text-[13px] text-[#5C5C60]">
            <Stethoscope className="w-5 h-5 text-[#E07028] shrink-0" strokeWidth={1.75} />
            <span>
              Hanya mencatat transaksi biaya konsultasi dokter tanpa item obat yang
              ditebus hari ini.
            </span>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[13px] font-medium text-[#141416] inline-flex items-center gap-1.5">
                <Pill className="w-4 h-4 text-[#E07028]" strokeWidth={1.75} />
                Daftar Obat &amp; Kuota Resep
              </span>
              <Button variant="soft" size="sm" onClick={addItemRow}>
                <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                Tambah Obat
              </Button>
            </div>

            <div className="space-y-2.5">
              {rxItems.map((row, idx) => {
                const med = medicines.find((m) => m.id === row.medicine_id);
                return (
                  <div
                    key={row.key}
                    className="bg-[#F9F9F9] border border-[#EFEFEF] rounded-[20px] p-3.5 space-y-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="flex-1 min-w-0">
                        <SelectInput
                          value={row.medicine_id}
                          onChange={(e) => {
                            const nextMed = medicines.find((m) => m.id === e.target.value);
                            if (nextMed) {
                              updateItem(idx, {
                                medicine_id: nextMed.id,
                                prescribed_name: `${nextMed.name} ${nextMed.strength}`,
                                generic_group: nextMed.generic_group,
                                unit: nextMed.unit,
                                initial_redeem_qty: Math.min(
                                  row.initial_redeem_qty,
                                  row.prescribed_qty,
                                  nextMed.stock || 0
                                ),
                              });
                            }
                          }}
                          options={medicines.map((m) => ({
                            value: m.id,
                            label: `${m.name} ${m.strength} — Stok ${m.stock} ${m.unit} (${formatRupiah(m.price_per_unit)})`,
                          }))}
                          selectClassName="bg-white h-10 text-[13px]"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(idx)}
                        disabled={rxItems.length <= 1}
                        className="w-9 h-9 rounded-full text-[#8E8E93] hover:text-[#B91C1C] hover:bg-[#FEECEC] flex items-center justify-center transition disabled:opacity-30 shrink-0 cursor-pointer"
                        aria-label="Hapus item"
                      >
                        <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                      <div className="flex items-center gap-4 flex-wrap">
                        <div className="flex flex-col gap-1">
                          <span className="text-[11px] text-[#8E8E93]">
                            Kuota Total ({row.unit})
                          </span>
                          <Stepper
                            value={row.prescribed_qty}
                            min={1}
                            max={999}
                            onChange={(val) =>
                              updateItem(idx, {
                                prescribed_qty: val,
                                initial_redeem_qty: Math.min(row.initial_redeem_qty, val),
                              })
                            }
                            className="bg-white border border-[#EFEFEF]"
                          />
                        </div>

                        {mode === "REDEEM_NOW" && (
                          <div className="flex flex-col gap-1">
                            <span className="text-[11px] text-[#A85010] font-medium">
                              Tebus Awal Hari Ini
                            </span>
                            <Stepper
                              value={row.initial_redeem_qty}
                              min={0}
                              max={Math.min(row.prescribed_qty, med?.stock || 0)}
                              onChange={(val) =>
                                updateItem(idx, { initial_redeem_qty: val })
                              }
                              className="bg-white border border-[#E07028]/30"
                            />
                          </div>
                        )}
                      </div>

                      {mode === "REDEEM_NOW" && (
                        <div className="text-right">
                          <div className="text-[11px] text-[#8E8E93]">Subtotal Awal</div>
                          <div className="font-mono text-[13.5px] font-semibold text-[#141416] tabular-nums">
                            {formatRupiah(
                              (row.initial_redeem_qty || 0) * (med?.price_per_unit || 0)
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {needsPayment && (
          <PaymentSplitter
            totalBill={totalBill}
            payments={payments}
            onChange={setPayments}
            label="Pembayaran Hari Ini (Single / Split)"
          />
        )}

        <Textarea
          label="Catatan Dokter"
          placeholder="mis. Tebus bertahap sesuai kebutuhan kontrol..."
          value={doctorNotes}
          onChange={(e) => setDoctorNotes(e.target.value)}
          textareaClassName="min-h-[72px]"
        />
      </form>
    </Modal>
  );
}
