import React, { useEffect, useRef, useState } from "react";
import { Copy, Printer, RotateCcw } from "lucide-react";
import { Button, Modal } from "../ui";
import {
  CopyPrescriptionDocument,
  buildApographSummaryText,
} from "./CopyPrescriptionDocument";
import {
  getPatientById,
  getPharmacyProfile,
  getPrescriptionById,
} from "../../services";
import {
  copyTextToClipboard,
  formatTimestampWIB,
  printApographDocument,
} from "../../utils/platform";

/**
 * DispensingPreviewModal — Audit-safe preview of a dispensing transaction formatted
 * as an authentic Indonesian pharmacy Copy Prescription (Apograph).
 * Provides Re-print, Copy Summary, and conditional Void / Koreksi trigger.
 */
export function DispensingPreviewModal({
  open,
  onClose,
  log = null,
  prescription: prescriptionProp = null,
  onRequestVoid,
  onNotify,
}) {
  const docRef = useRef(null);
  const [pharmacy, setPharmacy] = useState(null);
  const [prescription, setPrescription] = useState(prescriptionProp);
  const [patient, setPatient] = useState(null);
  const [loadingMeta, setLoadingMeta] = useState(false);

  useEffect(() => {
    if (!open || !log) return;
    let cancelled = false;
    setPrescription(prescriptionProp || null);
    setPatient(null);

    async function hydrate() {
      setLoadingMeta(true);
      const [profileRes, rxRes] = await Promise.all([
        getPharmacyProfile(),
        prescriptionProp
          ? Promise.resolve({ ok: true, data: prescriptionProp })
          : log.prescription_id
          ? getPrescriptionById(log.prescription_id)
          : Promise.resolve({ ok: false }),
      ]);
      if (cancelled) return;

      if (profileRes?.ok) setPharmacy(profileRes.data);
      const resolvedRx = rxRes?.ok ? rxRes.data : null;
      if (resolvedRx) {
        setPrescription(resolvedRx);
        if (resolvedRx.patient_id) {
          const patRes = await getPatientById(resolvedRx.patient_id);
          if (!cancelled && patRes.ok) {
            setPatient(patRes.data);
          }
        }
      }
      if (!cancelled) setLoadingMeta(false);
    }

    hydrate();
    return () => {
      cancelled = true;
    };
  }, [open, log, prescriptionProp]);

  if (!log) return null;

  const isVoided = log.status === "VOIDED";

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

  function handleVoidClick() {
    const target = log;
    onClose?.();
    onRequestVoid?.(target);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Preview Kopi Resep"
      subtitle={`Penyerahan ${formatTimestampWIB(log.dispensed_at)} · ${log.operator_name || "-"}`}
      maxWidth="max-w-2xl"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="soft" size="sm" onClick={handleCopy}>
              <Copy className="w-3.5 h-3.5" strokeWidth={1.85} />
              Salin Ringkasan
            </Button>
            <Button variant="secondary" size="sm" onClick={handlePrint}>
              <Printer className="w-3.5 h-3.5" strokeWidth={1.85} />
              Cetak Ulang Kopi Resep
            </Button>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {!isVoided && onRequestVoid && (
              <Button variant="danger" size="sm" onClick={handleVoidClick}>
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.85} />
                Koreksi / Void
              </Button>
            )}
            <Button variant="primary" size="sm" onClick={onClose}>
              Tutup
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        {loadingMeta && (
          <div className="text-[11.5px] font-mono text-[#8E8E93] text-center">
            Menyiapkan kop apotek &amp; data resep...
          </div>
        )}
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
