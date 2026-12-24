import React from "react";
import { cn } from "../../utils/format";

const VARIANTS = {
  primary:
    "bg-[#18181A] text-white hover:bg-black active:scale-[0.99] rounded-full px-5 h-10 text-sm font-medium",
  secondary:
    "bg-white text-[#141416] border border-[#E3E3E3] hover:bg-[#F5F5F5] active:scale-[0.99] rounded-full px-5 h-10 text-sm font-medium",
  soft:
    "bg-[#F1F1F1] text-[#141416] hover:bg-[#E8E8E8] active:scale-[0.99] rounded-full px-4 h-10 text-sm font-medium",
  danger:
    "bg-[#FEECEC] text-[#B91C1C] hover:bg-[#FDD8D8] active:scale-[0.99] rounded-full px-4 h-10 text-sm font-medium",
  ghost:
    "bg-transparent text-[#5C5C60] hover:bg-[#F1F1F1] hover:text-[#141416] rounded-full px-3 h-9 text-sm font-medium",
  icon:
    "w-10 h-10 rounded-full bg-white text-[#141416] hover:bg-[#F5F5F5] active:scale-[0.97] p-0 shrink-0",
  "icon-soft":
    "w-10 h-10 rounded-full bg-[#F1F1F1] text-[#141416] hover:bg-[#E8E8E8] active:scale-[0.97] p-0 shrink-0",
  "icon-sm":
    "w-8 h-8 rounded-full bg-[#F1F1F1] text-[#141416] hover:bg-[#E8E8E8] active:scale-[0.97] p-0 shrink-0",
};

const SIZES = {
  sm: "h-8 px-3.5 text-xs",
  md: "",
  lg: "h-11 px-6 text-sm",
};

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  type = "button",
  disabled = false,
  children,
  ...props
}) {
  const isIcon = variant.startsWith("icon");
  return (
    <button
      type={type}
      disabled={disabled}
      className={cn(
        "inline-flex items-center justify-center gap-2 transition-all duration-150 cursor-pointer select-none whitespace-nowrap",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-[#18181A]/20",
        "disabled:opacity-45 disabled:pointer-events-none",
        VARIANTS[variant] || VARIANTS.primary,
        !isIcon && SIZES[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}
