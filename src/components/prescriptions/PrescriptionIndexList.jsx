import React from "react";
import { ChevronRight, ClipboardList, Plus, SearchX } from "lucide-react";
import { Button, PrescriptionStatusBadge } from "../ui";
import { cn } from "../../utils/format";

/**
 * PrescriptionIndexList — Left panel (Desktop/Tablet) & Master list (Mobile).
 * Designed for < 3 second scanning: Patient Name, Identifier (mono), Status, and Remaining Summary.
 */
export function PrescriptionIndexList({
  prescriptions = [],
  selectedId = null,
  onSelect,
  loading = false,
  hasActiveFilter = false,
  onResetFilter,
  onCreateNew,
}) {
  if (loading) {
    return (
      <div className="space-y-2.5 animate-pulse">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-[88px] rounded-[20px] bg-white/75" />
        ))}
      </div>
    );
  }

  if (prescriptions.length === 0) {
    return (
      <div className="bg-white rounded-[22px] border border-[#EFEFEF] px-5 py-10 text-center flex flex-col items-center gap-2.5">
        <div className="w-11 h-11 rounded-full bg-[#F1F1F1] text-[#8E8E93] flex items-center justify-center">
          {hasActiveFilter ? (
            <SearchX className="w-5 h-5" strokeWidth={1.6} />
          ) : (
            <ClipboardList className="w-5 h-5" strokeWidth={1.6} />
          )}
        </div>
        <div className="text-[14px] font-medium text-[#141416]">
          {hasActiveFilter ? "Resep tidak ditemukan" : "Belum ada indeks resep"}
        </div>
        <p className="text-[12.5px] text-[#8E8E93] max-w-[240px] leading-relaxed">
          {hasActiveFilter
            ? "Coba ubah kata kunci nama pasien, identitas pembeda, atau filter status."
            : "Tambahkan resep pasien pertama untuk mulai melacak sisa limit obat."}
        </p>
        {hasActiveFilter ? (
          <Button variant="soft" size="sm" className="mt-1" onClick={onResetFilter}>
            Reset Filter
          </Button>
        ) : (
          <Button variant="primary" size="sm" className="mt-1" onClick={onCreateNew}>
            <Plus className="w-3.5 h-3.5" strokeWidth={2} />
            Resep Baru
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2" role="listbox" aria-label="Indeks Resep Pasien">
      {prescriptions.map((rx) => {
        const isSelected = rx.id === selectedId;
        const items = rx.items || [];
        const totalInitial = items.reduce((s, it) => s + (Number(it.initial_limit) || 0), 0);
        const totalRemaining = items.reduce((s, it) => s + (Number(it.remaining_limit) || 0), 0);
        const remainingPct =
          totalInitial > 0 ? Math.min(100, Math.round((totalRemaining / totalInitial) * 100)) : 0;
        const locked = rx.status !== "ACTIVE";

        return (
          <button
            key={rx.id}
            type="button"
            role="option"
            aria-selected={isSelected}
            onClick={() => onSelect?.(rx)}
            className={cn(
              "tap-clean w-full text-left rounded-[20px] p-3.5 md:p-4 transition-all duration-150 cursor-pointer",
              "flex flex-col gap-2 min-h-[82px]",
              isSelected
                ? "bg-white ring-2 ring-[#18181A] shadow-[0_6px_20px_rgba(0,0,0,0.06)]"
                : "bg-white border border-[#EFEFEF] hover:border-[#D9D9DC] hover:bg-[#FCFCFC]"
            )}
          >
            {/* Row 1: Patient Name + Status Badge */}
            <div className="flex items-start justify-between gap-2 w-full">
              <span className="text-[14.5px] font-semibold text-[#141416] leading-snug truncate">
                {rx.patient_name}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <PrescriptionStatusBadge status={rx.status} />
                <ChevronRight
                  className="w-4 h-4 text-[#8E8E93] md:hidden"
                  strokeWidth={1.8}
                />
              </div>
            </div>

            {/* Row 2: Identifier (mono) + Prescription No */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] font-mono text-[#5C5C60] tabular-nums">
              {rx.patient_identifier ? (
                <span className="px-2 py-0.5 rounded-full bg-[#F1F1F1] text-[#5C5C60] text-[11px]">
                  {rx.patient_identifier}
                </span>
              ) : (
                <span className="text-[#8E8E93] text-[11px]">Tanpa pembeda</span>
              )}
              {rx.prescription_no && (
                <span className="text-[#8E8E93] text-[11px]">{rx.prescription_no}</span>
              )}
            </div>

            {/* Row 3: Items summary + Mini terracotta hatched remaining bar */}
            <div className="flex items-center justify-between gap-3 pt-0.5 w-full">
              <span className="font-mono text-[11.5px] text-[#8E8E93] tabular-nums whitespace-nowrap">
                {items.length} obat · Sisa{" "}
                <strong
                  className={cn(
                    "font-semibold",
                    totalRemaining > 0 && !locked ? "text-[#141416]" : "text-[#8E8E93]"
                  )}
                >
                  {totalRemaining}
                </strong>
                /{totalInitial}
              </span>

              <div className="flex-1 max-w-[96px] h-1.5 rounded-full bg-hatch-muted overflow-hidden">
                <div
                  style={{ width: `${remainingPct}%` }}
                  className={cn(
                    "h-full rounded-full transition-all duration-300",
                    totalRemaining <= 0
                      ? "bg-transparent"
                      : locked
                      ? "bg-[#A1A1AA]"
                      : remainingPct <= 25
                      ? "bg-[#A85010] bg-hatch-accent"
                      : "bg-[#E07028] bg-hatch-accent"
                  )}
                />
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
