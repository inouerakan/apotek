import React, { useState } from "react";
import { CalendarDays } from "lucide-react";
import { Card } from "../ui";
import { formatRupiah } from "../../utils/format";

/**
 * 7-day diagonal-hatch vertical bar chart matching "Occupation" in 01-layout-fullpage.png.
 * Displays tablets dispensed per day with peak highlighted in terracotta hatch + floating pill badge.
 */
export function WeeklyVolumeCard({ days = [] }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  const totalTablets = days.reduce((s, d) => s + (Number(d.tablets) || 0), 0);
  const avgTablets = days.length ? Math.round(totalTablets / days.length) : 0;
  const maxTablets = Math.max(...days.map((d) => d.tablets), 1);

  const peakIdx = days.reduce(
    (best, d, i, arr) => (d.tablets >= (arr[best]?.tablets || 0) ? i : best),
    0
  );
  const activeIdx = hoverIdx !== null ? hoverIdx : peakIdx;

  return (
    <Card className="flex flex-col h-full justify-between">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-[17px] font-medium text-[#141416] tracking-[-0.01em]">
              Volume Penebusan
            </h3>
            <div className="text-[12px] text-[#8E8E93] mt-2">Rata-rata / hari</div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-[24px] font-medium font-mono text-[#141416] tabular-nums leading-none">
                {avgTablets}
              </span>
              <span className="text-[12px] font-mono text-[#8E8E93]">tab</span>
            </div>
          </div>
          <div className="w-9 h-9 rounded-full bg-[#F5F5F5] text-[#5C5C60] flex items-center justify-center shrink-0">
            <CalendarDays className="w-4 h-4" strokeWidth={1.75} />
          </div>
        </div>
      </div>

      <div
        className="mt-6 flex items-end justify-between gap-2 h-[148px] pt-8"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {days.map((d, i) => {
          const isActive = i === activeIdx;
          const heightPct = d.tablets === 0 ? 10 : Math.max(18, (d.tablets / maxTablets) * 100);
          return (
            <div
              key={d.date}
              onMouseEnter={() => setHoverIdx(i)}
              className="flex-1 flex flex-col items-center justify-end h-full gap-2 cursor-pointer group"
            >
              <div className="relative w-full flex-1 flex items-end justify-center">
                {isActive && (
                  <div
                    className="absolute -top-7 left-1/2 -translate-x-1/2 z-10 px-2 py-0.5 rounded-full bg-[#E07028] text-white font-mono text-[10.5px] font-semibold tabular-nums whitespace-nowrap shadow-[0_2px_8px_rgba(224,112,40,0.28)]"
                    title={`${d.label}: ${d.tablets} tab · ${formatRupiah(d.revenue)}`}
                  >
                    {d.tablets} tab
                  </div>
                )}
                <div
                  style={{ height: `${heightPct}%` }}
                  className={
                    isActive
                      ? "w-full rounded-[12px] bg-[#E07028] bg-hatch-accent transition-all duration-200"
                      : "w-full rounded-[12px] bg-hatch-muted group-hover:bg-[#DDDDDF] transition-all duration-200"
                  }
                />
              </div>
              <span
                className={
                  isActive
                    ? "text-[11px] font-medium text-[#141416]"
                    : "text-[11px] text-[#8E8E93]"
                }
              >
                {d.weekday}
              </span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
