import React, { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { EXIT_EASE, TACTILE_SPRING } from "../../utils/motion";
import { cn } from "../../utils/format";

/**
 * Adaptive Modal & Drawer optimized for 60fps across Desktop (Tauri WebKitGTK/WebView2)
 * and Mobile WebViews:
 * - Backdrop and dialog are SIBLINGS (dialog never inherits backdrop opacity).
 * - Uses flat dim scrim (`bg-black/30`) instead of full-screen `backdrop-blur` to avoid
 *   expensive per-frame viewport resampling.
 * - Pure GPU-composited transform curves (`duration: 0.16–0.22s`) with zero spring tail jitter.
 */

const MODAL_ENTER = { duration: 0.18, ease: [0.22, 1, 0.36, 1] };
const SHEET_ENTER = { duration: 0.24, ease: [0.22, 1, 0.36, 1] };
const SCRIM_ENTER = { duration: 0.16, ease: "easeOut" };
const SCRIM_EXIT = { duration: 0.13, ease: "easeIn" };

function useIsMobileViewport() {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return isMobile;
}

function useOverlayBehavior(open, onClose) {
  useEffect(() => {
    if (!open) return;

    const root = document.body;
    const isScrollable = document.documentElement.scrollHeight > window.innerHeight + 2;
    const prevOverflow = root.style.overflow;
    if (isScrollable) {
      root.style.overflow = "hidden";
    }

    function onKey(e) {
      if (e.key === "Escape") onClose?.();
    }
    window.addEventListener("keydown", onKey);

    return () => {
      if (isScrollable) {
        root.style.overflow = prevOverflow;
      }
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);
}

function SheetHandle() {
  return (
    <div className="pt-2.5 pb-1 flex justify-center md:hidden shrink-0" aria-hidden="true">
      <span className="w-10 h-1 rounded-full bg-[#D4D4D8]" />
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidth = "max-w-lg",
  overlayClassName = "z-50",
  className = "",
}) {
  useOverlayBehavior(open, onClose);
  const isMobile = useIsMobileViewport();
  const prefersReduced = useReducedMotion();

  const dialogInitial = prefersReduced
    ? { opacity: 0 }
    : isMobile
    ? { y: "100%" }
    : { opacity: 0, scale: 0.97, y: 12 };

  const dialogAnimate = prefersReduced
    ? { opacity: 1, transition: { duration: 0.12 } }
    : isMobile
    ? { y: 0, transition: SHEET_ENTER }
    : { opacity: 1, scale: 1, y: 0, transition: MODAL_ENTER };

  const dialogExit = prefersReduced
    ? { opacity: 0, transition: { duration: 0.1 } }
    : isMobile
    ? { y: "100%", transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } }
    : { opacity: 0, scale: 0.98, y: 8, transition: EXIT_EASE };

  return (
    <AnimatePresence>
      {open && (
        <div
          key="modal-root"
          className={cn(
            "fixed inset-0 flex items-end md:items-center justify-center p-0 md:p-4",
            overlayClassName
          )}
        >
          {/* Sibling Backdrop (flat dim scrim — zero backdrop-blur resampling lag!) */}
          <motion.div
            key="modal-scrim"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: SCRIM_ENTER }}
            exit={{ opacity: 0, transition: SCRIM_EXIT }}
            onMouseDown={() => onClose?.()}
            style={{ willChange: "opacity" }}
            className="fixed inset-0 bg-black/30"
          />

          {/* Sibling Opaque Dialog Panel (crisp from frame 1, never inherits scrim opacity) */}
          <motion.div
            key="modal-panel"
            role="dialog"
            aria-modal="true"
            initial={dialogInitial}
            animate={dialogAnimate}
            exit={dialogExit}
            style={{
              willChange: "transform, opacity",
              transform: "translateZ(0)",
              backfaceVisibility: "hidden",
            }}
            className={cn(
              "relative z-10 w-full bg-white rounded-t-[28px] rounded-b-none md:rounded-[24px]",
              "shadow-[0_-8px_28px_rgba(0,0,0,0.08)] md:shadow-[0_20px_48px_rgba(0,0,0,0.14)]",
              "flex flex-col max-h-[90dvh] md:max-h-[88vh] overflow-hidden",
              maxWidth,
              className
            )}
          >
            <SheetHandle />

            <div className="flex items-start justify-between gap-4 px-5 md:px-6 pt-3 md:pt-6 pb-4 border-b border-[#EFEFEF] shrink-0">
              <div className="min-w-0">
                <h2 className="text-[17px] font-semibold text-[#141416] leading-snug">
                  {title}
                </h2>
                {subtitle && (
                  <p className="text-[12.5px] text-[#8E8E93] mt-0.5 leading-snug">
                    {subtitle}
                  </p>
                )}
              </div>
              <motion.button
                type="button"
                onClick={onClose}
                whileTap={prefersReduced ? undefined : { scale: 0.9 }}
                transition={TACTILE_SPRING}
                className="tap-clean w-11 h-11 md:w-8 md:h-8 rounded-full bg-[#F1F1F1] hover:bg-[#E5E5E5] text-[#5C5C60] hover:text-[#141416] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" strokeWidth={1.85} />
              </motion.button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 md:px-6 py-4 md:py-5 overscroll-contain">
              {children}
            </div>

            {footer && (
              <div className="px-5 md:px-6 pt-3.5 pb-[max(16px,env(safe-area-inset-bottom,0px))] md:py-4 border-t border-[#EFEFEF] bg-[#F9F9F9] flex flex-wrap items-center justify-end gap-2.5 shrink-0">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  widthClass = "md:max-w-[460px]",
  className = "",
}) {
  useOverlayBehavior(open, onClose);
  const isMobile = useIsMobileViewport();
  const prefersReduced = useReducedMotion();

  const drawerInitial = prefersReduced
    ? { opacity: 0 }
    : isMobile
    ? { y: "100%" }
    : { x: "100%" };

  const drawerAnimate = prefersReduced
    ? { opacity: 1, transition: { duration: 0.12 } }
    : { x: 0, y: 0, transition: SHEET_ENTER };

  const drawerExit = prefersReduced
    ? { opacity: 0, transition: { duration: 0.1 } }
    : isMobile
    ? { y: "100%", transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } }
    : { x: "100%", transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } };

  return (
    <AnimatePresence>
      {open && (
        <div
          key="drawer-root"
          className="fixed inset-0 z-50 flex items-end md:items-stretch justify-center md:justify-end p-0 md:p-3"
        >
          {/* Sibling Backdrop */}
          <motion.div
            key="drawer-scrim"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: SCRIM_ENTER }}
            exit={{ opacity: 0, transition: SCRIM_EXIT }}
            onMouseDown={() => onClose?.()}
            style={{ willChange: "opacity" }}
            className="fixed inset-0 bg-black/30"
          />

          {/* Sibling Opaque Drawer Panel */}
          <motion.div
            key="drawer-panel"
            role="dialog"
            aria-modal="true"
            initial={drawerInitial}
            animate={drawerAnimate}
            exit={drawerExit}
            style={{
              willChange: "transform",
              transform: "translateZ(0)",
              backfaceVisibility: "hidden",
            }}
            className={cn(
              "relative z-10 w-full h-auto max-h-[92dvh] md:h-full md:max-h-none bg-white",
              "rounded-t-[28px] rounded-b-none md:rounded-[24px]",
              "shadow-[0_-8px_28px_rgba(0,0,0,0.08)] md:shadow-[0_20px_48px_rgba(0,0,0,0.14)]",
              "flex flex-col overflow-hidden",
              widthClass,
              className
            )}
          >
            <SheetHandle />

            <div className="flex items-start justify-between gap-4 px-5 md:px-6 pt-3 md:pt-6 pb-4 border-b border-[#EFEFEF] shrink-0">
              <div className="min-w-0">
                <h2 className="text-[17px] font-semibold text-[#141416] leading-snug">
                  {title}
                </h2>
                {subtitle && (
                  <p className="text-[12.5px] text-[#8E8E93] mt-0.5 leading-snug">
                    {subtitle}
                  </p>
                )}
              </div>
              <motion.button
                type="button"
                onClick={onClose}
                whileTap={prefersReduced ? undefined : { scale: 0.9 }}
                transition={TACTILE_SPRING}
                className="tap-clean w-11 h-11 md:w-8 md:h-8 rounded-full bg-[#F1F1F1] hover:bg-[#E5E5E5] text-[#5C5C60] hover:text-[#141416] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" strokeWidth={1.85} />
              </motion.button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 md:px-6 py-4 md:py-5 overscroll-contain">
              {children}
            </div>

            {footer && (
              <div className="px-5 md:px-6 pt-3.5 pb-[max(16px,env(safe-area-inset-bottom,0px))] md:py-4 border-t border-[#EFEFEF] bg-[#F9F9F9] flex flex-wrap items-center justify-end gap-2.5 shrink-0">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
