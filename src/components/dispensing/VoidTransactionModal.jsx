import React, { useEffect, useState } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button, Modal, TactileListCard, Textarea } from "../ui";
import { voidDispensingLog } from "../../services";
import { formatTimestampWIB } from "../../utils/platform";

/**
 * VoidTransactionModal — Audit-safe reversal modal requiring reason (>= 5 chars).
 * Restores remaining_limit on the related prescription atomically.
 */
export function VoidTransactionModal({
  open,
  onClose,
  log = null,
  operatorName = "Petugas Apotek",
  onSuccess,
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setReason("");
      setError("");
      setSubmitting(false);
    }
  }, [open, log]);

  if (!log) return null;

  async function handleConfirm(e) {
    e?.preventDefault?.();
    const cleaned = reason.trim();
    if (cleaned.length < 5) {
      setError("Alasan koreksi/void wajib diisi minimal 5 karakter.");
      return;
    }

    setError("");
    setSubmitting(true);
    const res = await voidDispensingLog(log.id, {
      reason: cleaned,
      operator_name: operatorName,
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || "Gagal membatalkan transaksi.");
      return;
    }

    onSuccess?.(res.data);
    onClose?.();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Void / Koreksi Transaksi"
      subtitle="Transaksi tidak dihapus, melainkan ditandai VOID dan limit dikembalikan"
      maxWidth="max-w-lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Batal
          </Button>
          <Button
            variant="danger"
            loading={submitting}
            onClick={handleConfirm}
            className="bg-[#B91C1C] text-white hover:bg-[#991B1B]"
          >
            <RotateCcw className="w-4 h-4" strokeWidth={1.85} />
            Konfirmasi Void &amp; Kembalikan Limit
          </Button>
        </>
      }
    >
      <form onSubmit={handleConfirm} className="space-y-4">
        <div className="rounded-[16px] bg-[#FEECEC] border border-[#B91C1C]/15 px-4 py-3 flex items-start gap-2.5 text-[#B91C1C]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
          <p className="text-[12.5px] leading-relaxed">
            Pastikan koreksi ini benar. Sisa limit obat pada resep{" "}
            <strong className="font-mono">{log.prescription_no || "-"}</strong> akan
            otomatis dikembalikan sesuai jumlah di bawah.
          </p>
        </div>

        {/* Summary of transaction to void */}
        <TactileListCard>
          <div className="px-4 py-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-[#141416] truncate">
                {log.patient_name}
              </div>
              <div className="font-mono text-[11.5px] text-[#8E8E93] tabular-nums mt-0.5">
                {formatTimestampWIB(log.dispensed_at)} · {log.operator_name}
              </div>
            </div>
            {log.patient_identifier && (
              <span className="font-mono text-[11px] bg-[#F1F1F1] text-[#5C5C60] px-2 py-0.5 rounded-full shrink-0">
                {log.patient_identifier}
              </span>
            )}
          </div>

          {(log.items || []).map((it) => (
            <div
              key={it.id}
              className="px-4 py-2.5 flex items-center justify-between gap-3 text-[13px]"
            >
              <span className="text-[#141416] truncate">{it.medicine_name}</span>
              <span className="font-mono font-semibold text-[#166534] tabular-nums whitespace-nowrap">
                +{it.qty_taken} {it.unit} dikembalikan
              </span>
            </div>
          ))}
        </TactileListCard>

        <Textarea
          label="Alasan Koreksi / Void *"
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            if (error) setError("");
          }}
          placeholder="Contoh: Salah input jumlah pengambilan, seharusnya 3 bukan 5"
          helper="Minimal 5 karakter · dicatat permanen dalam log audit"
          error={error}
          textareaClassName="min-h-[88px]"
        />
      </form>
    </Modal>
  );
}
