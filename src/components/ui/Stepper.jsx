import React from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "../../utils/format";

/**
 * Stepper component with 2 variants from COMPONENT_SPECS.md:
 * - "compact": soft-filled pill bar (02-components-forms.png)
 * - "card": tactile white mini card with large monospace numeral (03-components-tactile.png)
 */
export function Stepper({
  value = 0,
  onChange,
  min = 0,
  max = 99999,
  step = 1,
  variant = "compact",
  label,
  unit,
  disabled = false,
  className = "",
}) {
  const numericVal = Number(value) || 0;

  function clamp(next) {
    return Math.min(max, Math.max(min, next));
  }

  function decrement() {
    if (disabled) return;
    onChange?.(clamp(numericVal - step));
  }

  function increment() {
    if (disabled) return;
    onChange?.(clamp(numericVal + step));
  }

  function handleInput(e) {
    const raw = e.target.value.replace(/[^0-9]/g, "");
    if (raw === "") {
      onChange?.(min);
      return;
    }
    onChange?.(clamp(parseInt(raw, 10)));
  }

  if (variant === "card") {
    return (
      <div
        className={cn(
          "bg-white border border-[#EFEFEF] rounded-[20px] p-4 flex flex-col items-center gap-3",
          disabled && "opacity-50 pointer-events-none",
          className
        )}
      >
        {label && (
          <span className="text-[11px] font-medium text-[#8E8E93] tracking-wide uppercase">
            {label}
          </span>
        )}
        <div className="flex items-baseline justify-center gap-1">
          <input
            type="text"
            inputMode="numeric"
            value={numericVal}
            onChange={handleInput}
            className="w-[4ch] bg-transparent text-center font-mono text-3xl font-medium tracking-tight text-[#141416] tabular-nums focus:outline-none"
            aria-label={label || "Nilai"}
          />
          {unit && <span className="text-xs font-mono text-[#8E8E93]">{unit}</span>}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={decrement}
            disabled={numericVal <= min}
            className="w-9 h-9 rounded-full bg-[#F1F1F1] hover:bg-[#E5E5E5] active:scale-95 text-[#141416] flex items-center justify-center transition disabled:opacity-35 cursor-pointer"
            aria-label="Kurangi"
          >
            <Minus className="w-4 h-4" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={increment}
            disabled={numericVal >= max}
            className="w-9 h-9 rounded-full bg-[#F1F1F1] hover:bg-[#E5E5E5] active:scale-95 text-[#141416] flex items-center justify-center transition disabled:opacity-35 cursor-pointer"
            aria-label="Tambah"
          >
            <Plus className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "bg-[#F1F1F1] rounded-full h-10 px-2.5 inline-flex items-center gap-2.5 select-none",
        disabled && "opacity-50 pointer-events-none",
        className
      )}
    >
      <button
        type="button"
        onClick={decrement}
        disabled={numericVal <= min}
        className="w-6 h-6 rounded-full flex items-center justify-center text-[#5C5C60] hover:text-[#141416] hover:bg-white/70 transition disabled:opacity-35 cursor-pointer"
        aria-label="Kurangi"
      >
        <Minus className="w-3.5 h-3.5" strokeWidth={2} />
      </button>
      <input
        type="text"
        inputMode="numeric"
        value={numericVal}
        onChange={handleInput}
        className="w-[3.5ch] bg-transparent text-center font-mono text-sm font-medium text-[#141416] tabular-nums focus:outline-none"
        aria-label={label || "Nilai"}
      />
      <button
        type="button"
        onClick={increment}
        disabled={numericVal >= max}
        className="w-6 h-6 rounded-full flex items-center justify-center text-[#5C5C60] hover:text-[#141416] hover:bg-white/70 transition disabled:opacity-35 cursor-pointer"
        aria-label="Tambah"
      >
        <Plus className="w-3.5 h-3.5" strokeWidth={2} />
      </button>
    </div>
  );
}
