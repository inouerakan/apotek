import React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { EXIT_EASE, FAST_EASE, TACTILE_SPRING } from "../../utils/motion";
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
 * Unified Toast notification with AnimatePresence spring entrance/exit.
 * Tidak menutupi tombol: di ponsel letaknya di atas karena dialog muncul dari bawah, di layar lebar di kiri karena
 * panel detail ada di kanan.
 */
export function Toast({ message, tone = "success", onClose }) {
  const prefersReduced = useReducedMotion();
  const style = TONE_STYLES[tone] || TONE_STYLES.success;
  const Icon = style.icon;

  return (
    <AnimatePresence>
      {message && (
        <motion.div
          key="app-toast"
          role={tone === "error" ? "alert" : "status"}
          initial={
            prefersReduced
              ? { opacity: 0 }
              : { opacity: 0, y: 18, scale: 0.94 }
          }
          animate={
            prefersReduced
              ? { opacity: 1 }
              : { opacity: 1, y: 0, scale: 1 }
          }
          exit={
            prefersReduced
              ? { opacity: 0, transition: EXIT_EASE }
              : { opacity: 0, y: 12, scale: 0.96, transition: EXIT_EASE }
          }
          transition={prefersReduced ? FAST_EASE : TACTILE_SPRING}
          style={{ willChange: "transform, opacity" }}
          className={cn(
            "fixed left-4 right-4 md:left-6 md:right-auto md:max-w-md mx-auto md:mx-0 z-[60]",
            "top-[calc(72px+env(safe-area-inset-top,0px))] md:top-auto md:bottom-6",
            "flex items-center gap-2.5 pl-4 pr-3 py-2.5 rounded-full shadow-[0_12px_32px_rgba(0,0,0,0.16)] text-[13px] font-medium",
            style.wrap
          )}
        >
          <Icon className={cn("w-4 h-4 shrink-0", style.iconColor)} strokeWidth={2} />
          <span className="leading-snug flex-1 min-w-0">{message}</span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="tap-clean ml-1 w-10 h-10 md:w-7 md:h-7 rounded-full flex items-center justify-center opacity-75 hover:opacity-100 transition-opacity cursor-pointer shrink-0"
              aria-label="Tutup notifikasi"
            >
              <X className="w-3.5 h-3.5" strokeWidth={2} />
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
