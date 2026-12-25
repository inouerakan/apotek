import React from "react";
import { CheckCircle2, Copy, Printer } from "lucide-react";
import {
  Button,
  Modal,
  PrescriptionStatusBadge,
  TactileListCard,
} from "../ui";
import {
  copyTextToClipboard,
  formatTimestampWIB,
  printCompactReceipt,
} from "../../utils/platform";

function buildReceiptText(log, prescription) {
  const lines = [
    "BUKTI PENGAMBILAN OBAT — APOTEK",
    `Waktu: ${formatTimestampWIB(log.dispensed_at)}`,
    `Pasien: ${log.patient_name}${log.patient_identifier ? ` (${log.patient_identifier})` : ""}`,
    `No. Resep: ${log.prescription_no || "-"}`,
    `Petugas: ${log.operator_name || "-"}`,
    "",
    "Obat Diambil:",
    ...(log.items || []).map(
      (it) =>
        `- ${it.medicine_name}: ${it.qty_taken} ${it.unit} (sisa: ${it.remaining_after} ${it.unit})`
    ),
  ];

  if (log.notes) {
    lines.push("", `Catatan: ${log.notes}`);
  }
  if (prescription?.status) {
    const label =
      prescription.status === "EXHAUSTED"
        ? "Habis"
        : prescription.status === "ACTIVE"
        ? "Aktif"
        : prescription.status;
    lines.push(`Status Resep: ${label}`);
  }
  return lines.join("\n");
}

/**
 * DispensingReceiptModal — Compact confirmation receipt after atomic dispensing succeeds.
 */
export function DispensingReceiptModal({
  open,
  onClose,
  receipt,
  onNotify,
}) {
  const log = receipt?.log;
  const prescription = receipt?.prescription;

  if (!log) return null;

  async function handleCopy() {
    const res = await copyTextToClipboard(buildReceiptText(log, prescription));
    if (res.ok) onNotify?.("Ringkasan pengambilan disalin ke clipboard.", "success");
    else onNotify?.(res.error || "Gagal menyalin ringkasan.", "error");
  }

  function handlePrint() {
    const res = printCompactReceipt();
    if (!res.ok) onNotify?.(res.error, "info");
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pengambilan Berhasil"
      subtitle="Limit obat sudah dikurangi & histori tercatat"
      maxWidth="max-w-md"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button variant="soft" size="sm" onClick={handleCopy}>
              <Copy className="w-3.5 h-3.5" strokeWidth={1.85} />
              Salin
            </Button>
            <Button variant="secondary" size="sm" onClick={handlePrint}>
              <Printer className="w-3.5 h-3.5" strokeWidth={1.85} />
              Cetak
            </Button>
          </div>
          <Button variant="primary" onClick={onClose}>
            Selesai
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Success Hero Banner */}
        <div className="flex flex-col items-center text-center py-3 gap-2">
          <div className="w-12 h-12 rounded-full bg-[#EAF7EE] text-[#166534] flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6" strokeWidth={2} />
          </div>
          <div className="font-mono text-[12px] text-[#8E8E93] tabular-nums">
            {formatTimestampWIB(log.dispensed_at)}
          </div>
          <div className="flex items-center gap-2 flex-wrap justify-center">
            <span className="text-[16px] font-semibold text-[#141416]">
              {log.patient_name}
            </span>
            {prescription?.status && (
              <PrescriptionStatusBadge status={prescription.status} />
            )}
          </div>
          {log.patient_identifier && (
            <span className="font-mono text-[11.5px] text-[#5C5C60] bg-[#F1F1F1] px-2.5 py-0.5 rounded-full">
              {log.patient_identifier}
            </span>
          )}
        </div>

        {/* Item Breakdown */}
        <div className="space-y-2">
          <div className="text-[11.5px] font-medium text-[#8E8E93] uppercase tracking-wider px-0.5">
            Obat Diambil
          </div>
          <TactileListCard>
            {(log.items || []).map((it) => (
              <div
                key={it.id}
                className="px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[13.5px] font-medium text-[#141416] truncate">
                    {it.medicine_name}
                  </div>
                  <div className="font-mono text-[11.5px] text-[#8E8E93] tabular-nums mt-0.5">
                    Sisa setelah ambil:{" "}
                    <strong className="text-[#A85010]">
                      {it.remaining_after} {it.unit}
                    </strong>
                  </div>
                </div>
                <span className="font-mono text-[14px] font-semibold text-[#141416] tabular-nums whitespace-nowrap">
                  −{it.qty_taken} {it.unit}
                </span>
              </div>
            ))}
          </TactileListCard>
        </div>

        {/* Metadata */}
        <TactileListCard>
          <div className="px-4 py-2.5 flex items-center justify-between gap-3 text-[12.5px]">
            <span className="text-[#8E8E93]">No. Resep</span>
            <span className="font-mono text-[#141416]">{log.prescription_no || "-"}</span>
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between gap-3 text-[12.5px]">
            <span className="text-[#8E8E93]">Petugas</span>
            <span className="font-medium text-[#141416]">{log.operator_name}</span>
          </div>
          {log.notes && (
            <div className="px-4 py-2.5 text-[12.5px] space-y-0.5">
              <div className="text-[#8E8E93]">Catatan Kunjungan</div>
              <div className="text-[#141416] leading-snug">{log.notes}</div>
            </div>
          )}
        </TactileListCard>
      </div>
    </Modal>
  );
}
