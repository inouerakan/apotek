import React, { useState } from "react";
import { CalendarDays, AlertTriangle, Users, Receipt } from "lucide-react";
import { KpiBadge, SegmentedControl } from "../components/ui";
import { FilterDropdown } from "../components/dashboard/FilterDropdown";
import { RevenueTrendChart } from "../components/dashboard/RevenueTrendChart";
import { PaymentStatusCard } from "../components/dashboard/PaymentStatusCard";
import { WeeklyVolumeCard } from "../components/dashboard/WeeklyVolumeCard";
import { RecentActivityCard } from "../components/dashboard/RecentActivityCard";
import { LowStockCard } from "../components/dashboard/LowStockCard";
import { formatDateShort, formatRupiah } from "../utils/format";

const PERIOD_OPTIONS = [
  { value: "TODAY", label: "Hari Ini" },
  { value: "7D", label: "7 Hari Terakhir" },
  { value: "30D", label: "30 Hari Terakhir" },
  { value: "MONTH", label: "Bulan Ini" },
  { value: "ALL", label: "Semua Periode" },
];

const CHART_FILTER_OPTIONS = [
  { value: "TODAY", label: "Hari Ini" },
  { value: "7D", label: "Mingguan (7H)" },
  { value: "30D", label: "30 Hari" },
  { value: "MONTH", label: "Bulan Ini" },
];

export function Dashboard({ summary, period, onPeriodChange, onNavigate }) {
  const [kpiMode, setKpiMode] = useState("TODAY"); // Optional quick switch inside date pill feel

  if (!summary) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-10 w-48 rounded-full bg-white/70" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-16 rounded-2xl bg-white/50" />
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
    paymentBreakdown,
    trendSeries,
    last7Days,
    lowStockMedicines,
    recentRedemptions,
    anchorDate,
    startDate,
    endDate,
  } = summary;

  const isPeriodToday = period === "TODAY";
  const displayedRevenue = isPeriodToday ? kpis.todayRevenue : kpis.periodRevenue;
  const displayedTxCount = isPeriodToday ? kpis.todayTxCount : kpis.periodTxCount;
  const dateRangeText =
    startDate === endDate
      ? `${formatDateShort(anchorDate)} 2026`
      : `${formatDateShort(startDate)} – ${formatDateShort(endDate)}`;

  return (
    <div className="space-y-6">
      {/* Page Header Row matching 01-layout-fullpage.png */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[28px] md:text-[30px] font-medium tracking-[-0.025em] text-[#141416] leading-tight">
            Overview
          </h1>
          <span className="text-[12.5px] font-mono text-[#8E8E93] tabular-nums">
            {dateRangeText}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedControl
            size="sm"
            value={kpiMode}
            onChange={(val) => {
              setKpiMode(val);
              if (val === "TODAY") onPeriodChange("TODAY");
              else if (val === "7D") onPeriodChange("7D");
              else if (val === "30D") onPeriodChange("30D");
            }}
            options={[
              { value: "TODAY", label: "Hari Ini" },
              { value: "7D", label: "7H" },
              { value: "30D", label: "30H" },
            ]}
            className="bg-white p-1 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
          />

          <FilterDropdown
            icon={CalendarDays}
            value={period}
            onChange={(val) => {
              onPeriodChange(val);
              if (val === "TODAY" || val === "7D" || val === "30D") {
                setKpiMode(val);
              }
            }}
            options={PERIOD_OPTIONS}
            variant="white"
          />
        </div>
      </div>

      {/* KPI Strip directly on warm canvas (#F0F0F0) — no heavy boxes */}
      <section
        aria-label="Ringkasan Metrik Utama"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-5 xl:gap-6 px-0.5"
      >
        {/* 1. Pendapatan */}
        <div className="flex flex-col gap-1.5 min-w-0">
          <span className="text-[13px] text-[#5C5C60] flex items-center gap-1.5">
            {isPeriodToday ? "Pendapatan Hari Ini" : "Pendapatan Periode"}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[22px] xl:text-[26px] 2xl:text-[28px] font-medium font-mono text-[#141416] tabular-nums tracking-[-0.02em] leading-none whitespace-nowrap">
              {formatRupiah(displayedRevenue)}
            </span>
            <KpiBadge icon={Receipt}>{displayedTxCount} Tx</KpiBadge>
          </div>
        </div>

        {/* 2. Total Pasien Aktif */}
        <div className="flex flex-col gap-1.5 min-w-0">
          <span className="text-[13px] text-[#5C5C60]">Total Pasien Aktif</span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[22px] xl:text-[26px] 2xl:text-[28px] font-medium font-mono text-[#141416] tabular-nums tracking-[-0.02em] leading-none">
              {kpis.totalPatients}
            </span>
            <KpiBadge icon={Users}>
              {kpis.activePatientsWithQuota} Sisa Kuota
            </KpiBadge>
          </div>
        </div>

        {/* 3. Penebusan Hari Ini */}
        <div className="flex flex-col gap-1.5 min-w-0">
          <span className="text-[13px] text-[#5C5C60]">Penebusan Hari Ini</span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[22px] xl:text-[26px] 2xl:text-[28px] font-medium font-mono text-[#141416] tabular-nums tracking-[-0.02em] leading-none">
              {kpis.todayTxCount}
            </span>
            <KpiBadge>
              {kpis.todayConsultCount} Konsul · {kpis.todayCopyCount} C1+
            </KpiBadge>
          </div>
        </div>

        {/* 4. Stok Menipis (clickable -> Obat) */}
        <button
          type="button"
          onClick={() => onNavigate?.("obat")}
          className="flex flex-col gap-1.5 text-left group cursor-pointer focus:outline-none min-w-0"
        >
          <span className="text-[13px] text-[#5C5C60] group-hover:text-[#141416] transition-colors flex items-center gap-1.5">
            Stok Menipis
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[22px] xl:text-[26px] 2xl:text-[28px] font-medium font-mono text-[#141416] tabular-nums tracking-[-0.02em] leading-none">
              {kpis.lowStockCount}
            </span>
            <KpiBadge
              icon={kpis.lowStockCount > 0 ? AlertTriangle : undefined}
              tone={
                kpis.outOfStockCount > 0
                  ? "danger"
                  : kpis.lowStockCount > 0
                  ? "warning"
                  : "success"
              }
            >
              {kpis.outOfStockCount > 0
                ? `${kpis.outOfStockCount} Habis`
                : kpis.lowStockCount > 0
                ? "Perlu Restock"
                : "Aman"}
            </KpiBadge>
          </div>
        </button>
      </section>

      {/* Main Middle Row: Trend Chart + Payment Segmented Bar */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 xl:col-span-8 min-w-0">
          <RevenueTrendChart
            series={trendSeries}
            totalMedicineRevenue={kpis.periodMedicineRevenue}
            totalConsultFee={kpis.periodConsultFee}
            period={period === "ALL" ? "MONTH" : period}
            onPeriodChange={(val) => {
              onPeriodChange(val);
              if (val === "TODAY" || val === "7D" || val === "30D") setKpiMode(val);
            }}
            periodOptions={CHART_FILTER_OPTIONS}
          />
        </div>

        <div className="lg:col-span-5 xl:col-span-4 min-w-0">
          <PaymentStatusCard
            breakdown={paymentBreakdown}
            txCount={kpis.periodTxCount}
            splitCount={kpis.splitTxCount}
            onNavigateHistory={() => onNavigate?.("histori")}
          />
        </div>
      </section>

      {/* Bottom 3-Column Row matching 01-layout-fullpage.png proportions */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-stretch">
        <div className="min-w-0">
          <WeeklyVolumeCard days={last7Days} />
        </div>

        <div className="min-w-0">
          <RecentActivityCard
            items={recentRedemptions}
            onNavigateHistory={() => onNavigate?.("histori")}
          />
        </div>

        <div className="md:col-span-2 xl:col-span-1 min-w-0">
          <LowStockCard
            items={lowStockMedicines}
            onNavigateMedicines={() => onNavigate?.("obat")}
          />
        </div>
      </section>
    </div>
  );
}
