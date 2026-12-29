import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useAnimationControls, useReducedMotion } from "motion/react";
import { Lock, Minus, Plus } from "lucide-react";
import { FAST_EASE, SHAKE_KEYFRAMES, SHAKE_TRANSITION, TACTILE_SPRING } from "../../utils/motion";
import { cn, formatNumber, fromQtyInput, toQtyInput } from "../../utils/format";

/**
 * Pengatur jumlah berbentuk pil (02-components-forms.png). `precision` adalah jumlah desimal satuan obat:
 * 0 untuk tablet, 1 atau lebih untuk mL dan gram. Bergetar sebentar saat jumlah melewati `max`.
 */
export function Stepper({
  value = 0,
  onChange,
  min = 0,
  max = 99_999_999,
  step = 1,
  precision = 0,
  label = "Jumlah",
  unit,
  disabled = false,
  lockedLabel = "Habis",
  error,
  className = "",
}) {
  const prefersReduced = useReducedMotion();
  const shakeControls = useAnimationControls();
  const wasOver = useRef(false);
  /** Teks selama diketik, supaya "12," tidak langsung berubah menjadi "12". */
  const [draft, setDraft] = useState(null);

  const amount = Number(value) || 0;
  const isLocked = disabled || (max <= 0 && min === 0);
  const isOver = !isLocked && amount > max;
  const suffix = unit ? ` ${unit}` : "";
  const message =
    error ||
    (isOver && `Paling banyak ${formatNumber(max)}${suffix}`) ||
    (!isLocked && amount < min && `Paling sedikit ${formatNumber(min)}${suffix}`) ||
    "";

  useEffect(() => {
    if (isOver && !wasOver.current && !prefersReduced) {
      shakeControls.start({ x: SHAKE_KEYFRAMES, transition: SHAKE_TRANSITION });
    }
    wasOver.current = isOver;
  }, [isOver, prefersReduced, shakeControls]);

  function change(next) {
    setDraft(null);
    // Pembulatan ke presisi satuan menghilangkan sisa biner, misalnya 0,1 + 0,2.
    onChange?.(Number(Math.min(max, Math.max(min, next)).toFixed(precision)));
  }

  function type(event) {
    const text = event.target.value;
    const parsed = text === "" ? 0 : fromQtyInput(text, precision);
    if (parsed === null) return;
    setDraft(text);
    onChange?.(parsed);
  }

  if (isLocked) {
    return (
      <div
        className={cn(
          "bg-[#EFEFEF] text-[#5C5C60] rounded-full h-11 md:h-10 px-3.5 inline-flex items-center justify-center gap-1.5 select-none text-xs font-medium",
          className
        )}
      >
        <Lock className="w-3.5 h-3.5" strokeWidth={1.9} aria-hidden="true" />
        <span>{lockedLabel}</span>
      </div>
    );
  }

  const stepButton = (direction, Icon, name, blocked) => (
    <motion.button
      type="button"
      onClick={() => change(amount + direction * step)}
      disabled={blocked}
      whileTap={blocked || prefersReduced ? undefined : { scale: 0.9 }}
      transition={TACTILE_SPRING}
      className={cn(
        "tap-clean w-11 h-11 md:w-8 md:h-8 rounded-full flex items-center justify-center transition-colors disabled:opacity-35",
        message ? "text-[#B91C1C] hover:bg-white/70" : "text-[#5C5C60] hover:text-[#141416] hover:bg-white/80"
      )}
      aria-label={`${name} ${label}`}
    >
      <Icon className="w-4 h-4 md:w-3.5 md:h-3.5" strokeWidth={2} aria-hidden="true" />
    </motion.button>
  );

  return (
    <div className={cn("inline-flex flex-col gap-1", className)}>
      <motion.div
        animate={shakeControls}
        className={cn(
          "rounded-full h-12 md:h-10 px-0.5 md:px-1 inline-flex items-center justify-between gap-1 select-none transition-colors duration-150",
          message ? "bg-[#FEECEC] ring-2 ring-[#B91C1C]/30" : "bg-[#F1F1F1]"
        )}
      >
        {stepButton(-1, Minus, "Kurangi", amount <= min)}
        <input
          type="text"
          inputMode={precision ? "decimal" : "numeric"}
          value={draft ?? toQtyInput(amount)}
          onChange={type}
          onFocus={(event) => event.target.select()}
          onBlur={() => setDraft(null)}
          aria-invalid={Boolean(message) || undefined}
          aria-label={unit ? `${label} (${unit})` : label}
          className={cn(
            "min-w-0 flex-1 bg-transparent text-center font-mono text-base md:text-sm font-medium tabular-nums rounded-md",
            precision ? "w-[7ch]" : "w-[5ch]",
            message ? "text-[#B91C1C]" : "text-[#141416]"
          )}
        />
        {stepButton(1, Plus, "Tambah", amount >= max)}
      </motion.div>

      <AnimatePresence>
        {message && (
          <motion.p
            role="alert"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={FAST_EASE}
            className="text-[11.5px] font-medium text-[#B91C1C] leading-snug px-1"
          >
            {message}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
