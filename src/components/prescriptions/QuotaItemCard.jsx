import React from "react";
import { motion, useReducedMotion } from "motion/react";
import { Lock, Pill } from "lucide-react";
import { QuotaBadge, Stepper } from "../ui";
import { LIQUID_SPRING, TACTILE_SPRING } from "../../utils/motion";
import { cn } from "../../utils/format";

/**
 * QuotaItemCard — Tactile remaining-limit card + dispensing Stepper for one medicine item.
 * Progress bar animates smoothly with LIQUID_SPRING (no SVG filter — 60fps).
 */
export function QuotaItemCard({
  item,
  qty = 0,
  onQtyChange,
  prescriptionLocked = false,
  lockReason = "Resep Terkunci",
}) {
  const prefersReduced = useReducedMotion();
  const initial = Number(item?.initial_limit) || 0;
  const remaining = Number(item?.remaining_limit) || 0;
  const qtyNum = Number(qty) || 0;

  const isItemEmpty = remaining <= 0;
  const isDisabled = prescriptionLocked || isItemEmpty;
  const isOverLimit = !isDisabled && qtyNum > remaining;
  const remainingAfter = Math.max(0, remaining - qtyNum);

  const remainingPct = initial > 0 ? Math.min(100, Math.round((remaining / initial) * 100)) : 0;
  const isLow = !isItemEmpty && remainingPct <= 25;

  return (
    <div
      className={cn(
        "rounded-[20px] border p-4 md:p-5 transition-colors duration-150",
        isItemEmpty || prescriptionLocked
          ? "bg-[#F9F9F9] border-[#EFEFEF]"
          : isOverLimit
          ? "bg-[#FEECEC]/40 border-[#B91C1C]/30"
          : qtyNum > 0
          ? "bg-white border-[#18181A]/20 shadow-[0_2px_10px_rgba(0,0,0,0.03)]"
          : "bg-white border-[#EFEFEF]"
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        {/* Left: Medicine info + Remaining quota bar */}
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <div
                className={cn(
                  "w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5",
                  isItemEmpty || prescriptionLocked
                    ? "bg-[#EFEFEF] text-[#8E8E93]"
                    : "bg-[#FFF3EB] text-[#E07028]"
                )}
              >
                {isItemEmpty ? (
                  <Lock className="w-4 h-4" strokeWidth={1.85} />
                ) : (
                  <Pill className="w-4 h-4" strokeWidth={1.85} />
                )}
              </div>
              <div className="min-w-0">
                <h4
                  className={cn(
                    "text-[15px] font-semibold leading-snug break-words",
                    isItemEmpty ? "text-[#5C5C60]" : "text-[#141416]"
                  )}
                >
                  {item.medicine_name}
                </h4>
                <div className="text-[12px] text-[#8E8E93] mt-0.5 leading-snug">
                  {item.dosage_notes ? item.dosage_notes : `Satuan: ${item.unit}`}
                  {item.dosage_notes ? ` · ${item.unit}` : ""}
                </div>
              </div>
            </div>

            <QuotaBadge remaining={remaining} initial={initial} unit={item.unit} />
          </div>

          {/* Remaining Metric + Animated Hatched Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span
                  className={cn(
                    "font-mono text-[26px] font-semibold tracking-tight tabular-nums leading-none",
                    isItemEmpty
                      ? "text-[#8E8E93]"
                      : isLow
                      ? "text-[#A85010]"
                      : "text-[#141416]"
                  )}
                >
                  {remaining}
                </span>
                <span className="text-[12px] font-mono text-[#8E8E93] tabular-nums">
                  / {initial} {item.unit} tersisa
                </span>
              </div>

              {isLow && !prescriptionLocked && (
                <span className="text-[11px] font-medium text-[#A85010] bg-[#FFF3EB] px-2 py-0.5 rounded-full">
                  Hampir Habis
                </span>
              )}
            </div>

            <div className="h-2.5 w-full rounded-full bg-hatch-muted overflow-hidden">
              <motion.div
                initial={false}
                animate={{ scaleX: remainingPct / 100 }}
                transition={prefersReduced ? { duration: 0 } : LIQUID_SPRING}
                style={{ transformOrigin: "left center", willChange: "transform" }}
                className={cn(
                  "h-full w-full rounded-full",
                  isItemEmpty
                    ? "bg-transparent"
                    : prescriptionLocked
                    ? "bg-[#A1A1AA]"
                    : isLow
                    ? "bg-[#A85010] bg-hatch-accent"
                    : "bg-[#E07028] bg-hatch-accent"
                )}
              />
            </div>
          </div>
        </div>

        {/* Right (Desktop) / Bottom (Mobile): Dispensing Stepper */}
        <div className="sm:w-[176px] shrink-0 flex flex-col sm:items-end justify-between gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#EFEFEF]">
          <div className="flex items-center sm:flex-col sm:items-end justify-between gap-2 w-full">
            <span className="text-[11.5px] font-medium text-[#5C5C60] sm:text-right">
              Jumlah Diambil
            </span>

            <Stepper
              value={qtyNum}
              onChange={(val) => onQtyChange?.(item.id, val)}
              min={0}
              max={remaining}
              unit={item.unit}
              disabled={isDisabled}
              lockedLabel={isItemEmpty ? "Limit Habis — Terkunci" : lockReason}
              label={`Jumlah diambil ${item.medicine_name}`}
            />
          </div>

          {!isDisabled && (
            <div className="flex items-center justify-between sm:justify-end gap-2 w-full flex-wrap">
              {qtyNum > 0 && !isOverLimit && (
                <span className="text-[11.5px] font-mono text-[#A85010] tabular-nums">
                  Sisa nanti: <strong>{remainingAfter}</strong> {item.unit}
                </span>
              )}
              {qtyNum !== remaining && (
                <motion.button
                  type="button"
                  whileTap={prefersReduced ? undefined : { scale: 0.94 }}
                  transition={TACTILE_SPRING}
                  onClick={() => onQtyChange?.(item.id, remaining)}
                  className="tap-clean min-h-[44px] sm:min-h-0 px-3.5 sm:px-2.5 sm:py-1 text-[12px] sm:text-[11.5px] font-medium text-[#5C5C60] hover:text-[#141416] bg-[#F1F1F1] hover:bg-[#E8E8E8] rounded-full transition-colors cursor-pointer"
                >
                  Ambil Semua ({remaining})
                </motion.button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
