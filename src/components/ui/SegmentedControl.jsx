import React from "react";
import { cn } from "../../utils/format";

/**
 * SegmentedControl matching 15M | 30M | 1H | 4H | 1D from 02-components-forms.png
 */
export function SegmentedControl({
  options = [],
  value,
  onChange,
  size = "md",
  className = "",
}) {
  return (
    <div
      className={cn(
        "bg-[#F1F1F1] p-1 rounded-full inline-flex items-center gap-0.5 select-none",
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
              "rounded-full font-medium transition-all duration-150 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap",
              size === "sm" ? "px-3 py-1 text-[11.5px]" : "px-3.5 py-1.5 text-xs",
              isActive
                ? "bg-white text-[#141416] shadow-[0_1px_3px_rgba(0,0,0,0.06)]"
                : "text-[#5C5C60] hover:text-[#141416]"
            )}
          >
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
          </button>
        );
      })}
    </div>
  );
}
