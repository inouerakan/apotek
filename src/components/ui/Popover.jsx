import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EXIT_EASE, POPOVER_ENTER, TACTILE_SPRING } from "../../utils/motion";
import { cn } from "../../utils/format";

/**
 * Lightweight GPU-only Tooltip Icon Button (zero SVG filters).
 * Animates only `opacity`, `scale`, `x`/`y`.
 */
export function TooltipButton({
  icon: Icon,
  label,
  onClick,
  placement = "right", // "right" (Left Rail) | "bottom" (Top Nav)
  iconClassName = "",
  buttonClassName = "",
  spin = false,
  ariaLabel,
  ariaCurrent,
}) {
  const prefersReduced = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  const isOpen = hovered || focused;
  const isRight = placement === "right";

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <motion.button
        type="button"
        onClick={onClick}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        aria-label={ariaLabel || label}
        aria-current={ariaCurrent}
        whileTap={prefersReduced ? undefined : { scale: 0.93 }}
        transition={TACTILE_SPRING}
        className={cn(
          "tap-clean w-10 h-10 rounded-full bg-white text-[#5C5C60] hover:text-[#141416] hover:bg-[#F8F8F8]",
          "shadow-[0_1px_3px_rgba(0,0,0,0.05)] flex items-center justify-center transition-colors cursor-pointer",
          "focus:outline-none focus-visible:ring-2 focus-visible:ring-[#18181A]/20",
          buttonClassName
        )}
      >
        <Icon
          className={cn("w-[18px] h-[18px]", spin && "animate-spin", iconClassName)}
          strokeWidth={1.75}
        />
      </motion.button>

      <AnimatePresence>
        {isOpen && (
          <motion.span
            role="tooltip"
            initial={
              prefersReduced
                ? { opacity: 0 }
                : isRight
                ? { opacity: 0, scale: 0.96, x: -4 }
                : { opacity: 0, scale: 0.96, y: -4 }
            }
            animate={
              prefersReduced
                ? { opacity: 1 }
                : { opacity: 1, scale: 1, x: 0, y: 0 }
            }
            exit={
              prefersReduced
                ? { opacity: 0, transition: EXIT_EASE }
                : isRight
                ? { opacity: 0, scale: 0.96, x: -4, transition: EXIT_EASE }
                : { opacity: 0, scale: 0.96, y: -4, transition: EXIT_EASE }
            }
            transition={POPOVER_ENTER}
            style={{ willChange: "transform, opacity" }}
            className={cn(
              "pointer-events-none absolute z-40 px-3 py-1.5 rounded-full whitespace-nowrap",
              "bg-white text-[#141416] text-[12px] font-medium border border-[#EFEFEF] shadow-[0_6px_18px_rgba(0,0,0,0.08)]",
              isRight
                ? "left-[calc(100%+10px)] top-1/2 -translate-y-1/2"
                : "top-[calc(100%+8px)] left-1/2 -translate-x-1/2"
            )}
          >
            {label}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}

const SCREEN_MARGIN = 8;

/** Panel rata kanan bisa keluar dari tepi kiri layar sempit; geser secukupnya. */
function keepOnScreen(panel) {
  if (!panel) return;
  const hidden = SCREEN_MARGIN - (panel.parentElement.getBoundingClientRect().right - panel.offsetWidth);
  if (hidden > 0) panel.style.right = `${-hidden}px`;
}

/**
 * Lightweight GPU-only Popover / Dropdown (zero SVG filters, zero ResizeObserver).
 * Automatically cleans up `mousedown` and `keydown` listeners on close/unmount.
 */
export function Popover({
  open,
  onOpenChange,
  trigger,
  surface = "white", // "white" | "dark"
  align = "right", // "left" | "right"
  panelWidth = 240,
  gap = 8,
  panelClassName = "",
  wrapperClassName = "",
  children,
}) {
  const prefersReduced = useReducedMotion();
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return;

    function handleOutside(e) {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        onOpenChange?.(false);
      }
    }
    function handleKey(e) {
      if (e.key === "Escape") onOpenChange?.(false);
    }

    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [open, onOpenChange]);

  const isDark = surface === "dark";
  const isRight = align === "right";

  return (
    <div ref={rootRef} className={cn("relative inline-flex", wrapperClassName)}>
      {trigger}

      <AnimatePresence>
        {open && (
          <motion.div
            ref={isRight ? keepOnScreen : undefined}
            role="menu"
            initial={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.96, y: -4 }
            }
            animate={
              prefersReduced
                ? { opacity: 1 }
                : { opacity: 1, scale: 1, y: 0 }
            }
            exit={
              prefersReduced
                ? { opacity: 0, transition: EXIT_EASE }
                : { opacity: 0, scale: 0.96, y: -4, transition: EXIT_EASE }
            }
            transition={POPOVER_ENTER}
            style={{
              width: panelWidth,
              top: `calc(100% + ${gap}px)`,
              transformOrigin: isRight ? "top right" : "top left",
              willChange: "transform, opacity",
            }}
            className={cn(
              "absolute z-40 rounded-[20px] p-1.5",
              isRight ? "right-0" : "left-0",
              isDark
                ? "bg-[#18181A] border border-white/10 shadow-[0_14px_34px_rgba(0,0,0,0.22)]"
                : "bg-white border border-[#EFEFEF] shadow-[0_14px_32px_rgba(0,0,0,0.1)]",
              panelClassName
            )}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
