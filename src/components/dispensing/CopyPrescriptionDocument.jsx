import React, { forwardRef, useMemo } from "react";
import { DEFAULT_PHARMACY_PROFILE } from "../../services/config";
import logoImg from "../../assets/images/logo.jpg";
import { formatDateWIB, formatTimestampWIB } from "../../utils/platform";
import { cn } from "../../utils/format";

/**
 * Derive authentic Indonesian pharmacy dispensing notation for an item:
 * - remaining_after === 0 -> "det orig" (seluruh resep telah diserahkan)
 * - remaining_after > 0   -> "det X" + "nedet Y" (diserahkan sebagian)
 */
function buildItemDispensingRows(log, prescription) {
  const rxItems = Array.isArray(prescription?.items) ? prescription.items : [];
  const logItems = Array.isArray(log?.items) ? log.items : [];

  const rxById = new Map();
  for (const rxi of rxItems) {
    rxById.set(rxi.id, rxi);
  }

  const matchedRxItemIds = new Set();
  const rows = [];

  for (const li of logItems) {
    const rxi = li.prescription_item_id ? rxById.get(li.prescription_item_id) : null;
    if (rxi) matchedRxItemIds.add(rxi.id);

    const qtyTaken = Number(li.qty_taken) || 0;
    const remainingAfter =
      li.remaining_after !== undefined && li.remaining_after !== null
        ? Number(li.remaining_after)
        : rxi
        ? Number(rxi.remaining_limit) || 0
        : 0;
    const initialLimit = rxi
      ? Number(rxi.initial_limit) || 0
      : Math.max(qtyTaken + remainingAfter, qtyTaken);

    rows.push({
      key: li.id || li.prescription_item_id || li.medicine_name,
      medicine_name: li.medicine_name || rxi?.medicine_name || "-",
      unit: li.unit || rxi?.unit || "Tab",
      dosage_notes: rxi?.dosage_notes || null,
      initial_limit: initialLimit,
      qty_taken: qtyTaken,
      remaining_after: remainingAfter,
      taken_this_visit: true,
    });
  }

  // Include other items on the same prescription so the copy prescription stays complete
  for (const rxi of rxItems) {
    if (matchedRxItemIds.has(rxi.id)) continue;
    rows.push({
      key: `rx-other-${rxi.id}`,
      medicine_name: rxi.medicine_name || "-",
      unit: rxi.unit || "Tab",
      dosage_notes: rxi.dosage_notes || null,
      initial_limit: Number(rxi.initial_limit) || 0,
      qty_taken: 0,
      remaining_after: Number(rxi.remaining_limit) || 0,
      taken_this_visit: false,
    });
  }

  return rows;
}

/**
 * Plain-text summary builder for Clipboard copy (`Salin Ringkasan`).
 */
export function buildApographSummaryText({
  log,
  prescription = null,
  patient = null,
  pharmacy = null,
}) {
  if (!log) return "";
  const profile = { ...DEFAULT_PHARMACY_PROFILE, ...(pharmacy || {}) };
  const rows = buildItemDispensingRows(log, prescription);
  const isVoided = log.status === "VOIDED";

  const lines = [
    profile.pharmacy_name.toUpperCase(),
    profile.address,
    `Telp: ${profile.phone} | SIA: ${profile.sia_no}`,
    `Apt. ${profile.pharmacist_name.replace(/^apt\.?\s*/i, "")} | SIPA: ${profile.sipa_no}`,
    "────────────────────────",
    `SALINAN RESEP (APOGRAPH)${isVoided ? " [DIBATALKAN / VOID]" : ""}`,
    `No. Resep  : ${log.prescription_no || prescription?.prescription_no || "-"}`,
    `Tgl Resep  : ${prescription?.created_at ? formatDateWIB(prescription.created_at) : "-"}`,
    `Penyerahan : ${formatTimestampWIB(log.dispensed_at)}`,
  ];

  if (prescription?.doctor_name) {
    lines.push(`Dokter     : ${prescription.doctor_name}`);
  }
  lines.push(
    `Pasien     : ${log.patient_name || prescription?.patient_name || "-"}`
  );
  const nik = patient?.nik || prescription?.patient_nik || log.patient_nik;
  if (nik) lines.push(`NIK        : ${nik}`);
  if (patient?.birth_date) {
    lines.push(`Tgl Lahir  : ${formatDateWIB(patient.birth_date)}`);
  }

  lines.push("", "Daftar Obat:");
  for (const row of rows) {
    const notation = row.taken_this_visit
      ? row.remaining_after === 0
        ? `det orig (diambil ${row.qty_taken} ${row.unit})`
        : `det ${row.qty_taken} / nedet ${row.remaining_after} ${row.unit}`
      : row.remaining_after === 0
      ? "det orig (sebelumnya)"
      : `nedet ${row.remaining_after} ${row.unit}`;
    lines.push(
      `R/ ${row.medicine_name} No. ${row.initial_limit} ${row.unit} — ${notation}`
    );
    if (row.dosage_notes) {
      lines.push(`   S ${row.dosage_notes}`);
    }
  }

  if (log.notes) {
    lines.push("", `Catatan: ${log.notes}`);
  }

  if (isVoided) {
    lines.push(
      "",
      `[DIBATALKAN / VOID]`,
      `Alasan: ${log.void_reason || "-"}`,
      `Oleh  : ${log.voided_by || "-"} (${formatTimestampWIB(log.voided_at)})`
    );
  }

  lines.push(
    "",
    "p.c.c. (Pro Copy Conform)",
    `Petugas: ${log.operator_name || profile.pharmacist_name}`
  );
  return lines.join("\n");
}

/**
 * CopyPrescriptionDocument — Authentic Indonesian pharmacy Apograph (Salinan Resep).
 * Styled to look crisp inside preview modals on Desktop/Mobile and print cleanly via `@media print`.
 */
export const CopyPrescriptionDocument = forwardRef(function CopyPrescriptionDocument(
  { log, prescription = null, patient = null, pharmacy = null, className = "" },
  ref
) {
  const profile = useMemo(
    () => ({ ...DEFAULT_PHARMACY_PROFILE, ...(pharmacy || {}) }),
    [pharmacy]
  );

  const rows = useMemo(
    () => buildItemDispensingRows(log, prescription),
    [log, prescription]
  );

  if (!log) return null;

  const isVoided = log.status === "VOIDED";
  const prescriptionNo = log.prescription_no || prescription?.prescription_no || "-";
  const prescriptionDate = prescription?.created_at
    ? formatDateWIB(prescription.created_at)
    : formatDateWIB(log.dispensed_at);
  const dispensedAtLabel = formatTimestampWIB(log.dispensed_at);
  const doctorName = prescription?.doctor_name || "";
  const patientName = log.patient_name || prescription?.patient_name || "-";
  const patientNik = patient?.nik || prescription?.patient_nik || log.patient_nik || "";
  const patientBirth = patient?.birth_date ? formatDateWIB(patient.birth_date) : "";
  const patientIdentifier =
    log.patient_identifier || prescription?.patient_identifier || "";

  return (
    <article
      ref={ref}
      aria-label="Salinan Resep (Apograph)"
      className={cn(
        "apograph-doc relative overflow-hidden rounded-[20px] bg-white border border-[#E3E3E3] px-5 py-6 sm:px-7 sm:py-7 text-[#141416] shadow-[0_2px_10px_rgba(0,0,0,0.03)]",
        className
      )}
    >
      {/* Diagonal Watermark Stamp when transaction is VOIDED */}
      {isVoided && (
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-20"
        >
          <div className="rotate-[-18deg] border-[3px] border-[#B91C1C]/80 rounded-[12px] px-5 py-2 bg-white/85 shadow-sm text-center">
            <div className="text-[20px] sm:text-[24px] font-extrabold tracking-[0.14em] text-[#B91C1C] leading-none">
              DIBATALKAN
            </div>
            <div className="font-mono text-[12px] font-bold tracking-[0.24em] text-[#B91C1C] mt-1">
              VOID
            </div>
          </div>
        </div>
      )}

      <div className={cn("relative z-10 space-y-5", isVoided && "opacity-75")}>
        {/* Kop Apotek */}
        <header className="pb-4 border-b-[2px] border-[#141416] relative">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 text-center sm:text-left">
            <img
              src={logoImg}
              alt="Logo Mandala Medika"
              className="w-12 h-12 rounded-full object-contain bg-white shrink-0"
              draggable={false}
            />
            <div className="space-y-0.5">
              <h3 className="text-[17px] sm:text-[19px] font-bold tracking-[0.02em] uppercase text-[#141416] leading-tight">
                {profile.pharmacy_name}
              </h3>
              <p className="text-[11.5px] sm:text-[12px] text-[#5C5C60] leading-snug">
                {profile.address}
                {profile.phone ? ` · Telp. ${profile.phone}` : ""}
              </p>
              <p className="font-mono text-[10.5px] sm:text-[11px] text-[#5C5C60] tabular-nums">
                No. SIA: <strong className="text-[#141416]">{profile.sia_no}</strong>
              </p>
              <p className="font-mono text-[10.5px] sm:text-[11px] text-[#5C5C60] tabular-nums">
                Apoteker:{" "}
                <strong className="font-sans text-[#141416]">
                  {profile.pharmacist_name}
                </strong>
                {profile.sipa_no ? ` · SIPA: ${profile.sipa_no}` : ""}
              </p>
            </div>
          </div>
          <div className="absolute left-0 right-0 -bottom-[5px] border-b border-[#141416]/50" />
        </header>

        {/* Judul Dokumen */}
        <div className="text-center pt-1">
          <div className="text-[14px] sm:text-[15px] font-bold tracking-[0.12em] uppercase text-[#141416]">
            SALINAN RESEP
          </div>
          <div className="font-mono text-[10.5px] tracking-[0.18em] text-[#8E8E93] uppercase mt-0.5">
            (APOGRAPH)
          </div>
        </div>

        {/* Header Metadata Resep & Pasien */}
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-[12px] bg-[#F9F9F9] rounded-[14px] border border-[#EFEFEF] p-3.5">
          <div className="flex justify-between sm:justify-start gap-2">
            <span className="text-[#8E8E93] min-w-[92px] shrink-0">No. Resep</span>
            <span className="font-mono font-semibold text-[#141416] tabular-nums text-right sm:text-left">
              {prescriptionNo}
            </span>
          </div>
          <div className="flex justify-between sm:justify-start gap-2">
            <span className="text-[#8E8E93] min-w-[92px] shrink-0">Tgl. Resep</span>
            <span className="font-mono text-[#141416] tabular-nums text-right sm:text-left">
              {prescriptionDate}
            </span>
          </div>
          <div className="flex justify-between sm:justify-start gap-2">
            <span className="text-[#8E8E93] min-w-[92px] shrink-0">Diserahkan</span>
            <span className="font-mono text-[#141416] tabular-nums text-right sm:text-left">
              {dispensedAtLabel}
            </span>
          </div>
          <div className="flex justify-between sm:justify-start gap-2">
            <span className="text-[#8E8E93] min-w-[92px] shrink-0">Dari Dokter</span>
            <span className="font-medium text-[#141416] text-right sm:text-left truncate">
              {doctorName || "—"}
            </span>
          </div>

          <div className="sm:col-span-2 pt-2 mt-1 border-t border-[#E5E5E5] grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
            <div className="flex justify-between sm:justify-start gap-2">
              <span className="text-[#8E8E93] min-w-[92px] shrink-0">Nama Pasien</span>
              <span className="font-semibold text-[#141416] text-right sm:text-left">
                {patientName}
              </span>
            </div>
            <div className="flex justify-between sm:justify-start gap-2">
              <span className="text-[#8E8E93] min-w-[92px] shrink-0">NIK</span>
              <span className="font-mono text-[#141416] tabular-nums text-right sm:text-left">
                {patientNik || "—"}
              </span>
            </div>
            {(patientBirth || patientIdentifier) && (
              <div className="flex justify-between sm:justify-start gap-2 sm:col-span-2">
                <span className="text-[#8E8E93] min-w-[92px] shrink-0">
                  {patientBirth ? "Tgl. Lahir" : "Identitas"}
                </span>
                <span className="font-mono text-[#5C5C60] tabular-nums text-right sm:text-left">
                  {patientBirth || patientIdentifier}
                </span>
              </div>
            )}
          </div>
        </section>

        {/* Isi Obat format R/ */}
        <section className="space-y-3 py-1">
          {rows.map((row) => {
            const isExhausted = row.remaining_after === 0;
            return (
              <div
                key={row.key}
                className={cn(
                  "pb-3 border-b border-dashed border-[#DCDCDC] last:border-b-0 last:pb-0",
                  !row.taken_this_visit && "opacity-65"
                )}
              >
                <div className="flex items-start gap-3">
                  <span className="font-serif italic font-bold text-[19px] leading-none text-[#141416] pt-0.5 shrink-0 w-7">
                    R/
                  </span>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-baseline justify-between gap-2 flex-wrap">
                      <span className="text-[14px] font-semibold text-[#141416]">
                        {row.medicine_name}
                      </span>
                      <span className="font-mono text-[12px] text-[#5C5C60] tabular-nums shrink-0">
                        No. {row.initial_limit} {row.unit}
                      </span>
                    </div>

                    {row.dosage_notes && (
                      <div className="text-[12.5px] text-[#5C5C60]">
                        <span className="font-serif italic font-semibold text-[#141416] mr-1.5">
                          S
                        </span>
                        {row.dosage_notes}
                      </div>
                    )}

                    {/* Authentic Pharmacy Dispensing Notation (det / det orig / nedet) */}
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1 font-mono text-[11.5px] tabular-nums">
                      {row.taken_this_visit ? (
                        isExhausted ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-[#EAF7EE] text-[#166534] font-semibold">
                            det orig · diambil {row.qty_taken} {row.unit}
                          </span>
                        ) : (
                          <>
                            <span className="px-2.5 py-0.5 rounded-full bg-[#F1F1F1] text-[#141416] font-semibold">
                              det {row.qty_taken} {row.unit}
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full bg-[#FFF3EB] text-[#A85010] font-semibold">
                              sisa / nedet {row.remaining_after} {row.unit}
                            </span>
                          </>
                        )
                      ) : isExhausted ? (
                        <span className="text-[#8E8E93] italic">
                          det orig (sudah diambil sebelumnya)
                        </span>
                      ) : (
                        <span className="text-[#8E8E93]">
                          nedet {row.remaining_after} {row.unit} (tidak diambil kali ini)
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </section>

        {log.notes && (
          <div className="rounded-[12px] bg-[#F9F9F9] border border-[#EFEFEF] px-3.5 py-2 text-[12px] text-[#5C5C60]">
            <strong className="text-[#141416]">Catatan:</strong> {log.notes}
          </div>
        )}

        {/* Alasan Void Box (tegas di preview bila dibatalkan) */}
        {isVoided && (
          <div className="rounded-[14px] bg-[#FEECEC] border border-[#B91C1C]/30 px-4 py-3 text-[12px] text-[#B91C1C] space-y-1">
            <div className="font-bold uppercase tracking-wide text-[11.5px]">
              Transaksi Dibatalkan / Void
            </div>
            <div>
              <strong>Alasan:</strong> {log.void_reason || "—"}
            </div>
            <div className="font-mono text-[11px] opacity-90 tabular-nums">
              Oleh {log.voided_by || "—"} · {formatTimestampWIB(log.voided_at)}
            </div>
          </div>
        )}

        {/* Footer: p.c.c., Timestamp WIB, Signature & Pharmacist */}
        <footer className="pt-4 border-t border-[#E5E5E5] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="font-serif italic text-[14px] font-bold text-[#141416]">
              p.c.c.
            </div>
            <div className="text-[11px] text-[#8E8E93] italic">
              Pro Copy Conform — salinan sesuai resep asli
            </div>
            <div className="font-mono text-[11px] text-[#5C5C60] tabular-nums pt-1">
              {dispensedAtLabel}
            </div>
          </div>

          <div className="sm:text-center min-w-[180px] space-y-1">
            <div className="text-[11px] text-[#8E8E93]">Petugas / Apoteker</div>
            <div className="h-12 border-b border-dashed border-[#B4B4B8] flex items-end justify-center pb-1">
              <span className="text-[10.5px] text-[#A1A1AA] font-mono tracking-wider uppercase">
                Tanda Tangan / Cap
              </span>
            </div>
            <div className="text-[12.5px] font-semibold text-[#141416] pt-0.5">
              {log.operator_name || profile.pharmacist_name}
            </div>
            {profile.sipa_no && (
              <div className="font-mono text-[10.5px] text-[#8E8E93] tabular-nums">
                SIPA: {profile.sipa_no}
              </div>
            )}
          </div>
        </footer>
      </div>
    </article>
  );
});
