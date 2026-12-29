import React from "react";
import { ChevronRight } from "lucide-react";
import { formatDateShortWIB } from "../../utils/dates";
import { cn } from "../../utils/format";
import { PrescriptionStatusBadge } from "../ui";

/** Rata-rata sisa semua obat, 0 sampai 100. Satuannya bisa berbeda, jadi jumlahnya tidak dijumlahkan. */
function remainingPercent(items) {
  if (items.length === 0) return 0;
  const shares = items.map((item) => (item.quantity_prescribed > 0 ? item.quantity_remaining / item.quantity_prescribed : 0));
  return Math.round((shares.reduce((total, share) => total + share, 0) / items.length) * 100);
}

/** Kartu indeks resep: nama pasien, No. RM, status, dan sisa obat, cukup untuk dikenali sekilas. */
export function PrescriptionIndexList({ prescriptions, selectedId, onSelect }) {
  return (
    <ul className="space-y-2">
      {prescriptions.map((prescription) => {
        const { items } = prescription;
        const isSelected = prescription.id === selectedId;
        const isOpen = ["ACTIVE", "PARTIALLY_DISPENSED"].includes(prescription.status);
        const unfinished = items.filter((item) => item.quantity_remaining > 0).length;
        const percent = remainingPercent(items);
        return (
          <li key={prescription.id}>
            <button
              type="button"
              aria-current={isSelected || undefined}
              onClick={() => onSelect(prescription.id)}
              className={cn(
                "tap-clean w-full text-left rounded-[20px] p-3.5 md:p-4 transition-colors duration-150 flex flex-col gap-2 min-h-[82px] bg-white",
                isSelected
                  ? "ring-2 ring-[#18181A] shadow-[0_6px_20px_rgba(0,0,0,0.06)]"
                  : "border border-[#EFEFEF] hover:border-[#D9D9DC] hover:bg-[#FCFCFC]"
              )}
            >
              <span className="flex items-start justify-between gap-2 w-full">
                <span className="text-[14.5px] font-semibold text-[#141416] leading-snug truncate">{prescription.patient_name}</span>
                <span className="flex items-center gap-1 shrink-0">
                  <PrescriptionStatusBadge status={prescription.status} />
                  <ChevronRight className="w-4 h-4 text-[#5C5C60] md:hidden" strokeWidth={1.8} aria-hidden="true" />
                </span>
              </span>

              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] font-mono text-[#5C5C60] tabular-nums">
                <span className="px-2 py-0.5 rounded-full bg-[#F1F1F1]">{prescription.medical_record_no}</span>
                <span>{prescription.prescription_no}</span>
                <span>{formatDateShortWIB(prescription.prescription_date)}</span>
                {prescription.repeat_schedule === "MONTHLY" && <span className="font-sans">Bulanan</span>}
              </span>

              <span className="flex items-center justify-between gap-3 pt-0.5 w-full">
                <span className="text-[12px] text-[#5C5C60] whitespace-nowrap">
                  {items.length} obat{unfinished > 0 ? `, ${unfinished} belum lengkap` : ", semua lengkap"}
                </span>
                <span className="flex-1 max-w-[96px] h-1.5 rounded-full bg-hatch-muted overflow-hidden" aria-hidden="true">
                  <span
                    style={{ width: `${percent}%` }}
                    className={cn(
                      "block h-full rounded-full",
                      !isOpen ? "bg-[#A1A1AA]" : percent <= 25 ? "bg-[#A85010] bg-hatch-accent" : "bg-[#E07028] bg-hatch-accent"
                    )}
                  />
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
