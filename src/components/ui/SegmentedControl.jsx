import React, { useEffect, useId, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import { TACTILE_SPRING } from "../../utils/motion";
import { cn } from "../../utils/format";

/**
 * Liquid SegmentedControl matching 15M | 30M | 1H | 4H | 1D from 02-components-forms.png.
 * Uses unique `useId()` layoutId per instance so the active pill glides smoothly across tabs.
 * `onCanvas` untuk pemakaian langsung di atas latar abu: jalurnya putih dan pil aktifnya abu supaya tetap terlihat.
 */
export function SegmentedControl({
  options = [],
  value,
  onChange,
  size = "md",
  fullWidth = false,
  onCanvas = false,
  className = "",
  label,
}) {
  const groupId = useId();
  const prefersReduced = useReducedMotion();
  const track = useRef(null);
  const pill = cn("absolute inset-0 rounded-full", onCanvas ? "bg-[#E8E8E8]" : "bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)]");

  // Di layar sempit jalurnya bisa digeser; pilihan yang aktif harus tetap kelihatan.
  useEffect(() => {
    const active = track.current.querySelector('[aria-pressed="true"]');
    if (active) track.current.scrollLeft = active.offsetLeft - (track.current.clientWidth - active.offsetWidth) / 2;
  }, [value]);

  return (
    <div
      ref={track}
      className={cn(
        "relative p-1 rounded-full inline-flex items-center gap-0.5 select-none max-w-full overflow-x-auto no-scrollbar",
        onCanvas ? "bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]" : "bg-[#F1F1F1]",
        fullWidth && "w-full",
        className
      )}
      role="group"
      aria-label={label}
    >
      {options.map((opt) => {
        const optValue = typeof opt === "string" ? opt : opt.value;
        const optLabel = typeof opt === "string" ? opt : opt.label;
        const optBadge = typeof opt === "object" ? opt.count : undefined;
        const isActive = optValue === value;

        return (
          <button
            key={optValue}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange?.(optValue)}
            className={cn(
              "tap-clean relative rounded-full font-medium transition-colors duration-150 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0",
              fullWidth ? "flex-1 px-2.5 md:px-3" : "px-3.5 md:px-3",
              size === "sm"
                ? "min-h-[44px] md:min-h-0 md:py-1 text-[12px] md:text-[11.5px]"
                : "min-h-[44px] md:min-h-0 md:py-1.5 text-xs",
              isActive
                ? "text-[#141416]"
                : "text-[#5C5C60] hover:text-[#141416]"
            )}
          >
            {isActive &&
              (prefersReduced ? (
                <span className={pill} />
              ) : (
                <motion.span
                  layoutId={`${groupId}-active-pill`}
                  transition={TACTILE_SPRING}
                  style={{ willChange: "transform" }}
                  className={pill}
                />
              ))}

            <span className="relative z-10 inline-flex items-center gap-1.5">
              <span>{optLabel}</span>
              {optBadge !== undefined && (
                <span
                  className={cn(
                    "font-mono text-[11px] tabular-nums text-[#5C5C60]"
                  )}
                >
                  {optBadge}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
