import React from "react";
import { motion, useReducedMotion } from "motion/react";
import { Link2, Lock, Pill } from "lucide-react";
import { LIQUID_SPRING } from "../../utils/motion";
import { cn, formatNumber, formatQty, formatRupiah } from "../../utils/format";
import { Button, QuotaBadge, Stepper } from "../ui";

/**
 * Sisa satu obat pada resep. Dengan `onQtyChange`, jumlah yang diserahkan bisa diatur.
 * `offer` ({ price, stock }) berasal dari server; `problem` adalah pesan server untuk jumlah yang dipilih.
 */
export function QuotaItemCard({ item, qty = 0, onQtyChange, offer, locked = false, problem, onLink }) {
  const prefersReduced = useReducedMotion();
  const { quantity_prescribed: prescribed, quantity_remaining: remaining, unit } = item;
  const isDone = remaining <= 0;
  const isManual = !item.medicine_id;
  const isQuiet = isDone || locked;
  const percent = prescribed > 0 ? Math.min(100, Math.round((remaining / prescribed) * 100)) : 0;
  const isLow = !isDone && percent <= 25;
  const canTake = Boolean(onQtyChange) && !isDone && !isManual;

  return (
    <li
      className={cn(
        "@container rounded-[20px] border p-4 md:p-5 transition-colors duration-150",
        isQuiet
          ? "bg-[#F9F9F9] border-[#EFEFEF]"
          : problem
          ? "bg-[#FEECEC]/40 border-[#B91C1C]/30"
          : qty > 0
          ? "bg-white border-[#18181A]/20 shadow-[0_2px_10px_rgba(0,0,0,0.03)]"
          : "bg-white border-[#EFEFEF]"
      )}
    >
      <div className="flex flex-col @lg:flex-row @lg:items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <div
                className={cn(
                  "w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5",
                  isQuiet ? "bg-[#EFEFEF] text-[#5C5C60]" : "bg-[#FFF3EB] text-[#A85010]"
                )}
              >
                {isDone ? (
                  <Lock className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                ) : (
                  <Pill className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0">
                <h4 className="text-[15px] font-semibold leading-snug break-words">{item.medicine_name}</h4>
                {item.catalog_name && item.catalog_name !== item.medicine_name && (
                  <p className="text-[12.5px] text-[#5C5C60]">Di master: {item.catalog_name}</p>
                )}
                <p className="text-[13px] text-[#141416] mt-0.5 leading-snug">{item.dosage_instruction || "Aturan pakai tidak ditulis"}</p>
                {item.notes && <p className="text-[12.5px] text-[#5C5C60] mt-0.5 leading-snug">{item.notes}</p>}
              </div>
            </div>
            <QuotaBadge className="@max-sm:hidden" remaining={formatNumber(remaining)} initial={formatNumber(prescribed)} unit={unit} />
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span
                  className={cn(
                    "font-mono text-[26px] font-semibold tracking-tight tabular-nums leading-none",
                    isDone ? "text-[#5C5C60]" : isLow ? "text-[#A85010]" : "text-[#141416]"
                  )}
                >
                  {formatNumber(remaining)}
                </span>
                <span className="text-[12px] font-mono text-[#5C5C60] tabular-nums">
                  / {formatNumber(prescribed)} {unit} tersisa
                </span>
              </div>
              {offer && !isDone && (
                <span className="font-mono text-[12px] text-[#5C5C60] tabular-nums">
                  {offer.stock > 0 ? `${formatRupiah(offer.price)} / ${unit}, stok ${formatNumber(offer.stock)}` : <span className="text-[#B91C1C]">Stok habis</span>}
                </span>
              )}
            </div>
            <div className="h-2.5 w-full rounded-full bg-hatch-muted overflow-hidden" aria-hidden="true">
              <motion.div
                initial={false}
                animate={{ scaleX: percent / 100 }}
                transition={prefersReduced ? { duration: 0 } : LIQUID_SPRING}
                style={{ transformOrigin: "left center", willChange: "transform" }}
                className={cn(
                  "h-full w-full rounded-full",
                  isQuiet ? "bg-[#A1A1AA]" : isLow ? "bg-[#A85010] bg-hatch-accent" : "bg-[#E07028] bg-hatch-accent"
                )}
              />
            </div>
          </div>

          {isManual && !isDone && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[#A85010]">
              <span>Ditulis manual dan belum terhubung ke master obat, jadi belum bisa diserahkan.</span>
              {onLink && (
                <Button variant="soft" size="sm" write onClick={onLink}>
                  <Link2 className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                  Hubungkan
                </Button>
              )}
            </div>
          )}
          {problem && (
            <p role="alert" className="text-[12.5px] text-[#B91C1C]">
              {problem}
            </p>
          )}
        </div>

        {canTake && (
          <div className="@lg:w-[176px] shrink-0 flex flex-col @lg:items-end justify-between gap-2 pt-3 @lg:pt-0 border-t @lg:border-t-0 border-[#EFEFEF]">
            <div className="flex items-center @lg:flex-col @lg:items-end justify-between gap-2 w-full">
              <span className="text-[12px] font-medium text-[#5C5C60] @lg:text-right">Diserahkan</span>
              <Stepper
                value={qty}
                onChange={onQtyChange}
                max={remaining}
                precision={item.unit_precision ?? 0}
                unit={unit}
                disabled={locked}
                lockedLabel="Terkunci"
                label={`Jumlah ${item.medicine_name} yang diserahkan`}
              />
            </div>
            {!locked && (
              <div className="flex items-center justify-between @lg:justify-end gap-2 w-full flex-wrap">
                {qty > 0 && qty <= remaining && (
                  <span className="text-[12px] font-mono text-[#A85010] tabular-nums">
                    Sisa nanti {formatQty(Number((remaining - qty).toFixed(3)), unit)}
                  </span>
                )}
                {qty !== remaining && (
                  <Button variant="soft" size="sm" onClick={() => onQtyChange(remaining)}>
                    Ambil semua
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
