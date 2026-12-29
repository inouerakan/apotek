import React from "react";
import { ArrowUpRight } from "lucide-react";
import { cn } from "../../utils/format";

export function Card({ className = "", children, ...props }) {
  return (
    <div
      className={cn(
        "bg-white rounded-[24px] p-5 md:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.025)]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardActionCircle({
  icon: Icon = ArrowUpRight,
  onClick,
  title,
  variant = "soft",
  className = "",
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className={cn(
        "tap-clean w-11 h-11 md:w-9 md:h-9 rounded-full flex items-center justify-center transition-colors shrink-0 cursor-pointer",
        variant === "soft"
          ? "bg-[#F1F1F1] text-[#141416] hover:bg-[#E8E8E8]"
          : "bg-white border border-[#EFEFEF] text-[#141416] hover:bg-[#F5F5F5]",
        className
      )}
    >
      <Icon className="w-4 h-4" strokeWidth={1.75} />
    </button>
  );
}

/**
 * Stacked list container matching COMPOUND 1 / MENU 1 in 03-components-tactile.png
 */
export function TactileListCard({ className = "", children }) {
  return (
    <div
      className={cn(
        "bg-white rounded-[20px] border border-[#EFEFEF] divide-y divide-[#EFEFEF] overflow-hidden",
        className
      )}
    >
      {children}
    </div>
  );
}
