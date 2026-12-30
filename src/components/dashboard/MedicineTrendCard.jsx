import React, { useCallback, useState } from "react";
import { Check, ChevronDown, SlidersHorizontal } from "lucide-react";
import { useQuery } from "../../hooks/useApp";
import { getMedicineTrend } from "../../services";
import { assignSlots, axisTicks, smoothPath } from "../../utils/chart";
import { formatDateShortWIB, formatWeekdayShort } from "../../utils/dates";
import { cn, formatNumber, formatQty } from "../../utils/format";
import { EmptyState, QueryView, Skeleton } from "../common";
import { Button, Card, Popover, SegmentedControl } from "../ui";

/** Urutannya diperiksa: setiap pasangan tetap terbedakan bagi pengguna buta warna, dan kontrasnya ke putih di atas 3:1. */
const COLORS = ["#E07028", "#16639D", "#079E6C", "#942869", "#5B23C2"];
const MAX_LINES = COLORS.length;

const dayLabel = (date) => `${formatWeekdayShort(date)}, ${formatDateShortWIB(date)}`;

export function MedicineTrendCard({ range }) {
  const load = useCallback(() => getMedicineTrend({ range }), [range]);
  const trend = useQuery(load);
  return (
    <Card className={cn("p-5 md:p-6 h-full transition-opacity", trend.loading && trend.data && "opacity-60")}>
      <QueryView
        query={trend}
        skeleton={<Skeleton rows={3} className="h-20" />}
        isEmpty={trend.data?.series.length === 0}
        empty={<EmptyState title="Belum ada obat keluar">Grafik muncul setelah ada penjualan atau penyerahan resep.</EmptyState>}
      >
        {(data) => <Trend dates={data.dates} series={data.series} />}
      </QueryView>
    </Card>
  );
}

function Trend({ dates, series }) {
  const [chosen, setChosen] = useState(null);
  const [slots, setSlots] = useState(() => new Map());
  const [view, setView] = useState("grafik");
  const [picking, setPicking] = useState(false);

  const known = new Map(series.map((entry) => [entry.medicine_id, entry]));
  const kept = chosen?.filter((id) => known.has(id)) ?? [];
  const ids = kept.length > 0 ? kept : series.slice(0, MAX_LINES).map((entry) => entry.medicine_id);
  if ([...slots.keys()].join() !== ids.join()) setSlots(assignSlots(slots, ids, MAX_LINES));
  const lines = ids.map((id) => ({ ...known.get(id), color: COLORS[slots.get(id)] }));
  const toggle = (id) => setChosen(ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[18px] font-medium tracking-[-0.015em]">Obat keluar per hari</h2>
          <p className="text-[12.5px] text-[#5C5C60]">Penjualan dan penyerahan resep, dalam satuan masing-masing obat.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Popover
            open={picking}
            onOpenChange={setPicking}
            panelWidth={280}
            trigger={
              <Button variant="soft" size="sm" aria-haspopup="menu" aria-expanded={picking} onClick={() => setPicking(!picking)}>
                <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
                Pilih obat
                <ChevronDown className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              </Button>
            }
          >
            <p className="px-2.5 pt-1.5 pb-2 text-[12px] text-[#5C5C60]">
              {ids.length >= MAX_LINES ? `Paling banyak ${MAX_LINES} garis. Lepas satu untuk mengganti.` : "Obat yang paling banyak keluar."}
            </p>
            <div className="max-h-60 overflow-y-auto space-y-0.5">
              {series.map((entry) => {
                const line = lines.find(({ medicine_id }) => medicine_id === entry.medicine_id);
                return (
                  <button
                    key={entry.medicine_id}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={Boolean(line)}
                    disabled={!line && ids.length >= MAX_LINES}
                    onClick={() => toggle(entry.medicine_id)}
                    className="tap-clean w-full min-h-11 md:min-h-9 rounded-[12px] px-2.5 py-1.5 text-left text-[13px] flex items-center gap-2 hover:bg-[#F5F5F5] disabled:opacity-45 transition-colors"
                  >
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: line?.color ?? "#D4D4D8" }} />
                    <span className="flex-1 min-w-0 truncate">{entry.medicine_name}</span>
                    <span className="font-mono text-[12px] text-[#5C5C60] tabular-nums">{formatQty(entry.total_units, entry.unit)}</span>
                    <Check className={cn("w-3.5 h-3.5 shrink-0", !line && "invisible")} strokeWidth={2.5} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </Popover>
          <SegmentedControl
            label="Tampilan"
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { value: "grafik", label: "Grafik" },
              { value: "tabel", label: "Tabel" },
            ]}
          />
        </div>
      </div>

      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5" aria-label="Keterangan warna">
        {lines.map((line) => (
          <li key={line.medicine_id} className="inline-flex items-center gap-1.5 text-[12.5px] max-w-full">
            <span className="w-3.5 h-[3px] rounded-full shrink-0" style={{ backgroundColor: line.color }} />
            <span className="truncate">{line.medicine_name}</span>
            <span className="font-mono text-[12px] text-[#5C5C60] tabular-nums">{formatQty(line.total_units, line.unit)}</span>
          </li>
        ))}
      </ul>

      {view === "grafik" ? <LineChart key={dates.join()} dates={dates} lines={lines} /> : <TrendTable dates={dates} lines={lines} />}
    </div>
  );
}

function LineChart({ dates, lines }) {
  const last = dates.length - 1;
  const [active, setActive] = useState(last);
  /** Kotak bacaan menutupi sebagian garis, jadi di layar lebar hanya muncul saat grafik sedang ditunjuk. */
  const [isReading, setIsReading] = useState(false);
  const ticks = axisTicks(Math.max(...lines.flatMap((line) => line.data)));
  const top = ticks.at(-1);
  const xOf = (index) => (last > 0 ? (index / last) * 100 : 50);
  const yOf = (value) => (1 - value / top) * 100;
  const move = (index) => {
    setIsReading(true);
    setActive(Math.max(0, Math.min(last, index)));
  };
  const rest = () => {
    setIsReading(false);
    setActive(last);
  };

  function scrub(event) {
    const box = event.currentTarget.getBoundingClientRect();
    move(Math.round(((event.clientX - box.left) / box.width) * last));
  }
  function handleKeyDown(event) {
    const target = { ArrowLeft: active - 1, ArrowRight: active + 1, Home: 0, End: last }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    move(target);
  }

  const readout = lines.map((line) => ({ ...line, value: formatQty(line.data[active], line.unit) }));
  const activeX = xOf(active);

  return (
    <div>
      <div className="flex gap-2.5">
        <div className="relative w-9 shrink-0 font-mono text-[11px] text-[#5C5C60] tabular-nums" aria-hidden="true">
          {ticks.map((tick) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2 leading-none" style={{ top: `${yOf(tick)}%` }}>
              {formatNumber(tick)}
            </span>
          ))}
        </div>
        <div
          role="slider"
          tabIndex={0}
          aria-label="Tanggal yang dibaca di grafik"
          aria-valuemin={0}
          aria-valuemax={last}
          aria-valuenow={active}
          aria-valuetext={`${dayLabel(dates[active])}: ${readout.map((line) => `${line.medicine_name} ${line.value}`).join(", ")}`}
          onKeyDown={handleKeyDown}
          onFocus={() => setIsReading(true)}
          onBlur={rest}
          onPointerMove={scrub}
          onPointerDown={scrub}
          onPointerLeave={(event) => event.pointerType === "mouse" && rest()}
          className="relative flex-1 min-w-0 h-[190px] md:h-[210px] cursor-crosshair touch-pan-y rounded-md"
        >
          {ticks.map((tick) => (
            <div key={tick} className={cn("absolute inset-x-0 border-t", tick === 0 ? "border-[#D4D4D4]" : "border-[#EFEFEF]")} style={{ top: `${yOf(tick)}%` }} />
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 w-full h-full overflow-visible">
            {lines.map((line) => (
              <path
                key={line.medicine_id}
                d={smoothPath(line.data.map((value, index) => [xOf(index), yOf(value)]))}
                fill="none"
                stroke={line.color}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          <div className={cn("absolute inset-y-0 w-px bg-[#141416]/25", !isReading && "sm:hidden")} style={{ left: `${activeX}%` }} />
          {lines.map((line) => (
            <span
              key={line.medicine_id}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full ring-2 ring-white"
              style={{ left: `${activeX}%`, top: `${yOf(line.data[active])}%`, backgroundColor: line.color }}
            />
          ))}
          <div
            aria-hidden="true"
            className={cn(
              "hidden pointer-events-none absolute top-1 z-10 w-[220px] rounded-[14px] bg-white border border-[#E5E5E5] shadow-[0_8px_24px_rgba(0,0,0,0.09)] px-3 py-2.5",
              isReading && "sm:block",
              activeX > 50 ? "-translate-x-[calc(100%+12px)]" : "translate-x-3"
            )}
            style={{ left: `${activeX}%` }}
          >
            <Readout date={dates[active]} lines={readout} />
          </div>
        </div>
      </div>
      <div className="relative h-5 mt-2 ml-[46px]" aria-hidden="true">
        {dates.map((date, index) =>
          last <= 6 || (last - index) % 5 === 0 ? (
            <span
              key={date}
              className={cn(
                "absolute -translate-x-1/2 font-mono text-[11px] tabular-nums whitespace-nowrap",
                last > 6 && (last - index) % 10 !== 0 && "max-sm:hidden",
                index === active ? "font-semibold text-[#141416]" : "text-[#5C5C60]"
              )}
              style={{ left: `${xOf(index)}%` }}
            >
              {last <= 6 ? formatWeekdayShort(date) : formatDateShortWIB(date)}
            </span>
          ) : null
        )}
      </div>
      <div aria-hidden="true" className="sm:hidden mt-3 pt-3 border-t border-[#EFEFEF]">
        <Readout date={dates[active]} lines={readout} />
      </div>
    </div>
  );
}

const Readout = ({ date, lines }) => (
  <>
    <div className="font-mono text-[12px] text-[#5C5C60] mb-1.5">{dayLabel(date)}</div>
    <ul className="space-y-1">
      {lines.map((line) => (
        <li key={line.medicine_id} className="flex items-center gap-2 text-[12.5px]">
          <span className="w-3 h-[3px] rounded-full shrink-0" style={{ backgroundColor: line.color }} />
          <span className="font-mono font-semibold tabular-nums whitespace-nowrap">{line.value}</span>
          <span className="text-[#5C5C60] truncate">{line.medicine_name}</span>
        </li>
      ))}
    </ul>
  </>
);

const TrendTable = ({ dates, lines }) => (
  <div className="max-h-[260px] overflow-auto rounded-[16px] border border-[#EFEFEF]" tabIndex={0} role="region" aria-label="Tabel obat keluar per hari">
    <table className="w-full border-collapse text-[12.5px]">
      <thead className="sticky top-0 bg-[#F9F9F9]">
        <tr>
          <th scope="col" className="text-left font-medium text-[#5C5C60] px-3 py-2">
            Tanggal
          </th>
          {lines.map((line) => (
            <th key={line.medicine_id} scope="col" className="text-right font-medium text-[#5C5C60] px-3 py-2">
              {line.medicine_name} ({line.unit})
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-[#EFEFEF] font-mono tabular-nums">
        {dates.map((date, index) => (
          <tr key={date}>
            <th scope="row" className="text-left font-normal px-3 py-1.5 whitespace-nowrap">
              {dayLabel(date)}
            </th>
            {lines.map((line) => (
              <td key={line.medicine_id} className="text-right px-3 py-1.5">
                {formatNumber(line.data[index])}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
