import React from "react";
import { cn } from "../../utils/format";

const STATUS_STYLES = {
  success: "bg-[#EAF7EE] text-[#166534]",
  warning: "bg-[#FFF3EB] text-[#A85010]",
  danger: "bg-[#FEECEC] text-[#B91C1C]",
  neutral: "bg-[#F1F1F1] text-[#5C5C60]",
  dark: "bg-[#18181A] text-white",
  white: "bg-white text-[#5C5C60]",
};

export function StatusBadge({ tone = "neutral", className = "", children }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium whitespace-nowrap leading-snug",
        STATUS_STYLES[tone] || STATUS_STYLES.neutral,
        className
      )}
    >
      {children}
    </span>
  );
}

/**
 * Quota ratio pill e.g. "40/120" or "Sisa 80" (from 03-components-tactile.png)
 */
export function QuotaBadge({ children, className = "" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center font-mono text-xs font-medium px-2.5 py-1 rounded-full bg-[#F1F1F1] text-[#141416] tabular-nums whitespace-nowrap",
        className
      )}
    >
      {children}
    </span>
  );
}

/**
 * Copy resep / visit label tag e.g. "C1-L001", "Awal", "Hanya Konsul"
 */
export function CopyTag({ label, className = "" }) {
  const isConsultOnly = String(label).toLowerCase().includes("konsul");
  const isInitial = String(label).toLowerCase() === "awal";
  return (
    <span
      className={cn(
        "inline-flex items-center font-mono text-[11px] font-medium px-2.5 py-0.5 rounded-full whitespace-nowrap",
        isConsultOnly
          ? "bg-[#F1F1F1] text-[#5C5C60]"
          : isInitial
          ? "bg-[#EAF7EE] text-[#166534]"
          : "bg-[#FFF3EB] text-[#A85010]",
        className
      )}
    >
      {label}
    </span>
  );
}

/**
 * Small white pill beside KPI numerals on warm canvas (matching 01-layout-fullpage.png)
 */
export function KpiBadge({ icon: Icon, tone = "white", className = "", children }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap tabular-nums",
        tone === "warning"
          ? "bg-[#FFF3EB] text-[#A85010]"
          : tone === "danger"
          ? "bg-[#FEECEC] text-[#B91C1C]"
          : tone === "success"
          ? "bg-[#EAF7EE] text-[#166534]"
          : "bg-white text-[#5C5C60] shadow-[0_1px_2px_rgba(0,0,0,0.03)]",
        className
      )}
    >
      {Icon && <Icon className="w-3 h-3" strokeWidth={2} />}
      {children}
    </span>
  );
}
