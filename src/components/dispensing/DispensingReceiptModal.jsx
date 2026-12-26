import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, Copy, Printer } from "lucide-react";
import { Button, Modal, PrescriptionStatusBadge } from "../ui";
import {
  CopyPrescriptionDocument,
  buildApographSummaryText,
} from "./CopyPrescriptionDocument";
import { getPatientById, getPharmacyProfile } from "../../services";
import {
  copyTextToClipboard,
  printApographDocument,
} from "../../utils/platform";

/**
 * DispensingReceiptModal — Shown right after atomic dispensing succeeds.
 * Displays a compact success strip plus the full CopyPrescriptionDocument (Apograph).
 */
export function DispensingReceiptModal({
  open,
  onClose,
  receipt,
  onNotify,
}) {
  const docRef = useRef(null);
  const log = receipt?.log;
  const prescription = receipt?.prescription;

  const [pharmacy, setPharmacy] = useState(null);
  const [patient, setPatient] = useState(null);

  useEffect(() => {
    if (!open || !log) return;
    let cancelled = false;
    setPatient(null);

    async function hydrate() {
      const [profileRes, patRes] = await Promise.all([
        getPharmacyProfile(),
        prescription?.patient_id
          ? getPatientById(prescription.patient_id)
          : Promise.resolve({ ok: false }),
      ]);
      if (cancelled) return;
      if (profileRes?.ok) setPharmacy(profileRes.data);
      if (patRes?.ok) setPatient(patRes.data);
    }

    hydrate();
    return () => {
      cancelled = true;
    };
  }, [open, log, prescription]);

  if (!log) return null;

  async function handleCopy() {
    const text = buildApographSummaryText({
      log,
      prescription,
      patient,
      pharmacy,
    });
    const res = await copyTextToClipboard(text);
    if (res.ok) {
      onNotify?.("Ringkasan Kopi Resep disalin ke clipboard.", "success");
    } else {
      onNotify?.(res.error || "Gagal menyalin ringkasan.", "error");
    }
  }

  function handlePrint() {
    const res = printApographDocument(docRef.current);
    if (!res.ok) {
      onNotify?.(res.error, "info");
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pengambilan Berhasil"
      subtitle="Limit obat & stok telah diperbarui — Kopi Resep siap dicetak"
      maxWidth="max-w-2xl"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="soft" size="sm" onClick={handleCopy}>
              <Copy className="w-3.5 h-3.5" strokeWidth={1.85} />
              Salin
            </Button>
            <Button variant="secondary" size="sm" onClick={handlePrint}>
              <Printer className="w-3.5 h-3.5" strokeWidth={1.85} />
              Cetak Kopi Resep
            </Button>
          </div>
          <Button variant="primary" onClick={onClose}>
            Selesai
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Compact Success Hero Banner */}
        <div className="rounded-[18px] bg-[#EAF7EE] border border-[#166534]/15 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-white text-[#166534] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold text-[#166534] leading-snug">
                Pengambilan obat tercatat atomik
              </div>
              <div className="text-[12px] text-[#166534]/80 truncate">
                {log.patient_name} · {log.prescription_no || "-"}
              </div>
            </div>
          </div>
          {prescription?.status && (
            <PrescriptionStatusBadge status={prescription.status} />
          )}
        </div>

        {/* Full Authentic Copy Prescription Preview */}
        <CopyPrescriptionDocument
          ref={docRef}
          log={log}
          prescription={prescription}
          patient={patient}
          pharmacy={pharmacy}
        />
      </div>
    </Modal>
  );
}
