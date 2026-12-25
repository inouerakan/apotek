import React, { useEffect, useState } from "react";
import { Card, SegmentedControl } from "../ui";
import { cn } from "../../utils/format";

/**
 * DispensingTrendCard — Hatched vertical bar chart inspired by Occupation/Reports
 * in 01-layout-fullpage.png. Supports 7d & 30d ranges and touch-friendly bar selection.
 */
export function DispensingTrendCard({
  series = [],
  range = "7d",
  onRangeChange,
  totalTransactions = 0,
  totalUnits = 0,
}) {
  const [activeIndex, setActiveIndex] = useState(() =>
    series.length > 0 ? series.length - 1 : 0
  );

  // Highlight highest-volume day (or latest day if all 0) when series updates
  useEffect(() => {
    if (!series.length) {
      setActiveIndex(0);
      return;
    }
    let peakIdx = series.length - 1;
    let peakVal = -1;
    for (let i = 0; i < series.length; i++) {
      const val = Number(series[i].units) || 0;
      if (val >= peakVal) {
        peakVal = val;
        peakIdx = i;
      }
    }
    setActiveIndex(peakIdx);
  }, [series]);

  const maxUnits = Math.max(
    1,
    ...series.map((d) => Number(d.units) || 0)
  );
  const activeDay = series[activeIndex] || series[series.length - 1];
  const is30d = range === "30d";

  return (
    <Card className="p-5 md:p-6 flex flex-col justify-between gap-5 h-full">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2.5 min-w-0">
          <h2 className="text-[18px] font-medium tracking-[-0.015em] text-[#141416]">
            Tren Pengambilan
          </h2>
          <div className="flex flex-wrap items-end gap-6">
            <div>
              <div className="text-[11.5px] text-[#8E8E93]">Transaksi Valid</div>
              <div className="font-mono text-[22px] md:text-[24px] font-medium text-[#141416] tabular-nums leading-tight mt-0.5">
                {totalTransactions}
              </div>
            </div>
            <div>
              <div className="text-[11.5px] text-[#8E8E93]">Total Unit Diambil</div>
              <div className="font-mono text-[22px] md:text-[24px] font-medium text-[#141416] tabular-nums leading-tight mt-0.5">
                {totalUnits}
              </div>
            </div>
          </div>
        </div>

        <SegmentedControl
          size="sm"
          value={range}
          onChange={onRangeChange}
          options={[
            { value: "7d", label: "7 Hari" },
            { value: "30d", label: "30 Hari" },
          ]}
        />
      </div>

      {/* Selected Day Info Strip (clear on mobile & desktop without hover dependency) */}
      {activeDay && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] bg-[#F9F9F9] border border-[#EFEFEF] px-3.5 py-2.5 text-[12px]">
          <div className="flex items-center gap-2 font-mono text-[#141416] font-medium">
            <span className="w-2 h-2 rounded-full bg-[#E07028]" />
            <span>
              {activeDay.weekday}, {activeDay.label}
            </span>
          </div>
          <div className="flex items-center gap-3 font-mono tabular-nums text-[#5C5C60]">
            <span>
              <strong className="text-[#141416]">{activeDay.transactions}</strong> tx
            </span>
            <span>
              <strong className="text-[#A85010]">{activeDay.units}</strong> unit
            </span>
            {activeDay.voided > 0 && (
              <span className="text-[#B91C1C]">
                <strong>{activeDay.voided}</strong> void
              </span>
            )}
          </div>
        </div>
      )}

      {/* Hatched Vertical Bars */}
      <div className="pt-7">
        <div
          className={cn(
            "flex items-end h-[180px] md:h-[200px]",
            is30d ? "gap-1" : "gap-2.5 md:gap-3.5"
          )}
        >
          {series.map((day, idx) => {
            const units = Number(day.units) || 0;
            const heightPct =
              units > 0 ? Math.max(12, Math.round((units / maxUnits) * 100)) : 6;
            const isActive = idx === activeIndex;
            const showLabel =
              !is30d ||
              idx === 0 ||
              idx === series.length - 1 ||
              idx % 5 === 0;

            return (
              <button
                key={day.date}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`${day.label}: ${day.transactions} transaksi, ${units} unit`}
                className="tap-clean group relative flex-1 min-w-0 h-full flex flex-col justify-end items-center focus:outline-none cursor-pointer"
              >
                {/* Floating terracotta badge above active bar (from 01-layout-fullpage.png) */}
                {isActive && (
                  <span className="absolute -top-7 left-1/2 -translate-x-1/2 z-10 px-2 py-0.5 rounded-full bg-[#E07028] text-white font-mono text-[10.5px] font-semibold whitespace-nowrap shadow-[0_2px_8px_rgba(224,112,40,0.35)] tabular-nums">
                    {units} unit
                  </span>
                )}

                <div
                  className={cn(
                    "w-full flex-1 flex items-end overflow-hidden",
                    is30d ? "rounded-t-[6px]" : "rounded-t-[12px] md:rounded-t-[14px]"
                  )}
                >
                  <div
                    style={{
                      transform: `translateY(${100 - heightPct}%)`,
                      willChange: "transform",
                    }}
                    className={cn(
                      "w-full h-full transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
                      is30d ? "rounded-t-[6px]" : "rounded-t-[12px] md:rounded-t-[14px]",
                      isActive
                        ? "bg-[#E07028] bg-hatch-accent"
                        : units > 0
                        ? "bg-hatch-muted group-hover:bg-[#E0E0E0]"
                        : "bg-[#F3F3F3]"
                    )}
                  />
                </div>

                <span
                  className={cn(
                    "mt-2 font-mono text-[10px] md:text-[11px] tabular-nums whitespace-nowrap h-4 leading-4",
                    isActive ? "text-[#141416] font-semibold" : "text-[#8E8E93]"
                  )}
                >
                  {showLabel ? (is30d ? day.date.slice(8) : day.weekday) : ""}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </Card>
  );
}
