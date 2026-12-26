import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Check, ChevronDown, SlidersHorizontal } from "lucide-react";
import { Card, Popover, SegmentedControl } from "../ui";
import { getMedicineTrend } from "../../services";
import { TACTILE_SPRING } from "../../utils/motion";
import { cn } from "../../utils/format";

const LINE_PALETTE = [
  "#E07028", // Terracotta
  "#18181A", // Charcoal
  "#D97706", // Amber
  "#475569", // Slate
  "#15803D", // Sage
];

const MAX_LINES = 5;

/**
 * Convert an array of { x, y } points (in 0..1000 x 0..200 coordinate space)
 * into a smooth monotone-like SVG cubic bezier path without overshooting below baseline.
 */
function buildSmoothLinePath(points) {
  if (points.length === 0) return "";
  if (points.length === 1) {
    return `M ${points[0].x} ${points[0].y}`;
  }

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX.toFixed(1)} ${p0.y.toFixed(1)}, ${midX.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

function getSeriesKey(s) {
  return s.medicine_id || String(s.medicine_name || "").trim().toLowerCase();
}

/**
 * Compute clean Y-axis ticks (always integer steps starting at 0).
 */
function computeYAxis(maxDataValue) {
  const safeMax = Math.max(4, Number(maxDataValue) || 0);
  const roughStep = safeMax / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const normalized = roughStep / magnitude;
  let step;
  if (normalized <= 1) step = 1 * magnitude;
  else if (normalized <= 2) step = 2 * magnitude;
  else if (normalized <= 5) step = 5 * magnitude;
  else step = 10 * magnitude;

  const ceilMax = Math.max(step * 4, Math.ceil(safeMax / step) * step);
  const ticks = [0, step, step * 2, step * 3, ceilMax];
  return {
    maxY: ceilMax,
    ticks: [...new Set(ticks)].sort((a, b) => b - a),
  };
}

/**
 * DispensingTrendCard (v2.1) — Clean Multi-Line Chart showing daily units dispensed per medicine.
 * Defaults to Top 5 medicines with interactive `Pilih Obat` filter popover, legend chip toggles,
 * and hover/tap tooltip displaying exact monospace counts per medicine.
 */
export function DispensingTrendCard({
  medicineTrend = null,
  range = "7d",
  onRangeChange,
  totalTransactions = 0,
  totalUnits = 0,
}) {
  const prefersReduced = useReducedMotion();
  const [filterOpen, setFilterOpen] = useState(false);
  const [mode, setMode] = useState("top5"); // "top5" | "custom"
  const [selectedIds, setSelectedIds] = useState([]);
  const [extraSeriesMap, setExtraSeriesMap] = useState({});
  const [activeIndex, setActiveIndex] = useState(null);
  const [tooltipPinned, setTooltipPinned] = useState(false);
  const chartAreaRef = useRef(null);

  const dates = medicineTrend?.dates || [];
  const baseSeries = medicineTrend?.series || [];
  const availableMedicines = medicineTrend?.availableMedicines || [];
  const is30d = range === "30d";

  // Reset extra series cache and active hover index when range/data changes
  useEffect(() => {
    setExtraSeriesMap({});
    setTooltipPinned(false);
    if (dates.length > 0) {
      setActiveIndex(dates.length - 1);
    } else {
      setActiveIndex(null);
    }
  }, [range, dates.length]);

  // Keep selectedIds defaulted to top 5 when switching back to top5 or loading fresh data
  const top5Series = useMemo(() => baseSeries.slice(0, MAX_LINES), [baseSeries]);
  const top5Keys = useMemo(() => top5Series.map(getSeriesKey), [top5Series]);

  const seriesLookup = useMemo(() => {
    const map = new Map();
    for (const s of baseSeries) {
      map.set(getSeriesKey(s), s);
    }
    for (const [k, s] of Object.entries(extraSeriesMap)) {
      if (!map.has(k)) map.set(k, s);
    }
    return map;
  }, [baseSeries, extraSeriesMap]);

  // Visible lines (max 5 for clean readability)
  const visibleSeries = useMemo(() => {
    const keys = mode === "top5" ? top5Keys : selectedIds;
    return keys
      .map((key) => {
        const found = seriesLookup.get(key);
        if (found) return found;
        const meta = availableMedicines.find((m) => m.id === key);
        if (!meta) return null;
        return {
          medicine_id: meta.id,
          medicine_name: meta.name,
          unit: meta.unit,
          total_units: meta.total_units || 0,
          data: new Array(dates.length).fill(0),
        };
      })
      .filter(Boolean)
      .slice(0, MAX_LINES)
      .map((s, idx) => ({
        ...s,
        key: getSeriesKey(s),
        color: LINE_PALETTE[idx % LINE_PALETTE.length],
      }));
  }, [mode, top5Keys, selectedIds, seriesLookup, availableMedicines, dates.length]);

  async function ensureSeriesFetched(medId) {
    if (!medId || seriesLookup.has(medId)) return;
    const res = await getMedicineTrend({ range, medicineId: medId });
    if (res.ok && res.data?.series?.[0]) {
      setExtraSeriesMap((prev) => ({
        ...prev,
        [medId]: res.data.series[0],
      }));
    }
  }

  function handleSelectTop5() {
    setMode("top5");
    setSelectedIds(top5Keys);
  }

  function handleToggleMedicine(medId) {
    const currentKeys = mode === "top5" ? [...top5Keys] : [...selectedIds];
    const exists = currentKeys.includes(medId);

    setMode("custom");

    if (exists) {
      // Keep at least 1 line if possible, or revert to top5 if all unchecked
      const next = currentKeys.filter((k) => k !== medId);
      if (next.length === 0) {
        setMode("top5");
        setSelectedIds(top5Keys);
      } else {
        setSelectedIds(next);
      }
      return;
    }

    ensureSeriesFetched(medId);
    const next = [...currentKeys, medId];
    // Cap cleanly at 5 lines by dropping the oldest selected line
    setSelectedIds(next.length > MAX_LINES ? next.slice(next.length - MAX_LINES) : next);
  }

  // Max value & Y-axis ticks across currently visible lines
  const maxValue = useMemo(() => {
    let max = 0;
    for (const s of visibleSeries) {
      for (const val of s.data || []) {
        const n = Number(val) || 0;
        if (n > max) max = n;
      }
    }
    return max;
  }, [visibleSeries]);

  const { maxY, ticks } = useMemo(() => computeYAxis(maxValue), [maxValue]);

  // Normalized geometry in 0..100% space and SVG 0..1000 x 0..200 space
  const chartLines = useMemo(() => {
    const count = dates.length;
    return visibleSeries.map((s) => {
      const pts = dates.map((d, i) => {
        const val = Number(s.data?.[i]) || 0;
        const xRatio = count > 1 ? i / (count - 1) : 0.5;
        const yRatio = 1 - Math.min(1, val / maxY);
        return {
          i,
          val,
          xPct: xRatio * 100,
          yPct: yRatio * 100,
          x: xRatio * 1000,
          y: yRatio * 200,
        };
      });
      return {
        ...s,
        points: pts,
        path: buildSmoothLinePath(pts),
      };
    });
  }, [visibleSeries, dates, maxY]);

  const effectiveIdx =
    activeIndex !== null && activeIndex >= 0 && activeIndex < dates.length
      ? activeIndex
      : dates.length > 0
      ? dates.length - 1
      : null;

  const activeDate = effectiveIdx !== null ? dates[effectiveIdx] : null;
  const activeXPct =
    effectiveIdx !== null && dates.length > 1
      ? (effectiveIdx / (dates.length - 1)) * 100
      : 50;

  const activeDayTotal = useMemo(() => {
    if (effectiveIdx === null) return 0;
    return visibleSeries.reduce(
      (sum, s) => sum + (Number(s.data?.[effectiveIdx]) || 0),
      0
    );
  }, [visibleSeries, effectiveIdx]);

  const currentSelectionKeys = mode === "top5" ? top5Keys : selectedIds;
  const filterLabel =
    mode === "top5"
      ? `Top ${Math.min(MAX_LINES, top5Series.length || MAX_LINES)} Obat`
      : `${visibleSeries.length} Obat Dipilih`;

  function handlePointerScrub(clientX) {
    const el = chartAreaRef.current;
    if (!el || dates.length === 0) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const idx = Math.round(ratio * (dates.length - 1));
    setActiveIndex(idx);
  }

  // Decide tooltip anchor side so it never overflows left or right edge
  const tooltipAlignClass =
    activeXPct < 28
      ? "left-0"
      : activeXPct > 72
      ? "right-0"
      : "left-1/2 -translate-x-1/2";

  return (
    <Card className="p-5 md:p-6 flex flex-col justify-between gap-4 h-full">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2 min-w-0">
          <h2 className="text-[18px] font-medium tracking-[-0.015em] text-[#141416]">
            Tren Pengambilan per Obat
          </h2>
          <div className="flex flex-wrap items-end gap-5">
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

        {/* Range Segmented Control + Medicine Filter Dropdown */}
        <div className="flex flex-wrap items-center gap-2">
          <Popover
            open={filterOpen}
            onOpenChange={setFilterOpen}
            surface="white"
            align="right"
            panelWidth={264}
            gap={8}
            trigger={
              <motion.button
                type="button"
                whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                transition={TACTILE_SPRING}
                onClick={() => setFilterOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={filterOpen}
                className="tap-clean h-9 md:h-9 px-3.5 rounded-full bg-[#F1F1F1] hover:bg-[#E8E8E8] inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#141416] cursor-pointer transition-colors"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#5C5C60]" strokeWidth={1.85} />
                <span>{filterLabel}</span>
                <motion.span
                  animate={{ rotate: filterOpen ? 180 : 0 }}
                  transition={prefersReduced ? { duration: 0 } : TACTILE_SPRING}
                  className="inline-flex"
                >
                  <ChevronDown className="w-3.5 h-3.5 text-[#8E8E93]" strokeWidth={2} />
                </motion.span>
              </motion.button>
            }
          >
            <div className="p-1.5 space-y-1">
              <button
                type="button"
                onClick={() => {
                  handleSelectTop5();
                  setFilterOpen(false);
                }}
                className={cn(
                  "tap-clean w-full min-h-[40px] md:min-h-0 rounded-[12px] px-3 py-2 text-left text-[12.5px] font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer",
                  mode === "top5"
                    ? "bg-[#18181A] text-white"
                    : "text-[#141416] hover:bg-[#F5F5F5]"
                )}
              >
                <span>Top 5 Obat Paling Sering</span>
                {mode === "top5" && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
              </button>

              <div className="px-2.5 pt-2 pb-1 text-[10.5px] font-medium uppercase tracking-wider text-[#8E8E93]">
                Toggle Obat (Maks. {MAX_LINES} garis)
              </div>

              <div className="max-h-56 overflow-y-auto space-y-0.5 pr-0.5">
                {availableMedicines.length === 0 ? (
                  <div className="px-3 py-2 text-[12px] text-[#8E8E93]">
                    Belum ada data obat.
                  </div>
                ) : (
                  availableMedicines.map((med) => {
                    const checked = currentSelectionKeys.includes(med.id);
                    const colorIdx = visibleSeries.findIndex((s) => s.key === med.id);
                    const dotColor =
                      colorIdx >= 0 ? visibleSeries[colorIdx].color : "#D4D4D8";
                    return (
                      <button
                        key={med.id}
                        type="button"
                        onClick={() => handleToggleMedicine(med.id)}
                        className={cn(
                          "tap-clean w-full min-h-[40px] md:min-h-0 rounded-[12px] px-2.5 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer",
                          checked ? "bg-[#F5F5F5]" : "hover:bg-[#F9F9F9]"
                        )}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            style={{ backgroundColor: dotColor }}
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                          />
                          <span className="text-[12.5px] text-[#141416] font-medium truncate">
                            {med.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono text-[11px] text-[#8E8E93] tabular-nums">
                            {med.total_units}
                          </span>
                          {checked && (
                            <Check className="w-3.5 h-3.5 text-[#E07028]" strokeWidth={2.5} />
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </Popover>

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
      </div>

      {/* Interactive Medicine Legend Pills */}
      {visibleSeries.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {visibleSeries.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => handleToggleMedicine(s.key)}
              title="Klik untuk menyembunyikan garis"
              className="tap-clean inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-[#F9F9F9] hover:bg-[#F1F1F1] border border-[#EFEFEF] text-[11.5px] font-medium text-[#141416] transition-colors cursor-pointer max-w-full"
            >
              <span
                style={{ backgroundColor: s.color }}
                className="w-2 h-2 rounded-full shrink-0"
              />
              <span className="truncate max-w-[140px]">{s.medicine_name}</span>
              <span className="font-mono text-[10.5px] text-[#8E8E93] tabular-nums shrink-0">
                {s.total_units}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Selected Date Summary Bar (mirrors clean mobile/desktop readout) */}
      {activeDate && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] bg-[#F9F9F9] border border-[#EFEFEF] px-3.5 py-2 text-[12px]">
          <div className="flex items-center gap-2 font-mono text-[#141416] font-medium">
            <span className="w-2 h-2 rounded-full bg-[#E07028]" />
            <span>
              {activeDate.weekday}, {activeDate.label}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-[11.5px]">
            {visibleSeries.slice(0, 3).map((s) => (
              <span key={s.key} className="inline-flex items-center gap-1 text-[#5C5C60]">
                <span
                  style={{ backgroundColor: s.color }}
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                />
                <span className="font-sans truncate max-w-[90px]">
                  {s.medicine_name.split(" ")[0]}
                </span>
                <strong className="text-[#141416]">
                  {Number(s.data?.[effectiveIdx]) || 0}
                </strong>
              </span>
            ))}
            <span className="text-[#A85010] font-semibold">
              Σ {activeDayTotal} unit
            </span>
          </div>
        </div>
      )}

      {/* Multi-Line Chart Stage */}
      {dates.length === 0 || visibleSeries.length === 0 ? (
        <div className="h-[210px] rounded-[18px] bg-[#F9F9F9] border border-[#EFEFEF] flex flex-col items-center justify-center text-center px-4 gap-1.5">
          <div className="text-[14px] font-medium text-[#141416]">
            Belum ada pengambilan obat pada rentang ini
          </div>
          <p className="text-[12px] text-[#8E8E93] max-w-xs">
            Pilih obat lain melalui menu &ldquo;Top 5 Obat&rdquo; atau ubah rentang ke 30 Hari.
          </p>
        </div>
      ) : (
        <div className="pt-2 select-none">
          <div className="flex items-stretch gap-2.5">
            {/* Y-Axis Labels */}
            <div className="flex flex-col justify-between items-end w-7 shrink-0 pb-6 font-mono text-[10.5px] text-[#8E8E93] tabular-nums">
              {ticks.map((t) => (
                <span key={t} className="leading-none">
                  {t}
                </span>
              ))}
            </div>

            {/* Plot Area */}
            <div className="flex-1 min-w-0 flex flex-col">
              <div
                ref={chartAreaRef}
                onMouseMove={(e) => {
                  if (!tooltipPinned) handlePointerScrub(e.clientX);
                }}
                onMouseLeave={() => {
                  if (!tooltipPinned) setTooltipPinned(false);
                }}
                onClick={(e) => {
                  handlePointerScrub(e.clientX);
                  setTooltipPinned((v) => !v);
                }}
                className="relative h-[185px] md:h-[210px] w-full cursor-crosshair touch-pan-y"
              >
                {/* Horizontal Dashed Gridlines */}
                {ticks.map((t) => {
                  const topPct = (1 - t / maxY) * 100;
                  return (
                    <div
                      key={t}
                      style={{ top: `${topPct}%` }}
                      className={cn(
                        "absolute left-0 right-0 border-t pointer-events-none",
                        t === 0 ? "border-[#DCDCDC]" : "border-dashed border-[#EFEFEF]"
                      )}
                    />
                  );
                })}

                {/* SVG Curves (stretched horizontally cleanly with vectorEffect non-scaling-stroke) */}
                <svg
                  viewBox="0 0 1000 200"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
                >
                  {chartLines.map((line) => (
                    <motion.path
                      key={line.key}
                      d={line.path}
                      fill="none"
                      stroke={line.color}
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                      initial={prefersReduced ? false : { opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.2 }}
                    />
                  ))}
                </svg>

                {/* Active Date Vertical Hairline */}
                {effectiveIdx !== null && (
                  <div
                    style={{ left: `${activeXPct}%` }}
                    className="absolute top-0 bottom-0 w-px bg-[#141416]/18 pointer-events-none"
                  />
                )}

                {/* Crisp HTML Data Dots on Active Date (never squished by SVG aspect ratio) */}
                {effectiveIdx !== null &&
                  chartLines.map((line) => {
                    const pt = line.points[effectiveIdx];
                    if (!pt) return null;
                    return (
                      <span
                        key={line.key}
                        style={{
                          left: `${pt.xPct}%`,
                          top: `${pt.yPct}%`,
                          backgroundColor: line.color,
                        }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full ring-2 ring-white shadow-sm pointer-events-none transition-all duration-100"
                      />
                    );
                  })}

                {/* Floating Interactive Tooltip Card (clamped within plot edges) */}
                {activeDate && (
                  <div
                    style={
                      activeXPct >= 28 && activeXPct <= 72
                        ? { left: `${activeXPct}%` }
                        : undefined
                    }
                    className={cn(
                      "hidden sm:block pointer-events-none absolute top-1 z-20 min-w-[170px] max-w-[230px] rounded-[14px] bg-white/95 border border-[#E5E5E5] shadow-[0_8px_24px_rgba(0,0,0,0.09)] px-3 py-2.5 space-y-1.5",
                      tooltipAlignClass
                    )}
                  >
                    <div className="font-mono text-[10.5px] font-semibold text-[#8E8E93] tabular-nums">
                      {activeDate.weekday}, {activeDate.label}
                    </div>
                    <div className="space-y-1">
                      {visibleSeries.map((s) => (
                        <div
                          key={s.key}
                          className="flex items-center justify-between gap-3 text-[11.5px]"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              style={{ backgroundColor: s.color }}
                              className="w-2 h-2 rounded-full shrink-0"
                            />
                            <span className="text-[#141416] truncate">
                              {s.medicine_name}
                            </span>
                          </div>
                          <span className="font-mono font-semibold text-[#141416] tabular-nums shrink-0">
                            {Number(s.data?.[effectiveIdx]) || 0}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* X-Axis Labels */}
              <div className="relative h-5 mt-2 flex items-center justify-between">
                {dates.map((day, idx) => {
                  const isActive = idx === effectiveIdx;
                  const showLabel =
                    !is30d ||
                    idx === 0 ||
                    idx === dates.length - 1 ||
                    idx % 5 === 0;
                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => {
                        setActiveIndex(idx);
                        setTooltipPinned(true);
                      }}
                      className={cn(
                        "tap-clean font-mono text-[10px] md:text-[11px] tabular-nums whitespace-nowrap leading-4 cursor-pointer",
                        isActive
                          ? "text-[#141416] font-semibold"
                          : "text-[#8E8E93] hover:text-[#141416]"
                      )}
                    >
                      {showLabel ? (is30d ? day.date.slice(8) : day.weekday) : ""}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Mobile compact per-medicine breakdown for tapped date */}
          {activeDate && (
            <div className="sm:hidden mt-3 pt-2.5 border-t border-[#EFEFEF] grid grid-cols-2 gap-1.5">
              {visibleSeries.map((s) => (
                <div
                  key={s.key}
                  className="flex items-center justify-between gap-2 rounded-[10px] bg-[#F9F9F9] px-2.5 py-1.5 text-[11.5px]"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      style={{ backgroundColor: s.color }}
                      className="w-2 h-2 rounded-full shrink-0"
                    />
                    <span className="truncate text-[#141416]">{s.medicine_name}</span>
                  </div>
                  <span className="font-mono font-semibold text-[#141416] tabular-nums shrink-0">
                    {Number(s.data?.[effectiveIdx]) || 0}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
