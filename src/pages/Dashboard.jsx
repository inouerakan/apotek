import React, { useCallback, useState } from "react";
import { AlertTriangle, ClipboardList, ReceiptText } from "lucide-react";
import { KpiStrip, PageHeader, QueryView, Skeleton } from "../components/common";
import { AttentionPrescriptionsCard } from "../components/dashboard/AttentionPrescriptionsCard";
import { MedicineTrendCard } from "../components/dashboard/MedicineTrendCard";
import { PrescriptionStatusCard } from "../components/dashboard/PrescriptionStatusCard";
import { RecentSalesCard } from "../components/dashboard/RecentSalesCard";
import { PaymentTotals } from "../components/sales/TransactionParts";
import { SegmentedControl } from "../components/ui";
import { useQuery } from "../hooks/useApp";
import { getDashboardSummary } from "../services";
import { formatDateShortWIB } from "../utils/dates";
import { cn, formatNumber, formatPercent, formatRupiah } from "../utils/format";
import { navigate } from "../utils/router";

/** Empat angka paling berguna untuk role yang sedang masuk; server tidak mengirim bagian yang tidak boleh dilihat. */
function kpisOf({ sales, finance, prescriptions, medicines, patients }) {
  const isOwn = sales?.scope === "OWN";
  return [
    sales && {
      label: isOwn ? "Penjualan saya hari ini" : "Penjualan hari ini",
      value: formatRupiah(sales.today.grand_total),
      badge: `${formatNumber(sales.today.transaction_count)} transaksi`,
      icon: ReceiptText,
      onClick: () => navigate("histori"),
    },
    finance && {
      label: "Laba kotor obat hari ini",
      value: formatRupiah(finance.today.gross_profit),
      badge: finance.today.margin_percent !== null && `Margin ${formatPercent(finance.today.margin_percent)}`,
      onClick: () => navigate("laporan/laba"),
    },
    prescriptions && {
      label: "Resep masih terbuka",
      value: formatNumber(prescriptions.active + prescriptions.partially_dispensed),
      badge: prescriptions.needs_attention > 0 && `${formatNumber(prescriptions.needs_attention)} segera berakhir`,
      tone: "warning",
      icon: ClipboardList,
      onClick: () => navigate("resep"),
    },
    medicines && {
      label: "Obat habis",
      value: formatNumber(medicines.out_of_stock),
      badge:
        medicines.expired > 0
          ? `${formatNumber(medicines.expired)} kedaluwarsa`
          : medicines.low_stock > 0 && `${formatNumber(medicines.low_stock)} menipis`,
      tone: "warning",
      icon: AlertTriangle,
      onClick: () => navigate("obat"),
    },
    sales && { label: "Resep diserahkan hari ini", value: formatNumber(sales.today.dispensing_count) },
    patients && { label: "Pasien terdaftar", value: formatNumber(patients.total), onClick: () => navigate("pasien") },
    prescriptions && { label: "Resep selesai", value: formatNumber(prescriptions.completed) },
  ]
    .filter(Boolean)
    .slice(0, 4);
}

const Pair = ({ wide, narrow }) => (
  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
    {wide && <div className={cn("min-w-0", narrow ? "lg:col-span-7 xl:col-span-8" : "lg:col-span-12")}>{wide}</div>}
    {narrow && <div className={cn("min-w-0", wide ? "lg:col-span-5 xl:col-span-4" : "lg:col-span-12")}>{narrow}</div>}
  </div>
);

export function Dashboard() {
  const [range, setRange] = useState("7d");
  const load = useCallback(() => getDashboardSummary({ range }), [range]);
  const summary = useQuery(load);
  const data = summary.data;

  return (
    <div className="space-y-6">
      <PageHeader title="Ringkasan" count={data && `${formatDateShortWIB(data.date_from)} – ${formatDateShortWIB(data.date_to)}`}>
        {data?.sales && (
          <SegmentedControl
            label="Rentang grafik"
            value={range}
            onChange={setRange}
            options={[
              { value: "7d", label: "7 hari" },
              { value: "30d", label: "30 hari" },
            ]}
            onCanvas
          />
        )}
      </PageHeader>
      <QueryView query={summary} skeleton={<Skeleton rows={4} className="h-24 bg-white/75" />} className="space-y-6">
        {({ prescriptions, attention_prescriptions, sales, recent_sales, ...rest }) => {
          const status = prescriptions && <PrescriptionStatusCard counts={prescriptions} onOpen={() => navigate("resep")} />;
          const attention = prescriptions && (
            <AttentionPrescriptionsCard prescriptions={attention_prescriptions} total={prescriptions.needs_attention} />
          );
          return (
            <>
              <KpiStrip items={kpisOf({ prescriptions, sales, ...rest })} />
              {sales && <PaymentTotals payments={sales.today.payments} />}
              {sales ? (
                <>
                  <Pair wide={<MedicineTrendCard range={range} />} narrow={status} />
                  <Pair wide={<RecentSalesCard sales={recent_sales} />} narrow={attention} />
                </>
              ) : (
                <Pair wide={attention} narrow={status} />
              )}
            </>
          );
        }}
      </QueryView>
    </div>
  );
}
