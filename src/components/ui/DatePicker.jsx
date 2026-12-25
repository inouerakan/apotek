import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, CalendarDays } from "lucide-react";
import { cn, formatDateMedium, toISODate } from "../../utils/format";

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

/**
 * MinimalCalendar matching the bottom-left tactile calendar in 03-components-tactile.png:
 * White rounded-[22px] card, monospace date grid, solid black selected circle, black pill action button.
 */
export function MinimalCalendar({ value, onChange, onClose, className = "" }) {
  const parsed = value ? new Date(`${value}T00:00:00`) : new Date();
  const [viewYear, setViewYear] = useState(parsed.getFullYear());
  const [viewMonth, setViewMonth] = useState(parsed.getMonth());

  const firstDay = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const todayStr = toISODate(new Date());

  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  function prevMonth() {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function selectDay(day) {
    const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(
      day
    ).padStart(2, "0")}`;
    onChange?.(iso);
    onClose?.();
  }

  function selectToday() {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    onChange?.(todayStr);
    onClose?.();
  }

  return (
    <div
      className={cn(
        "w-[min(304px,calc(100vw-48px))] md:w-[292px] bg-white rounded-[22px] p-4 md:p-5 shadow-[0_12px_32px_rgba(0,0,0,0.08)] border border-[#EFEFEF] select-none",
        className
      )}
    >
      {/* Top month navigation */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={prevMonth}
            className="tap-clean w-10 h-10 md:w-8 md:h-8 rounded-full hover:bg-[#F1F1F1] text-[#141416] flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Bulan sebelumnya"
          >
            <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={nextMonth}
            className="tap-clean w-10 h-10 md:w-8 md:h-8 rounded-full hover:bg-[#F1F1F1] text-[#141416] flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Bulan berikutnya"
          >
            <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
        <div className="text-[13.5px] font-medium text-[#141416]">
          {MONTHS[viewMonth]} <span className="font-mono">{viewYear}</span>
        </div>
      </div>

      {/* Weekday headers */}
      <div className="grid grid-cols-7 gap-y-1 text-center mb-1.5">
        {WEEKDAYS.map((wd) => (
          <div key={wd} className="text-[11px] font-medium text-[#8E8E93]">
            {wd}
          </div>
        ))}
      </div>

      {/* Monospace date grid */}
      <div className="grid grid-cols-7 gap-y-1 text-center">
        {cells.map((day, idx) => {
          if (day === null) return <div key={`empty-${idx}`} />;
          const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(
            day
          ).padStart(2, "0")}`;
          const isSelected = iso === value;
          const isToday = iso === todayStr;

          return (
            <button
              key={iso}
              type="button"
              onClick={() => selectDay(day)}
              className={cn(
                "tap-clean w-9 h-9 md:w-8 md:h-8 mx-auto rounded-full font-mono text-[12.5px] tabular-nums flex items-center justify-center transition-colors cursor-pointer",
                isSelected
                  ? "bg-black text-white font-semibold"
                  : isToday
                  ? "bg-[#FFF3EB] text-[#A85010] font-semibold hover:bg-[#FFE6D5]"
                  : "text-[#141416] hover:bg-[#F1F1F1]"
              )}
            >
              {day}
            </button>
          );
        })}
      </div>

      {/* Footer action pill matching 03-components-tactile.png */}
      <div className="flex items-center justify-between pt-4 mt-2 border-t border-[#EFEFEF]">
        <span className="text-[11px] font-mono text-[#8E8E93] tabular-nums">
          {value || todayStr}
        </span>
        <button
          type="button"
          onClick={selectToday}
          className="tap-clean h-11 md:h-8 px-4 rounded-full bg-black text-white text-[12px] font-medium hover:bg-[#262629] transition-colors cursor-pointer"
        >
          Hari Ini
        </button>
      </div>
    </div>
  );
}

/**
 * Soft-filled pill DatePicker field that opens MinimalCalendar popover.
 */
export function DatePickerField({
  label,
  value,
  onChange,
  helper,
  align = "left",
  className = "",
}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    function handleOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleOutside);
      return () => document.removeEventListener("mousedown", handleOutside);
    }
  }, [open]);

  return (
    <div ref={wrapperRef} className={cn("relative flex flex-col gap-1.5", className)}>
      {label && (
        <label className="text-[13px] font-medium text-[#141416] px-0.5 leading-tight">
          {label}
        </label>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "w-full h-11 rounded-full bg-[#F1F1F1] px-4 flex items-center justify-between gap-2 text-sm text-[#141416] transition-colors cursor-pointer",
          "hover:bg-[#E8E8E8] focus:outline-none focus:ring-2 focus:ring-[#18181A]/15"
        )}
      >
        <span className="inline-flex items-center gap-2 font-mono text-[13px] tabular-nums">
          <CalendarDays className="w-4 h-4 text-[#5C5C60]" strokeWidth={1.75} />
          {value ? formatDateMedium(value) : "Pilih tanggal"}
        </span>
      </button>
      {helper && <p className="text-[12px] text-[#8E8E93] px-1">{helper}</p>}

      {open && (
        <div
          className={cn(
            "absolute top-[calc(100%+8px)] z-50",
            align === "right" ? "left-0 lg:left-auto lg:right-0" : "left-0"
          )}
        >
          <MinimalCalendar
            value={value}
            onChange={onChange}
            onClose={() => setOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
