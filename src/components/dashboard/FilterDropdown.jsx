import React, { useState, useRef, useEffect } from "react";
import { ChevronDown, Check } from "lucide-react";
import { cn } from "../../utils/format";

/**
 * White pill dropdown filter matching "Filter Location" / "Filter Date" in 01-layout-fullpage.png
 */
export function FilterDropdown({
  icon: Icon,
  label,
  options = [],
  value,
  onChange,
  variant = "white",
  className = "",
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    function handleClickOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [open]);

  const current = options.find((o) => o.value === value);

  return (
    <div ref={ref} className={cn("relative inline-block", className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "h-10 px-4 rounded-full inline-flex items-center gap-2 text-[13px] font-medium transition-colors cursor-pointer select-none whitespace-nowrap",
          variant === "white"
            ? "bg-white text-[#141416] hover:bg-[#F7F7F7] shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
            : "bg-[#F5F5F5] text-[#141416] hover:bg-[#ECECEC]"
        )}
      >
        {Icon && <Icon className="w-4 h-4 text-[#5C5C60]" strokeWidth={1.75} />}
        <span>{current?.label || label}</span>
        <ChevronDown
          className={cn(
            "w-3.5 h-3.5 text-[#5C5C60] transition-transform duration-150",
            open && "rotate-180"
          )}
          strokeWidth={1.75}
        />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 min-w-[180px] bg-white rounded-[18px] p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.08)] border border-[#EFEFEF] z-40">
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange?.(opt.value);
                  setOpen(false);
                }}
                className={cn(
                  "w-full flex items-center justify-between gap-3 px-3 py-2 rounded-[12px] text-[13px] text-left transition-colors cursor-pointer",
                  active
                    ? "bg-[#F1F1F1] text-[#141416] font-medium"
                    : "text-[#5C5C60] hover:bg-[#F9F9F9] hover:text-[#141416]"
                )}
              >
                <span>{opt.label}</span>
                {active && <Check className="w-3.5 h-3.5 text-[#141416]" strokeWidth={2} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
