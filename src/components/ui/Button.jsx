import React from "react";
import { motion, useReducedMotion } from "motion/react";
import { Loader2 } from "lucide-react";
import { useConnection } from "../../hooks/useApp";
import { TACTILE_SPRING } from "../../utils/motion";
import { cn } from "../../utils/format";

const VARIANTS = {
  primary:
    "bg-[#18181A] text-white hover:bg-black rounded-full px-5 h-11 md:h-10 text-sm font-medium",
  secondary:
    "bg-white text-[#141416] border border-[#E3E3E3] hover:bg-[#F5F5F5] rounded-full px-5 h-11 md:h-10 text-sm font-medium",
  soft:
    "bg-[#F1F1F1] text-[#141416] hover:bg-[#E8E8E8] rounded-full px-4 h-11 md:h-10 text-sm font-medium",
  danger:
    "bg-[#FEECEC] text-[#B91C1C] hover:bg-[#FDD8D8] rounded-full px-4 h-11 md:h-10 text-sm font-medium",
  ghost:
    "bg-transparent text-[#5C5C60] hover:bg-[#F1F1F1] hover:text-[#141416] rounded-full px-3 h-11 md:h-9 text-sm font-medium",
  "icon-primary":
    "w-11 h-11 md:w-10 md:h-10 rounded-full bg-[#18181A] text-white hover:bg-black p-0 shrink-0",
  icon:
    "w-11 h-11 md:w-10 md:h-10 rounded-full bg-white text-[#141416] hover:bg-[#F5F5F5] p-0 shrink-0",
  "icon-soft":
    "w-11 h-11 md:w-10 md:h-10 rounded-full bg-[#F1F1F1] text-[#141416] hover:bg-[#E8E8E8] p-0 shrink-0",
  "icon-sm":
    "w-11 h-11 md:w-8 md:h-8 rounded-full bg-[#F1F1F1] text-[#141416] hover:bg-[#E8E8E8] p-0 shrink-0",
};

const SIZES = {
  sm: "h-11 md:h-8 px-4 md:px-3.5 text-xs",
  md: "",
  lg: "h-12 md:h-11 px-6 text-sm",
};

/** `write` menandai aksi yang mengubah data: otomatis mati selama server tidak terjangkau. */
export function Button({
  variant = "primary",
  size = "md",
  className = "",
  type = "button",
  disabled = false,
  loading = false,
  write = false,
  children,
  ...props
}) {
  const { online } = useConnection();
  const blocked = write && !online;
  const prefersReduced = useReducedMotion();
  const isIcon = variant.startsWith("icon");
  const isDisabled = disabled || loading || blocked;

  return (
    <motion.button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      title={blocked ? "Server tidak terjangkau" : undefined}
      whileTap={isDisabled || prefersReduced ? undefined : { scale: 0.95 }}
      transition={TACTILE_SPRING}
      className={cn(
        "tap-clean inline-flex items-center justify-center gap-2 transition-colors duration-150 select-none whitespace-nowrap",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-[#18181A]/20",
        "disabled:opacity-45 disabled:cursor-not-allowed",
        VARIANTS[variant] || VARIANTS.primary,
        !isIcon && SIZES[size],
        className
      )}
      {...props}
    >
      {loading ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin shrink-0" strokeWidth={2} />
          {!isIcon && children}
        </>
      ) : (
        children
      )}
    </motion.button>
  );
}
