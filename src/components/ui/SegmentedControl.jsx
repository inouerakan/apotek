import React, { useId } from "react";
import { motion, useReducedMotion } from "motion/react";
import { TACTILE_SPRING } from "../../utils/motion";
import { cn } from "../../utils/format";

/**
 * Liquid SegmentedControl matching 15M | 30M | 1H | 4H | 1D from 02-components-forms.png.
 * Uses unique `useId()` layoutId per instance so the white pill glides smoothly across tabs.
 */
export function SegmentedControl({
  options = [],
  value,
  onChange,
  size = "md",
  fullWidth = false,
  className = "",
}) {
  const groupId = useId();
  const prefersReduced = useReducedMotion();

  return (
    <div
      className={cn(
        "bg-[#F1F1F1] p-1 rounded-full inline-flex items-center gap-0.5 select-none max-w-full overflow-x-auto no-scrollbar",
        fullWidth && "w-full",
        className
      )}
      role="tablist"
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
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange?.(optValue)}
            className={cn(
              "tap-clean relative rounded-full font-medium transition-colors duration-150 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0",
              fullWidth && "flex-1",
              size === "sm"
                ? "px-3.5 md:px-3 min-h-[44px] md:min-h-0 md:py-1 text-[12px] md:text-[11.5px]"
                : "px-3.5 min-h-[44px] md:min-h-0 md:py-1.5 text-xs",
              isActive
                ? "text-[#141416]"
                : "text-[#5C5C60] hover:text-[#141416]"
            )}
          >
            {isActive &&
              (prefersReduced ? (
                <span className="absolute inset-0 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)]" />
              ) : (
                <motion.span
                  layoutId={`${groupId}-active-pill`}
                  transition={TACTILE_SPRING}
                  style={{ willChange: "transform" }}
                  className="absolute inset-0 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)]"
                />
              ))}

            <span className="relative z-10 inline-flex items-center gap-1.5">
              <span>{optLabel}</span>
              {optBadge !== undefined && (
                <span
                  className={cn(
                    "font-mono text-[10.5px] tabular-nums",
                    isActive ? "text-[#8E8E93]" : "text-[#8E8E93]/80"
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
