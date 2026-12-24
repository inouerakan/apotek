import React, { useState, useMemo, useRef, useEffect } from "react";
import { SlidersHorizontal, TrendingUp, ReceiptText } from "lucide-react";
import { Card } from "../ui";
import { FilterDropdown } from "./FilterDropdown";
import { formatRupiah, formatRupiahCompact } from "../../utils/format";

/**
 * Signature slanted diagonal-line ribbon chart inspired by "Reports" in 01-layout-fullpage.png.
 * Uses ResizeObserver so SVG stays 1:1 pixel-accurate (no stretched dots or text labels).
 */
export function RevenueTrendChart({
  series = [],
  totalMedicineRevenue = 0,
  totalConsultFee = 0,
  period,
  onPeriodChange,
  periodOptions = [],
}) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const containerRef = useRef(null);
  const [chartWidth, setChartWidth] = useState(680);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const nextW = Math.round(entries[0]?.contentRect?.width || 680);
      if (nextW > 120) setChartWidth(nextW);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const width = chartWidth;
  const height = 212;
  const padX = 26;
  const padTop = 26;
  const padBottom = 34;
  const plotW = Math.max(100, width - padX * 2);
  const plotH = height - padTop - padBottom;

  const { topPoints, bottomPoints, hatches, xLabels } = useMemo(() => {
    if (!series.length) {
      return { topPoints: [], bottomPoints: [], hatches: [], xLabels: [] };
    }

    const maxRev = Math.max(...series.map((s) => s.revenue), 100000);
    const maxScale = maxRev * 1.15;

    const getX = (i) =>
      series.length === 1 ? width / 2 : padX + (i / (series.length - 1)) * plotW;

    const getYTop = (val) => padTop + plotH - (val / maxScale) * plotH * 0.88 - 10;
    const getYBot = (val) => {
      // Subtle lower baseline representing consultation fee / activity proportion
      const ratio = Math.min(1, val / (maxScale * 0.65));
      return padTop + plotH - ratio * (plotH * 0.28) - 4;
    };

    const topPts = series.map((d, i) => ({
      x: getX(i),
      y: getYTop(d.revenue),
      data: d,
    }));

    const botPts = series.map((d, i) => ({
      x: getX(i),
      y: getYBot(d.consultRevenue + d.transactions * 18000),
      data: d,
    }));

    // Linear interpolation helper for crisp diagonal strokes between top and bottom curves
    const lerpY = (pts, x) => {
      if (pts.length === 1) return pts[0].y;
      for (let i = 0; i < pts.length - 1; i++) {
        if (x >= pts[i].x && x <= pts[i + 1].x) {
          const span = pts[i + 1].x - pts[i].x || 1;
          const t = (x - pts[i].x) / span;
          return pts[i].y + (pts[i + 1].y - pts[i].y) * t;
        }
      }
      return pts[pts.length - 1].y;
    };

    const lines = [];
    const step = 9;
    for (let x = padX; x <= width - padX; x += step) {
      const y1 = lerpY(topPts, x);
      const x2 = Math.min(width - padX, x + 11);
      const y2 = lerpY(botPts, x2);
      lines.push({ x1: x, y1, x2, y2, midX: (x + x2) / 2 });
    }

    // Limit x-axis labels to max 7 evenly spaced ticks so labels never collide
    const maxLabels = Math.min(7, Math.max(3, Math.floor(width / 92)));
    const labelStep = series.length > maxLabels ? Math.ceil(series.length / maxLabels) : 1;
    const labels = topPts.filter(
      (_, i) => i % labelStep === 0 || i === topPts.length - 1
    );

    return { topPoints: topPts, bottomPoints: botPts, hatches: lines, xLabels: labels };
  }, [series, width, plotW, plotH]);

  const activePoint = hoverIdx !== null ? topPoints[hoverIdx] : null;
  const activeBottom = hoverIdx !== null ? bottomPoints[hoverIdx] : null;

  // Position tooltip smartly inside chart bounds
  const tooltipLeftPct = activePoint ? (activePoint.x / width) * 100 : 50;
  const tooltipAlignRight = tooltipLeftPct > 65;

  return (
    <Card className="flex flex-col h-full">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-[17px] font-medium text-[#141416] tracking-[-0.01em]">
            Tren Pendapatan &amp; Penebusan
          </h3>
          <div className="flex flex-wrap items-center gap-6 mt-4">
            <div>
              <div className="text-[12px] text-[#8E8E93]">Obat Ditebus</div>
              <div className="text-[20px] font-medium font-mono text-[#141416] tabular-nums mt-0.5 tracking-tight">
                {formatRupiah(totalMedicineRevenue)}
              </div>
            </div>
            <div>
              <div className="text-[12px] text-[#8E8E93]">Biaya Konsul</div>
              <div className="text-[20px] font-medium font-mono text-[#141416] tabular-nums mt-0.5 tracking-tight">
                {formatRupiah(totalConsultFee)}
              </div>
            </div>
          </div>
        </div>

        <FilterDropdown
          icon={SlidersHorizontal}
          value={period}
          onChange={onPeriodChange}
          options={periodOptions}
          variant="soft"
        />
      </div>

      <div
        ref={containerRef}
        className="relative mt-5 flex-1 min-h-[212px] w-full select-none flex items-end"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          className="block w-full max-w-full h-[212px] overflow-visible"
        >
          {/* Slanted diagonal hatch strokes between top revenue & bottom baseline */}
          {hatches.map((line, i) => {
            const isHighlighted =
              activePoint && Math.abs(line.midX - activePoint.x) < 28;
            return (
              <line
                key={i}
                x1={line.x1}
                y1={line.y1}
                x2={line.x2}
                y2={line.y2}
                stroke={isHighlighted ? "#E07028" : "#C9C9CC"}
                strokeOpacity={isHighlighted ? 0.85 : 0.72}
                strokeWidth={isHighlighted ? 1.5 : 1.05}
                strokeLinecap="round"
                className="transition-colors duration-150"
              />
            );
          })}

          {/* Subtle top & bottom polyline guide dots (exact visual nod to 01-layout-fullpage.png) */}
          {topPoints.map((pt, i) => (
            <circle
              key={`top-${i}`}
              cx={pt.x}
              cy={pt.y}
              r={hoverIdx === i ? 4.5 : 2.2}
              fill={hoverIdx === i ? "#E07028" : "#18181A"}
              className="transition-all duration-150"
            />
          ))}
          {bottomPoints.map((pt, i) => (
            <circle
              key={`bot-${i}`}
              cx={pt.x}
              cy={pt.y}
              r={hoverIdx === i ? 3.5 : 2}
              fill={hoverIdx === i ? "#18181A" : "#3A3A3D"}
              className="transition-all duration-150"
            />
          ))}

          {/* Active vertical guide */}
          {activePoint && activeBottom && (
            <line
              x1={activePoint.x}
              y1={activePoint.y}
              x2={activePoint.x}
              y2={activeBottom.y}
              stroke="#E07028"
              strokeWidth={1.2}
              strokeDasharray="3 3"
              strokeOpacity={0.6}
            />
          )}

          {/* X-axis date labels */}
          {xLabels.map((pt, i) => (
            <text
              key={`lbl-${i}`}
              x={pt.x}
              y={height - 6}
              textAnchor="middle"
              className="fill-[#8E8E93] text-[11px] font-mono"
            >
              {pt.data.label}
            </text>
          ))}

          {/* Invisible hit columns for smooth hovering */}
          {topPoints.map((pt, i) => {
            const colW = topPoints.length > 1 ? plotW / (topPoints.length - 1) : plotW;
            return (
              <rect
                key={`hit-${i}`}
                x={pt.x - colW / 2}
                y={0}
                width={colW}
                height={height - padBottom}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoverIdx(i)}
              />
            );
          })}
        </svg>

        {/* Floating white tooltip card matching 01-layout-fullpage.png */}
        {activePoint && (
          <div
            className="pointer-events-none absolute top-2 z-20 bg-white rounded-[16px] border border-[#EFEFEF] shadow-[0_12px_32px_rgba(0,0,0,0.08)] px-4 py-3 min-w-[200px] transition-all duration-100"
            style={{
              left: tooltipAlignRight ? undefined : `clamp(8px, ${tooltipLeftPct}%, calc(100% - 216px))`,
              right: tooltipAlignRight ? `clamp(8px, ${100 - tooltipLeftPct}%, calc(100% - 216px))` : undefined,
            }}
          >
            <div className="text-[11.5px] font-medium text-[#8E8E93] mb-2">
              {activePoint.data.weekday}, {activePoint.data.label} 2026
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-4 text-[12.5px]">
                <span className="inline-flex items-center gap-1.5 text-[#5C5C60]">
                  <TrendingUp className="w-3.5 h-3.5 text-[#E07028]" strokeWidth={1.75} />
                  Pendapatan
                </span>
                <span className="font-mono font-medium text-[#141416] tabular-nums">
                  {formatRupiah(activePoint.data.revenue)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 text-[12.5px]">
                <span className="inline-flex items-center gap-1.5 text-[#5C5C60]">
                  <ReceiptText className="w-3.5 h-3.5 text-[#8E8E93]" strokeWidth={1.75} />
                  Penebusan
                </span>
                <span className="font-mono font-medium text-[#141416] tabular-nums">
                  {activePoint.data.transactions} tx · {activePoint.data.tablets} tab
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Fallback hint when not hovering */}
        {hoverIdx === null && series.length > 0 && (
          <div className="pointer-events-none absolute top-0 right-1 text-[11px] text-[#8E8E93]/80 hidden sm:block">
            Arahkan kursor untuk detail · Puncak{" "}
            <span className="font-mono text-[#5C5C60]">
              {formatRupiahCompact(Math.max(...series.map((s) => s.revenue)))}
            </span>
          </div>
        )}
      </div>
    </Card>
  );
}
