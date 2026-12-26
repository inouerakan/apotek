import React, { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronDown,
  ClipboardList,
  Pill,
  RotateCcw,
} from "lucide-react";
import { KpiBadge, Popover } from "../components/ui";
import { DispensingTrendCard } from "../components/dashboard/DispensingTrendCard";
import { PrescriptionStatusCard } from "../components/dashboard/PrescriptionStatusCard";
import { RecentDispensingCard } from "../components/dashboard/RecentDispensingCard";
import { AttentionPrescriptionsCard } from "../components/dashboard/AttentionPrescriptionsCard";
import { formatDateShortWIB } from "../utils/platform";
import { TACTILE_SPRING } from "../utils/motion";
import { cn } from "../utils/format";

const RANGE_OPTIONS = [
  { value: "7d", label: "7 Hari Terakhir", short: "7 Hari" },
  { value: "30d", label: "30 Hari Terakhir", short: "30 Hari" },
];

/**
 * Overview v2 — Focused purely on prescriptions, remaining limits, dispensing trend, and audit logs.
 * Layout proportions match 01-layout-fullpage.png.
 */
export function Dashboard({
  summary,
  medicineTrend = null,
  range = "7d",
  onRangeChange,
  onNavigate,
  onOpenPrescription,
}) {
  const prefersReduced = useReducedMotion();
  const [rangeMenuOpen, setRangeMenuOpen] = useState(false);

  if (!summary) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-10 w-48 rounded-full bg-white/70" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-16 rounded-2xl bg-white/55" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 h-[320px] rounded-[24px] bg-white/70" />
          <div className="lg:col-span-4 h-[320px] rounded-[24px] bg-white/70" />
        </div>
      </div>
    );
  }

  const {
    kpis,
    statusBreakdown,
    recentLogs,
    attentionPrescriptions,
    startDate,
    endDate,
  } = summary;

  const dateRangeText =
    startDate === endDate
      ? formatDateShortWIB(endDate)
      : `${formatDateShortWIB(startDate)} – ${formatDateShortWIB(endDate)}`;

  return (
    <div className="space-y-6">
      {/* Header Row matching 01-layout-fullpage.png */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3 flex-wrap">
          <h1 className="text-[26px] md:text-[30px] font-medium tracking-[-0.025em] text-[#141416] leading-tight">
            Overview
          </h1>
          <span className="text-[12.5px] font-mono text-[#8E8E93] tabular-nums">
            {dateRangeText}
          </span>
        </div>

        <Popover
          open={rangeMenuOpen}
          onOpenChange={setRangeMenuOpen}
          surface="white"
          align="right"
          panelWidth={210}
          gap={8}
          trigger={
            <motion.button
              type="button"
              whileTap={prefersReduced ? undefined : { scale: 0.95 }}
              transition={TACTILE_SPRING}
              onClick={() => setRangeMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={rangeMenuOpen}
              className="tap-clean h-11 md:h-10 px-4 rounded-full bg-white hover:bg-[#F9F9F9] shadow-[0_1px_2px_rgba(0,0,0,0.03)] inline-flex items-center gap-2 text-[13px] font-medium text-[#141416] cursor-pointer transition-colors"
            >
              <CalendarDays className="w-4 h-4 text-[#5C5C60]" strokeWidth={1.75} />
              <span>
                {RANGE_OPTIONS.find((o) => o.value === range)?.short || "7 Hari"}
              </span>
              <motion.span
                animate={{ rotate: rangeMenuOpen ? 180 : 0 }}
                transition={prefersReduced ? { duration: 0 } : TACTILE_SPRING}
                className="inline-flex"
              >
                <ChevronDown className="w-4 h-4 text-[#8E8E93]" strokeWidth={2} />
              </motion.span>
            </motion.button>
          }
        >
          <div className="p-1 space-y-1">
            {RANGE_OPTIONS.map((opt) => {
              const active = range === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onRangeChange?.(opt.value);
                    setRangeMenuOpen(false);
                  }}
                  className={cn(
                    "tap-clean w-full min-h-[44px] md:min-h-0 rounded-[14px] px-3 py-2 text-left text-[13px] font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer",
                    active
                      ? "bg-[#F1F1F1] text-[#141416]"
                      : "text-[#5C5C60] hover:bg-[#F9F9F9] hover:text-[#141416]"
                  )}
                >
                  <span>{opt.label}</span>
                  {active && (
                    <Check className="w-4 h-4 text-[#E07028]" strokeWidth={2.2} />
                  )}
                </button>
              );
            })}
          </div>
        </Popover>
      </div>

      {/* KPI Strip directly on warm canvas (#F0F0F0) — no heavy boxes */}
      <section
        aria-label="Ringkasan Metrik Utama"
        className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-6 px-0.5"
      >
        <button
          type="button"
          onClick={() => onNavigate?.("resep")}
          className="tap-clean flex flex-col gap-1.5 text-left group cursor-pointer focus:outline-none min-w-0"
        >
          <span className="text-[13px] text-[#5C5C60] group-hover:text-[#141416] transition-colors">
            Resep Aktif
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[24px] md:text-[28px] font-medium font-mono text-[#141416] tabular-nums tracking-[-0.02em] leading-none">
              {kpis.activePrescriptions}
            </span>
            <KpiBadge icon={ClipboardList}>{kpis.totalPrescriptions} Total</KpiBadge>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.("histori")}
          className="tap-clean flex flex-col gap-1.5 text-left group cursor-pointer focus:outline-none min-w-0"
        >
          <span className="text-[13px] text-[#5C5C60] group-hover:text-[#141416] transition-colors">
            Pengambilan Hari Ini
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[24px] md:text-[28px] font-medium font-mono text-[#141416] tabular-nums tracking-[-0.02em] leading-none">
              {kpis.todayDispensingCount}
            </span>
            <KpiBadge icon={Pill}>{kpis.todayUnitsDispensed} Unit</KpiBadge>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.("resep")}
          className="tap-clean flex flex-col gap-1.5 text-left group cursor-pointer focus:outline-none min-w-0"
        >
          <span className="text-[13px] text-[#5C5C60] group-hover:text-[#141416] transition-colors">
            Hampir Habis / Habis
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[24px] md:text-[28px] font-medium font-mono text-[#141416] tabular-nums tracking-[-0.02em] leading-none">
              {kpis.lowOrExhaustedCount}
            </span>
            <KpiBadge
              icon={kpis.lowOrExhaustedCount > 0 ? AlertTriangle : undefined}
              tone={kpis.lowOrExhaustedCount > 0 ? "warning" : "success"}
            >
              {kpis.exhaustedCount} Habis · {kpis.expiredCount} Exp
            </KpiBadge>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.("histori")}
          className="tap-clean flex flex-col gap-1.5 text-left group cursor-pointer focus:outline-none min-w-0"
        >
          <span className="text-[13px] text-[#5C5C60] group-hover:text-[#141416] transition-colors">
            Koreksi (Void)
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[24px] md:text-[28px] font-medium font-mono text-[#141416] tabular-nums tracking-[-0.02em] leading-none">
              {kpis.voidedCount}
            </span>
            <KpiBadge
              icon={kpis.totalVoidedCount > 0 ? RotateCcw : undefined}
              tone={kpis.totalVoidedCount > 0 ? "danger" : "white"}
            >
              {kpis.totalVoidedCount} Total
            </KpiBadge>
          </div>
        </button>
      </section>

      {/* Main Row: Multi-Line Medicine Trend + Hatched Status Segmented Bar */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 xl:col-span-8 min-w-0">
          <DispensingTrendCard
            medicineTrend={medicineTrend}
            range={range}
            onRangeChange={onRangeChange}
            totalTransactions={kpis.periodDispensingCount}
            totalUnits={kpis.periodUnitsDispensed}
          />
        </div>

        <div className="lg:col-span-5 xl:col-span-4 min-w-0">
          <PrescriptionStatusCard
            breakdown={statusBreakdown}
            totalPrescriptions={kpis.totalPrescriptions}
            onNavigatePrescriptions={() => onNavigate?.("resep")}
          />
        </div>
      </section>

      {/* Bottom Row: Recent Dispensing Logs + Prescriptions Needing Attention */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 min-w-0">
          <RecentDispensingCard
            logs={recentLogs}
            onOpenPrescription={onOpenPrescription}
            onNavigateHistory={() => onNavigate?.("histori")}
          />
        </div>

        <div className="lg:col-span-5 min-w-0">
          <AttentionPrescriptionsCard
            prescriptions={attentionPrescriptions}
            onOpenPrescription={onOpenPrescription}
            onNavigatePrescriptions={() => onNavigate?.("resep")}
          />
        </div>
      </section>
    </div>
  );
}
