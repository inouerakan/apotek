import React from "react";
import { cn } from "../../utils/format";

const STATUS_STYLES = {
  success: "bg-[#EAF7EE] text-[#166534]",
  warning: "bg-[#FFF3EB] text-[#A85010]",
  danger: "bg-[#FEECEC] text-[#B91C1C]",
  muted: "bg-[#EFEFEF] text-[#5C5C60]",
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

const PRESCRIPTION_STATUS_MAP = {
  ACTIVE: { label: "Aktif", tone: "success" },
  EXHAUSTED: { label: "Habis", tone: "warning" },
  EXPIRED: { label: "Kedaluwarsa", tone: "danger" },
  ARCHIVED: { label: "Arsip", tone: "muted" },
};

/**
 * Prescription lifecycle badge (v2: Aktif, Habis, Kedaluwarsa, Arsip).
 */
export function PrescriptionStatusBadge({ status = "ACTIVE", className = "" }) {
  const key = String(status || "ACTIVE").toUpperCase();
  const meta = PRESCRIPTION_STATUS_MAP[key] || {
    label: status,
    tone: "neutral",
  };
  return (
    <StatusBadge tone={meta.tone} className={className}>
      {meta.label}
    </StatusBadge>
  );
}

const TRANSACTION_STATUS_MAP = {
  COMPLETED: { label: "Valid", tone: "success", mono: false },
  VOIDED: { label: "VOID", tone: "danger", mono: true },
};

/**
 * Dispensing transaction status badge (v2: Valid, VOID).
 */
export function TransactionStatusBadge({ status = "COMPLETED", className = "" }) {
  const key = String(status || "COMPLETED").toUpperCase();
  const meta = TRANSACTION_STATUS_MAP[key] || {
    label: status,
    tone: "neutral",
    mono: false,
  };
  return (
    <StatusBadge
      tone={meta.tone}
      className={cn(meta.mono && "font-mono tracking-wide font-semibold", className)}
    >
      {meta.label}
    </StatusBadge>
  );
}

/**
 * Quota ratio pill e.g. "7 / 10" or "7 / 10 Tab" (from 03-components-tactile.png & COMPONENT_SPECS.md).
 * Accepts either children or structured props { remaining, initial, unit }.
 */
export function QuotaBadge({ remaining, initial, unit, children, className = "" }) {
  const hasStructured = remaining !== undefined && initial !== undefined;
  const isZero = hasStructured && Number(remaining) <= 0;

  return (
    <span
      className={cn(
        "inline-flex items-center font-mono text-xs font-medium px-2.5 py-1 rounded-full tabular-nums whitespace-nowrap",
        isZero
          ? "bg-[#EFEFEF] text-[#8E8E93]"
          : "bg-[#F1F1F1] text-[#141416]",
        className
      )}
    >
      {hasStructured
        ? `${remaining} / ${initial}${unit ? ` ${unit}` : ""}`
        : children}
    </span>
  );
}

/**
 * Legacy copy/visit tag preserved for compatibility.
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
          : tone === "muted"
          ? "bg-[#EFEFEF] text-[#5C5C60]"
          : "bg-white text-[#5C5C60] shadow-[0_1px_2px_rgba(0,0,0,0.03)]",
        className
      )}
    >
      {Icon && <Icon className="w-3 h-3" strokeWidth={2} />}
      {children}
    </span>
  );
}
