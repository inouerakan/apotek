import React, { useEffect, useRef } from "react";
import { AnimatePresence, motion, useAnimationControls, useReducedMotion } from "motion/react";
import { Lock, Minus, Plus } from "lucide-react";
import {
  FAST_EASE,
  SHAKE_KEYFRAMES,
  SHAKE_TRANSITION,
  TACTILE_SPRING,
} from "../../utils/motion";
import { cn } from "../../utils/format";

/**
 * Stepper component with 2 variants from COMPONENT_SPECS.md:
 * - "compact": soft-filled pill bar (02-components-forms.png)
 * - "card": tactile white mini card with large monospace numeral (03-components-tactile.png)
 *
 * Motion upgrades:
 * - Tactile tap feedback on `-` / `+`
 * - Short horizontal shake when user enters a quantity exceeding `max`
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
  lockedLabel = "Habis",
  error,
  showError = true,
  clampOnInput = false,
  className = "",
}) {
  const prefersReduced = useReducedMotion();
  const shakeControls = useAnimationControls();
  const prevOverRef = useRef(false);

  const numericVal = value === "" ? 0 : Number(value);
  const safeNumeric = Number.isFinite(numericVal) ? numericVal : 0;
  const isLocked = disabled || (max !== undefined && max <= 0 && min === 0);
  const isOverLimit = !isLocked && max !== undefined && safeNumeric > max;
  const isBelowMin = !isLocked && safeNumeric < min;

  useEffect(() => {
    if (isOverLimit && !prevOverRef.current && !prefersReduced) {
      shakeControls.start({ x: SHAKE_KEYFRAMES, transition: SHAKE_TRANSITION });
    }
    prevOverRef.current = isOverLimit;
  }, [isOverLimit, prefersReduced, shakeControls]);

  const errorMessage =
    error ||
    (isOverLimit
      ? `Melebihi sisa limit (maks. ${max}${unit ? ` ${unit}` : ""})`
      : isBelowMin
      ? `Minimal ${min}${unit ? ` ${unit}` : ""}`
      : "");

  function clamp(next) {
    return Math.min(max, Math.max(min, next));
  }

  function decrement() {
    if (isLocked) return;
    onChange?.(clamp(safeNumeric - step));
  }

  function increment() {
    if (isLocked) return;
    if (safeNumeric >= max && !prefersReduced) {
      shakeControls.start({ x: [0, -3, 3, 0], transition: { duration: 0.2 } });
      return;
    }
    onChange?.(clamp(safeNumeric + step));
  }

  function handleInput(e) {
    if (isLocked) return;
    const raw = e.target.value.replace(/[^0-9]/g, "");
    if (raw === "") {
      onChange?.(min);
      return;
    }
    const parsed = parseInt(raw, 10);
    onChange?.(clampOnInput ? clamp(parsed) : parsed);
  }

  if (variant === "card") {
    return (
      <div className={cn("flex flex-col items-center gap-1.5", className)}>
        <motion.div
          animate={shakeControls}
          className={cn(
            "w-full bg-white border rounded-[20px] p-4 flex flex-col items-center gap-3 transition-colors duration-150",
            isLocked
              ? "border-[#EFEFEF] bg-[#F9F9F9] opacity-75"
              : errorMessage
              ? "border-[#B91C1C]/35 ring-2 ring-[#B91C1C]/20 bg-[#FEECEC]/50"
              : "border-[#EFEFEF]"
          )}
        >
          {label && (
            <span className="text-[11px] font-medium text-[#8E8E93] tracking-wide uppercase">
              {label}
            </span>
          )}

          {isLocked ? (
            <div className="py-2 flex flex-col items-center gap-1.5 text-[#8E8E93]">
              <div className="w-10 h-10 rounded-full bg-[#EFEFEF] flex items-center justify-center">
                <Lock className="w-4 h-4" strokeWidth={1.8} />
              </div>
              <span className="text-xs font-medium text-[#5C5C60]">{lockedLabel}</span>
            </div>
          ) : (
            <>
              <div className="flex items-baseline justify-center gap-1">
                <input
                  type="text"
                  inputMode="numeric"
                  value={safeNumeric}
                  onChange={handleInput}
                  aria-invalid={Boolean(errorMessage) || undefined}
                  aria-label={label || "Jumlah"}
                  className={cn(
                    "w-[4ch] bg-transparent text-center font-mono text-3xl font-medium tracking-tight tabular-nums focus:outline-none",
                    errorMessage ? "text-[#B91C1C]" : "text-[#141416]"
                  )}
                />
                {unit && (
                  <span className="text-xs font-mono text-[#8E8E93]">{unit}</span>
                )}
              </div>
              <div className="flex items-center gap-2.5">
                <motion.button
                  type="button"
                  onClick={decrement}
                  disabled={safeNumeric <= min}
                  whileTap={safeNumeric <= min || prefersReduced ? undefined : { scale: 0.9 }}
                  transition={TACTILE_SPRING}
                  className="tap-clean w-11 h-11 md:w-9 md:h-9 rounded-full bg-[#F1F1F1] hover:bg-[#E5E5E5] text-[#141416] flex items-center justify-center transition-colors disabled:opacity-35 cursor-pointer"
                  aria-label="Kurangi"
                >
                  <Minus className="w-4 h-4" strokeWidth={1.9} />
                </motion.button>
                <motion.button
                  type="button"
                  onClick={increment}
                  disabled={safeNumeric >= max}
                  whileTap={safeNumeric >= max || prefersReduced ? undefined : { scale: 0.9 }}
                  transition={TACTILE_SPRING}
                  className="tap-clean w-11 h-11 md:w-9 md:h-9 rounded-full bg-[#F1F1F1] hover:bg-[#E5E5E5] text-[#141416] flex items-center justify-center transition-colors disabled:opacity-35 cursor-pointer"
                  aria-label="Tambah"
                >
                  <Plus className="w-4 h-4" strokeWidth={1.9} />
                </motion.button>
              </div>
            </>
          )}
        </motion.div>

        <AnimatePresence>
          {showError && errorMessage && (
            <motion.p
              role="alert"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={FAST_EASE}
              className="text-[11.5px] font-medium text-[#B91C1C] text-center leading-snug px-1"
            >
              {errorMessage}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div className={cn("inline-flex flex-col gap-1", className)}>
      {isLocked ? (
        <div className="bg-[#EFEFEF] text-[#5C5C60] rounded-full h-11 md:h-10 px-3.5 inline-flex items-center justify-center gap-1.5 select-none text-xs font-medium">
          <Lock className="w-3.5 h-3.5 text-[#8E8E93]" strokeWidth={1.9} />
          <span>{lockedLabel}</span>
        </div>
      ) : (
        <motion.div
          animate={shakeControls}
          className={cn(
            "rounded-full h-12 md:h-10 px-1 inline-flex items-center gap-1 select-none transition-colors duration-150",
            errorMessage
              ? "bg-[#FEECEC] ring-2 ring-[#B91C1C]/30"
              : "bg-[#F1F1F1]"
          )}
        >
          <motion.button
            type="button"
            onClick={decrement}
            disabled={safeNumeric <= min}
            whileTap={safeNumeric <= min || prefersReduced ? undefined : { scale: 0.9 }}
            transition={TACTILE_SPRING}
            className={cn(
              "tap-clean w-10 h-10 md:w-8 md:h-8 rounded-full flex items-center justify-center transition-colors disabled:opacity-35 cursor-pointer",
              errorMessage
                ? "text-[#B91C1C] hover:bg-white/70"
                : "text-[#5C5C60] hover:text-[#141416] hover:bg-white/80"
            )}
            aria-label="Kurangi"
          >
            <Minus className="w-4 h-4 md:w-3.5 md:h-3.5" strokeWidth={2} />
          </motion.button>
          <input
            type="text"
            inputMode="numeric"
            value={safeNumeric}
            onChange={handleInput}
            aria-invalid={Boolean(errorMessage) || undefined}
            aria-label={label || "Jumlah"}
            className={cn(
              "w-[4ch] bg-transparent text-center font-mono text-base md:text-sm font-medium tabular-nums focus:outline-none",
              errorMessage ? "text-[#B91C1C]" : "text-[#141416]"
            )}
          />
          <motion.button
            type="button"
            onClick={increment}
            disabled={safeNumeric >= max}
            whileTap={safeNumeric >= max || prefersReduced ? undefined : { scale: 0.9 }}
            transition={TACTILE_SPRING}
            className={cn(
              "tap-clean w-10 h-10 md:w-8 md:h-8 rounded-full flex items-center justify-center transition-colors disabled:opacity-35 cursor-pointer",
              errorMessage
                ? "text-[#B91C1C] hover:bg-white/70"
                : "text-[#5C5C60] hover:text-[#141416] hover:bg-white/80"
            )}
            aria-label="Tambah"
          >
            <Plus className="w-4 h-4 md:w-3.5 md:h-3.5" strokeWidth={2} />
          </motion.button>
        </motion.div>
      )}

      <AnimatePresence>
        {showError && errorMessage && (
          <motion.p
            role="alert"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={FAST_EASE}
            className="text-[11.5px] font-medium text-[#B91C1C] leading-snug px-1"
          >
            {errorMessage}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
