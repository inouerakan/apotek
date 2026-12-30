import React, { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { formatDateWIB, fromDateInput, getWibTodayISO, toDateInput } from "../../utils/dates";
import { cn } from "../../utils/format";
import { FieldWrapper } from "./Input";

const WEEKDAYS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const isoOf = (year, month, day) =>
  `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

/**
 * Kalender kecil gaya 03-components-tactile.png: kartu putih, angka monospace, lingkaran hitam pada tanggal terpilih.
 * "Hari ini" selalu menurut WIB, bukan zona waktu perangkat.
 */
export function MinimalCalendar({ value, onChange, min, max, className = "" }) {
  const today = getWibTodayISO();
  const [view, setView] = useState(() => {
    const [year, month] = (value || today).split("-").map(Number);
    return { year, month: month - 1 };
  });

  const firstWeekday = new Date(Date.UTC(view.year, view.month, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(view.year, view.month + 1, 0)).getUTCDate();
  const isOutside = (iso) => Boolean((min && iso < min) || (max && iso > max));

  function shift(months) {
    setView(({ year, month }) => {
      const index = year * 12 + month + months;
      return { year: Math.floor(index / 12), month: index % 12 };
    });
  }

  const navButton = (months, Icon, label) => (
    <button
      type="button"
      onClick={() => shift(months)}
      className="tap-clean w-10 h-10 md:w-8 md:h-8 rounded-full hover:bg-[#F1F1F1] text-[#141416] flex items-center justify-center transition-colors"
      aria-label={label}
    >
      <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
    </button>
  );

  return (
    <div
      className={cn(
        "w-[min(304px,calc(100vw-48px))] md:w-[292px] bg-white rounded-[22px] p-4 md:p-5 shadow-[0_12px_32px_rgba(0,0,0,0.08)] border border-[#EFEFEF] select-none",
        className
      )}
    >
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center">
          {navButton(-12, ChevronsLeft, "Tahun sebelumnya")}
          {navButton(-1, ChevronLeft, "Bulan sebelumnya")}
        </div>
        <div className="text-[13.5px] font-medium text-[#141416]" aria-live="polite">
          {MONTHS[view.month]} <span className="font-mono">{view.year}</span>
        </div>
        <div className="flex items-center">
          {navButton(1, ChevronRight, "Bulan berikutnya")}
          {navButton(12, ChevronsRight, "Tahun berikutnya")}
        </div>
      </div>

      <div className="grid grid-cols-7 gap-y-1 text-center mb-1.5" aria-hidden="true">
        {WEEKDAYS.map((weekday) => (
          <div key={weekday} className="text-[11px] font-medium text-[#5C5C60]">
            {weekday}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-1 text-center">
        {Array.from({ length: daysInMonth }, (_, index) => {
          const iso = isoOf(view.year, view.month, index + 1);
          return (
            <button
              key={iso}
              type="button"
              onClick={() => onChange?.(iso)}
              disabled={isOutside(iso)}
              aria-label={formatDateWIB(iso)}
              aria-pressed={iso === value}
              style={index === 0 ? { gridColumnStart: firstWeekday + 1 } : undefined}
              className={cn(
                "tap-clean w-9 h-9 md:w-8 md:h-8 mx-auto rounded-full font-mono text-[12.5px] tabular-nums flex items-center justify-center transition-colors disabled:opacity-30",
                iso === value
                  ? "bg-black text-white font-semibold"
                  : iso === today
                  ? "bg-[#FFF3EB] text-[#A85010] font-semibold hover:bg-[#FFE6D5]"
                  : "text-[#141416] hover:bg-[#F1F1F1]"
              )}
            >
              {index + 1}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-end pt-3 mt-2 border-t border-[#EFEFEF]">
        <button
          type="button"
          onClick={() => onChange?.(today)}
          disabled={isOutside(today)}
          className="tap-clean h-11 md:h-8 px-4 rounded-full bg-black text-white text-[12px] font-medium hover:bg-[#262629] transition-colors disabled:opacity-40"
        >
          Hari ini
        </button>
      </div>
    </div>
  );
}

/** "25122026" menjadi "25/12/2026" selama diketik. */
const mask = (text) =>
  text
    .replace(/\D/g, "")
    .slice(0, 8)
    .replace(/^(\d{2})(\d)/, "$1/$2")
    .replace(/^(\d{2}\/\d{2})(\d)/, "$1/$2");

/**
 * Isian tanggal HH/BB/TTTT yang bisa diketik atau dipilih dari kalender. `value` berupa YYYY-MM-DD atau "".
 * Tanggal yang belum lengkap menahan pengiriman formulir lewat validasi bawaan browser.
 */
export function DateField({
  label,
  value,
  onChange,
  error,
  helper,
  min,
  max,
  floating = false,
  align = "left",
  className = "",
  inputClassName = "bg-[#F1F1F1]",
  ...props
}) {
  const [draft, setDraft] = useState(null);
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const inputRef = useRef(null);

  const problem =
    draft === null || draft === ""
      ? ""
      : draft.length < 10
      ? "Tulis tanggal lengkap: HH/BB/TTTT."
      : "Tanggal ini tidak ada atau di luar batas.";

  useEffect(() => {
    inputRef.current?.setCustomValidity(problem);
  }, [problem]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("mousedown", closeOutside);
    return () => document.removeEventListener("mousedown", closeOutside);
  }, [open]);

  function type(event) {
    const text = mask(event.target.value);
    const iso = text.length === 10 ? fromDateInput(text) : null;
    const accepted = iso && !(min && iso < min) && !(max && iso > max);
    setDraft(accepted ? null : text);
    onChange?.(accepted ? iso : "");
  }

  return (
    <div
      ref={rootRef}
      className={cn("relative", className)}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.nativeEvent.stopPropagation();
        setOpen(false);
      }}
    >
      <FieldWrapper label={label} helper={helper} error={error || (draft?.length === 10 ? problem : "")}>
        {(attributes) => (
          <div className="relative flex items-center">
            <input
              {...attributes}
              ref={inputRef}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="HH/BB/TTTT"
              value={draft ?? toDateInput(value)}
              onChange={type}
              className={cn(
                "w-full h-11 rounded-full pl-3.5 md:pl-4 pr-10 md:pr-12 font-mono text-base md:text-[13px] text-[#141416] tabular-nums placeholder:text-[#8E8E93]",
                "transition-colors focus:bg-[#EFEFEF] disabled:opacity-50",
                error ? "ring-2 ring-[#B91C1C]/30 bg-[#FEECEC]/60" : inputClassName
              )}
              {...props}
            />
            <button
              type="button"
              onClick={() => setOpen((current) => !current)}
              disabled={props.disabled}
              aria-label={`Pilih ${label?.toLowerCase() ?? "tanggal"} dari kalender`}
              aria-expanded={open}
              className="tap-clean absolute right-0 w-11 h-11 rounded-full flex items-center justify-center text-[#5C5C60] hover:text-[#141416] transition-colors disabled:opacity-40"
            >
              <CalendarDays className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        )}
      </FieldWrapper>

      {open && (
        <div
          className={cn(
            "mt-2 max-w-[calc(100vw-2rem)]",
            floating && "absolute top-full z-40",
            floating && (align === "right" ? "right-0 left-auto" : "left-0")
          )}
        >
          <MinimalCalendar
            value={value}
            min={min}
            max={max}
            onChange={(iso) => {
              setDraft(null);
              setOpen(false);
              onChange?.(iso);
            }}
          />
        </div>
      )}
    </div>
  );
}
