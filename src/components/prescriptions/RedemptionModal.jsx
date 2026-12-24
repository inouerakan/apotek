import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, RefreshCw, ArrowRight } from "lucide-react";
import {
  Modal,
  Button,
  CopyTag,
  PillInput,
  QuotaBadge,
  SelectInput,
  Stepper,
} from "../ui";
import { PaymentSplitter } from "./PaymentSplitter";
import { getMedicines, createRedemption } from "../../services";
import { formatRupiah, cn } from "../../utils/format";

const SESSION_CHIPS = ["Pagi", "Siang", "Sore"];

/**
 * Operational Modal: "Catat Penebusan Kembali (C1, C2, ...)"
 * Features:
 * - Automatic next copy label (e.g. C4-L001) + optional session note
 * - Lists every remaining prescription item (`remaining_qty > 0`)
 * - Recommends same `generic_group` substitutes at the top of dropdown
 * - Separate `Qty Fisik Ditebus` vs `Potong Kuota Resep` steppers (supports dose conversion)
 * - Single & Split Payment builder via `PaymentSplitter`
 */
export function RedemptionModal({
  open,
  onClose,
  prescription = null,
  availablePrescriptions = [],
  onSuccess,
}) {
  const [medicines, setMedicines] = useState([]);
  const [selectedRxId, setSelectedRxId] = useState("");
  const [sessionNote, setSessionNote] = useState("Sore");
  const [draftRows, setDraftRows] = useState([]);
  const [payments, setPayments] = useState([{ method: "CASH", amount: "0" }]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const activeList = useMemo(() => {
    if (prescription) return [prescription];
    return availablePrescriptions.filter((rx) => rx.status === "ACTIVE");
  }, [prescription, availablePrescriptions]);

  const selectedRx = useMemo(
    () => activeList.find((rx) => rx.id === selectedRxId) || null,
    [activeList, selectedRxId]
  );

  useEffect(() => {
    if (!open) return;
    setError("");
    const hour = new Date().getHours();
    setSessionNote(hour < 12 ? "Pagi" : hour < 15 ? "Siang" : "Sore");
    setSelectedRxId(prescription?.id || activeList[0]?.id || "");

    getMedicines({ status: "ALL" }).then((res) => {
      if (res.ok) setMedicines(res.data);
    });
  }, [open, prescription]);

  useEffect(() => {
    if (!selectedRx || medicines.length === 0) {
      setDraftRows([]);
      return;
    }

    const rows = selectedRx.items
      .filter((item) => item.remaining_qty > 0)
      .map((item) => {
        const defaultMed =
          medicines.find((m) => m.id === item.medicine_id && m.stock > 0) ||
          medicines.find(
            (m) => m.generic_group === item.generic_group && m.stock > 0
          ) ||
          medicines.find((m) => m.id === item.medicine_id) ||
          medicines[0];

        const initQty = Math.min(
          10,
          item.remaining_qty,
          Math.max(1, defaultMed?.stock || 1)
        );
        return {
          prescription_item_id: item.id,
          prescribed_name: item.prescribed_name,
          generic_group: item.generic_group,
          unit: item.unit,
          remaining_qty: item.remaining_qty,
          selected: false,
          dispensed_medicine_id: defaultMed?.id || "",
          dispensed_qty: initQty,
          quota_deducted: Math.min(initQty, item.remaining_qty),
        };
      });

    if (rows.length > 0) rows[0].selected = true;
    setDraftRows(rows);
  }, [selectedRx, medicines]);

  const totalBill = useMemo(() => {
    return draftRows
      .filter((r) => r.selected)
      .reduce((sum, r) => {
        const med = medicines.find((m) => m.id === r.dispensed_medicine_id);
        return sum + (Number(r.dispensed_qty) || 0) * (med?.price_per_unit || 0);
      }, 0);
  }, [draftRows, medicines]);

  useEffect(() => {
    setPayments((prev) => {
      if (prev.length === 1) {
        return [{ ...prev[0], amount: String(totalBill) }];
      }
      return prev;
    });
  }, [totalBill]);

  const nextCopyLabel = selectedRx
    ? `C${selectedRx.redemption_count + 1}-${selectedRx.patient_code}`
    : "-";

  const paymentSum = payments.reduce(
    (sum, p) => sum + (parseInt(p.amount || "0", 10) || 0),
    0
  );
  const paymentBalanced = paymentSum === totalBill && totalBill > 0;

  function updateRow(idx, patch) {
    setDraftRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
    if (error) setError("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (!selectedRx) {
      setError("Pilih resep aktif terlebih dahulu.");
      return;
    }

    const picked = draftRows.filter((r) => r.selected);
    if (picked.length === 0) {
      setError("Pilih minimal 1 item obat yang akan ditebus.");
      return;
    }

    if (!paymentBalanced) {
      setError("Total nominal pembayaran belum sesuai dengan tagihan.");
      return;
    }

    const formattedPayments = payments
      .map((p) => ({ method: p.method, amount: parseInt(p.amount || "0", 10) || 0 }))
      .filter((p) => p.amount > 0);

    setSubmitting(true);
    const res = await createRedemption({
      prescription_id: selectedRx.id,
      session_note: sessionNote.trim(),
      is_consult_only: false,
      consultation_fee: 0,
      total_payment: totalBill,
      payments: formattedPayments,
      items: picked.map((r) => {
        const med = medicines.find((m) => m.id === r.dispensed_medicine_id);
        return {
          prescription_item_id: r.prescription_item_id,
          dispensed_medicine_id: r.dispensed_medicine_id,
          dispensed_qty: Number(r.dispensed_qty) || 0,
          quota_deducted: Number(r.quota_deducted) || 0,
          subtotal: (Number(r.dispensed_qty) || 0) * (med?.price_per_unit || 0),
        };
      }),
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || "Gagal mencatat penebusan obat.");
      return;
    }

    onSuccess?.(
      `Penebusan ${res.data.redemption.visit_label} (${selectedRx.patient_name}) berhasil disimpan.`
    );
    onClose?.();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Catat Penebusan Kembali"
      subtitle={
        selectedRx
          ? `${selectedRx.patient_code} · ${selectedRx.patient_name} — Resep ${selectedRx.consultation_date}`
          : "Pilih resep pasien yang masih memiliki sisa kuota"
      }
      maxWidth="max-w-2xl"
      footer={
        <>
          <div className="mr-auto text-left">
            <div className="text-[11px] text-[#8E8E93]">Total Tagihan</div>
            <div className="font-mono text-[16px] font-semibold text-[#141416] tabular-nums">
              {formatRupiah(totalBill)}
            </div>
          </div>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Batal
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="redemption-modal-form"
            disabled={submitting || !selectedRx || !paymentBalanced}
          >
            {submitting ? "Menyimpan..." : `Simpan ${nextCopyLabel}`}
          </Button>
        </>
      }
    >
      {activeList.length === 0 ? (
        <div className="py-10 text-center text-sm text-[#8E8E93]">
          Tidak ada resep aktif yang masih bersisa saat ini.
        </div>
      ) : (
        <form id="redemption-modal-form" onSubmit={handleSubmit} className="space-y-5">
          {error && (
            <div className="flex items-center gap-2 rounded-[16px] bg-[#FEECEC] text-[#B91C1C] text-[13px] px-4 py-3">
              <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span>{error}</span>
            </div>
          )}

          {/* Select prescription if opened globally */}
          {!prescription && (
            <SelectInput
              label="Pilih Resep Aktif"
              value={selectedRxId}
              onChange={(e) => setSelectedRxId(e.target.value)}
              options={activeList.map((rx) => ({
                value: rx.id,
                label: `${rx.patient_code} — ${rx.patient_name} (Konsul ${rx.consultation_date})`,
              }))}
            />
          )}

          {/* Auto copy label + optional session note */}
          <div className="rounded-[20px] bg-[#F7F7F7] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div>
                <div className="text-[11px] font-medium text-[#8E8E93] uppercase tracking-wider">
                  Label Kunjungan
                </div>
                <div className="mt-1">
                  <CopyTag
                    label={nextCopyLabel}
                    className="text-[14px] px-3.5 py-1 font-semibold"
                  />
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#8E8E93] hidden sm:block" />
            </div>

            <div className="flex-1 sm:max-w-[280px] space-y-1.5">
              <PillInput
                label="Catatan Sesi (Opsional)"
                value={sessionNote}
                onChange={(e) => setSessionNote(e.target.value)}
                placeholder="mis. Sore, Pagi, Titip keluarga..."
                inputClassName="bg-white h-9 text-[13px]"
              />
              <div className="flex gap-1.5 px-0.5">
                {SESSION_CHIPS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSessionNote(s)}
                    className={cn(
                      "px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer",
                      sessionNote === s
                        ? "bg-[#18181A] text-white"
                        : "bg-white text-[#5C5C60] hover:text-[#141416]"
                    )}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Remaining prescription items */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[13px] font-medium text-[#141416]">
                Item Resep Bersisa ({draftRows.length})
              </span>
              <span className="text-[11.5px] text-[#8E8E93]">
                Centang item yang ditebus hari ini
              </span>
            </div>

            {draftRows.map((row, idx) => {
              const med = medicines.find((m) => m.id === row.dispensed_medicine_id);
              const groupMatches = medicines.filter(
                (m) => m.generic_group && m.generic_group === row.generic_group
              );
              const otherMeds = medicines.filter(
                (m) => !m.generic_group || m.generic_group !== row.generic_group
              );
              const isSubstitution =
                med &&
                `${med.name} ${med.strength}`.toLowerCase() !==
                  row.prescribed_name.toLowerCase();
              const remainingAfter = Math.max(0, row.remaining_qty - (row.quota_deducted || 0));
              const outOfStock = (med?.stock || 0) <= 0;

              return (
                <div
                  key={row.prescription_item_id}
                  className={cn(
                    "rounded-[20px] border p-4 transition-colors",
                    row.selected
                      ? "bg-white border-[#18181A]/20 shadow-[0_2px_8px_rgba(0,0,0,0.03)]"
                      : "bg-[#F9F9F9] border-[#EFEFEF]"
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) => updateRow(idx, { selected: e.target.checked })}
                        className="w-4 h-4 accent-[#18181A] cursor-pointer"
                      />
                      <div>
                        <div className="text-[14px] font-medium text-[#141416]">
                          {row.prescribed_name}
                        </div>
                        <div className="text-[11.5px] text-[#8E8E93]">
                          Grup zat aktif: {row.generic_group || "Umum"}
                        </div>
                      </div>
                    </label>
                    <QuotaBadge>
                      Sisa {row.remaining_qty} {row.unit}
                    </QuotaBadge>
                  </div>

                  {row.selected && (
                    <div className="mt-3.5 pt-3.5 border-t border-[#EFEFEF] space-y-3">
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between text-[12px]">
                          <span className="text-[#5C5C60] font-medium">
                            Obat Fisik dari Master Stok
                          </span>
                          {isSubstitution && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#A85010] bg-[#FFF3EB] px-2 py-0.5 rounded-full">
                              <RefreshCw className="w-3 h-3" strokeWidth={2} />
                              Substitusi Merek/Dosis
                            </span>
                          )}
                        </div>
                        <SelectInput
                          value={row.dispensed_medicine_id}
                          onChange={(e) => {
                            const nextMed = medicines.find((m) => m.id === e.target.value);
                            const safeQty = Math.min(
                              row.dispensed_qty,
                              Math.max(1, nextMed?.stock || 1)
                            );
                            updateRow(idx, {
                              dispensed_medicine_id: e.target.value,
                              dispensed_qty: safeQty,
                            });
                          }}
                          selectClassName="h-10 text-[13px]"
                        >
                          {groupMatches.length > 0 && (
                            <optgroup label={`Rekomendasi Setara (${row.generic_group})`}>
                              {groupMatches.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name} {m.strength} — Stok {m.stock} {m.unit} ({formatRupiah(m.price_per_unit)})
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {otherMeds.length > 0 && (
                            <optgroup label="Stok Obat Lainnya">
                              {otherMeds.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name} {m.strength} — Stok {m.stock} {m.unit} ({formatRupiah(m.price_per_unit)})
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </SelectInput>
                        {outOfStock && (
                          <div className="text-[11.5px] text-[#B91C1C] px-1">
                            Stok fisik obat ini sedang kosong (0). Pilih substitusi lain yang tersedia.
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-end justify-between gap-4">
                        <div className="flex items-end gap-4 flex-wrap">
                          <div className="flex flex-col gap-1">
                            <span className="text-[11.5px] text-[#8E8E93]">
                              Qty Fisik Ditebus
                            </span>
                            <Stepper
                              value={row.dispensed_qty}
                              min={1}
                              max={Math.max(1, med?.stock || 1)}
                              onChange={(val) =>
                                updateRow(idx, {
                                  dispensed_qty: val,
                                  quota_deducted: Math.min(val, row.remaining_qty),
                                })
                              }
                            />
                          </div>

                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11.5px] text-[#8E8E93]">
                                Potong Kuota Resep
                              </span>
                              {isSubstitution && row.dispensed_qty >= 2 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateRow(idx, {
                                      quota_deducted: Math.min(
                                        row.remaining_qty,
                                        Math.max(1, Math.round(row.dispensed_qty / 2))
                                      ),
                                    })
                                  }
                                  className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded-full bg-[#FFF3EB] text-[#A85010] hover:bg-[#FFE6D5] cursor-pointer"
                                  title="Konversi dosis setengah (mis. 0.5mg x 20 → potong 10)"
                                >
                                  ½×
                                </button>
                              )}
                            </div>
                            <Stepper
                              value={row.quota_deducted}
                              min={1}
                              max={row.remaining_qty}
                              onChange={(val) => updateRow(idx, { quota_deducted: val })}
                            />
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="text-[11px] text-[#8E8E93]">
                            Sisa sesudah:{" "}
                            <span className="font-mono font-medium text-[#141416] tabular-nums">
                              {remainingAfter}
                            </span>
                          </div>
                          <div className="font-mono text-[14px] font-semibold text-[#141416] tabular-nums mt-0.5">
                            {formatRupiah((row.dispensed_qty || 0) * (med?.price_per_unit || 0))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Payment Splitter */}
          <PaymentSplitter
            totalBill={totalBill}
            payments={payments}
            onChange={setPayments}
            label="Pembayaran (Single / Split Payment)"
          />
        </form>
      )}
    </Modal>
  );
}
