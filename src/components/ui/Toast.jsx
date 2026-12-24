import React from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { cn } from "../../utils/format";

const TONE_STYLES = {
  success: {
    wrap: "bg-[#18181A] text-white",
    icon: CheckCircle2,
    iconColor: "text-[#86EFAC]",
  },
  error: {
    wrap: "bg-[#B91C1C] text-white",
    icon: AlertCircle,
    iconColor: "text-[#FEE2E2]",
  },
  info: {
    wrap: "bg-white text-[#141416] border border-[#E3E3E3]",
    icon: Info,
    iconColor: "text-[#E07028]",
  },
};

/**
 * Unified Toast notification component supporting success, error, and info tones.
 */
export function Toast({ message, tone = "success", onClose }) {
  if (!message) return null;
  const style = TONE_STYLES[tone] || TONE_STYLES.success;
  const Icon = style.icon;

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "fixed bottom-6 right-6 z-50 max-w-md flex items-center gap-2.5 pl-4 pr-3 py-2.5 rounded-full shadow-[0_12px_32px_rgba(0,0,0,0.16)] text-[13px] font-medium transition-all",
        style.wrap
      )}
    >
      <Icon className={cn("w-4 h-4 shrink-0", style.iconColor)} strokeWidth={2} />
      <span className="leading-snug">{message}</span>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="ml-1 opacity-70 hover:opacity-100 transition-opacity cursor-pointer"
          aria-label="Tutup notifikasi"
        >
          <X className="w-3.5 h-3.5" strokeWidth={2} />
        </button>
      )}
    </div>
  );
}
