import React, { useCallback, useState } from "react";
import { ChartColumn, Download, FileDown } from "lucide-react";
import { DataList, EmptyState, KpiStrip, Notice, PageHeader, PeriodFilter, QueryView, Skeleton, Toolbar, periodOf } from "../components/common";
import { ExportButton } from "../components/reports/ExportButton";
import { PaymentTotals } from "../components/sales/TransactionParts";
import { Button, SegmentedControl, StatusBadge } from "../components/ui";
import { useCan, useQuery } from "../hooks/useApp";
import { usePageExport } from "../services/exportBus";
import {
  downloadExport,
  getInventoryReport,
  getPrescriptionReport,
  getProfitReport,
  getReconciliation,
  getSalesReport,
  listExports,
} from "../services";
import { formatDateWIB, formatTimestampWIB } from "../utils/dates";
import { saveFile } from "../utils/files";
import { formatBytes, formatNumber, formatPercent, formatQty, formatRupiah } from "../utils/format";
import { EXPORT_STATUS, EXPORT_TYPES } from "../utils/labels";
import { notify, notifyResult } from "../utils/notify";
import { navigate } from "../utils/router";

const TABS = [
  { value: "penjualan", label: "Penjualan", permission: ["reports.operational.read", "sales.read"], View: SalesReport },
  { value: "laba", label: "Laba", permission: "reports.finance.read", View: ProfitReport },
  { value: "persediaan", label: "Persediaan", permission: "reports.operational.read", View: InventoryReport },
  { value: "resep", label: "Resep", permission: ["prescriptions.read.all", "prescriptions.read.own"], View: PrescriptionReport },
  { value: "ekspor", label: "Berkas ekspor", permission: "reports.export", View: ExportJobs, hasPeriod: false },
];

/** #/laporan/<tab>. Periode dipakai bersama supaya angka antar laporan bisa dibandingkan. */
export function Reports({ params }) {
  const allow = useCan();
  const [period, setPeriod] = useState(() => periodOf("30d"));
  const tabs = TABS.filter((tab) => allow(tab.permission));
  const { View, value, hasPeriod = true } = tabs.find((tab) => tab.value === params[0]) ?? tabs[0];
  return (
    <div className="space-y-5">
      <PageHeader title="Laporan" />
      <SegmentedControl
        label="Jenis laporan"
        value={value}
        onChange={(next) => navigate(`laporan/${next}`)}
        options={tabs}
        onCanvas
      />
      {hasPeriod ? <View period={period} onPeriod={setPeriod} /> : <View />}
    </div>
  );
}

const Money = ({ value, strong }) => (
  <span className={strong ? "font-mono text-[13px] font-medium tabular-nums" : "font-mono text-[13px] tabular-nums"}>{formatRupiah(value)}</span>
);
const Count = ({ children }) => <span className="font-mono text-[13px] tabular-nums">{children}</span>;
const money = (key, header, strong) => ({ key, header, align: "right", render: (row) => <Money value={row[key]} strong={strong} /> });
const count = (key, header) => ({ key, header, align: "right", render: (row) => <Count>{formatNumber(row[key])}</Count> });
const DATE_COLUMN = {
  key: "date",
  header: "Tanggal",
  mobile: "title",
  render: (row) => <span className="font-mono text-[13px] font-medium">{formatDateWIB(row.date)}</span>,
};
const nameColumn = (key, header) => ({ key, header, mobile: "title", render: (row) => <span className="font-semibold">{row[key]}</span> });

function ReportToolbar({ period, onPeriod, choices, children }) {
  usePageExport({ period, choices });
  return (
    <Toolbar>
      <PeriodFilter value={period} onChange={onPeriod} />
      {children}
      <ExportButton className="lg:hidden md:ml-auto" period={period} choices={choices} />
    </Toolbar>
  );
}

/** Ringkasan di atas, tabel di bawah, dari satu jawaban server. */
function ReportView({ query, summary, rows, columns, rowKey, minWidth }) {
  return (
    <QueryView query={query} skeleton={<Skeleton rows={5} className="h-16 bg-white/75" />}>
      {(data) => (
        <div className="space-y-5">
          {summary(data)}
          <DataList
            query={{ ...query, data: rows(data) }}
            columns={columns}
            rowKey={rowKey}
            minWidth={minWidth}
            empty={<EmptyState icon={ChartColumn} title="Tidak ada data pada periode ini" />}
          />
        </div>
      )}
    </QueryView>
  );
}

/** Hari tanpa transaksi disembunyikan dan yang terbaru di atas; totalnya tidak berubah. */
const activeDays = (rows, isActive) => rows.filter(isActive).reverse();

const SALES_COLUMNS = {
  day: [
    DATE_COLUMN,
    count("transaction_count", "Transaksi"),
    money("subtotal", "Obat"),
    money("discount_total", "Diskon"),
    money("consultation_fee", "Konsultasi"),
    money("grand_total", "Total", true),
    { key: "voided", header: "Dibatalkan", align: "right", render: (row) => <Count>{formatNumber(row.voided_count)}</Count> },
  ],
  medicine: [
    nameColumn("medicine_name", "Obat"),
    { key: "qty", header: "Terjual", align: "right", render: (row) => <Count>{formatQty(row.qty, row.unit)}</Count> },
    count("transaction_count", "Transaksi"),
    money("line_discount", "Diskon baris"),
    money("revenue", "Omzet", true),
  ],
  cashier: [
    nameColumn("cashier_name", "Kasir"),
    count("transaction_count", "Transaksi"),
    money("subtotal", "Obat"),
    money("discount_total", "Diskon"),
    money("consultation_fee", "Konsultasi"),
    money("grand_total", "Total", true),
  ],
};

function SalesReport({ period, onPeriod }) {
  const allow = useCan();
  const [groupBy, setGroupBy] = useState("day");
  const { dateFrom, dateTo } = period;
  const load = useCallback(() => getSalesReport({ dateFrom, dateTo, groupBy }), [dateFrom, dateTo, groupBy]);
  const query = useQuery(load);
  // Selama kelompok yang baru dimuat, tabel lama tetap memakai kolomnya sendiri.
  const shown = query.data?.group_by ?? groupBy;

  return (
    <div className="space-y-5">
      <ReportToolbar period={period} onPeriod={onPeriod} choices={["SALES", "SALE_ITEMS"].map((type) => ({ type }))}>
        <SegmentedControl
          label="Kelompokkan"
          value={groupBy}
          onChange={setGroupBy}
          options={[
            { value: "day", label: "Per hari" },
            { value: "medicine", label: "Per obat" },
            ...(allow("reports.operational.read") ? [{ value: "cashier", label: "Per kasir" }] : []),
          ]}
          onCanvas
          className="order-last col-span-2 justify-self-start sm:order-none"
        />
      </ReportToolbar>
      <ReportView
        query={query}
        summary={({ summary, sales_scope }) => (
          <>
            {sales_scope === "OWN" && <Notice>Laporan ini hanya memuat transaksi yang Anda catat sendiri.</Notice>}
            <KpiStrip
              items={[
                { label: "Total penjualan", value: formatRupiah(summary.grand_total), badge: `${formatNumber(summary.transaction_count)} transaksi` },
                { label: "Obat sebelum diskon transaksi", value: formatRupiah(summary.subtotal), badge: summary.discount_total > 0 && `Diskon ${formatRupiah(summary.discount_total)}` },
                { label: "Biaya konsultasi", value: formatRupiah(summary.consultation_fee) },
                { label: "Dibatalkan", value: formatRupiah(summary.voided_total), badge: `${formatNumber(summary.voided_count)} transaksi`, tone: summary.voided_count > 0 ? "danger" : undefined },
              ]}
            />
            <PaymentTotals payments={summary.payments} />
          </>
        )}
        rows={(data) => (data.group_by === "day" ? activeDays(data.rows, (row) => row.transaction_count + row.voided_count > 0) : data.rows)}
        columns={SALES_COLUMNS[shown]}
        rowKey={(row) => row.date ?? row.medicine_id ?? row.cashier_id}
      />
    </div>
  );
}

const Margin = ({ value }) => <Count>{value === null ? "-" : formatPercent(value)}</Count>;
const PROFIT_COLUMNS = {
  day: [
    DATE_COLUMN,
    money("drug_revenue", "Omzet obat"),
    money("cost", "Harga pokok"),
    money("gross_profit", "Laba kotor", true),
    { key: "margin", header: "Margin", align: "right", render: (row) => <Margin value={row.margin_percent} /> },
  ],
  medicine: [
    nameColumn("medicine_name", "Obat"),
    { key: "qty", header: "Terjual", align: "right", render: (row) => <Count>{formatQty(row.qty, row.unit)}</Count> },
    money("revenue", "Omzet"),
    money("cost", "Harga pokok"),
    money("gross_profit", "Laba kotor", true),
    { key: "margin", header: "Margin", align: "right", render: (row) => <Margin value={row.margin_percent} /> },
  ],
};

function ProfitReport({ period, onPeriod }) {
  const [groupBy, setGroupBy] = useState("day");
  const { dateFrom, dateTo } = period;
  const load = useCallback(() => getProfitReport({ dateFrom, dateTo }), [dateFrom, dateTo]);
  const query = useQuery(load);
  return (
    <div className="space-y-5">
      <ReportToolbar period={period} onPeriod={onPeriod} choices={[{ type: "PROFIT" }]}>
        <SegmentedControl
          label="Kelompokkan"
          value={groupBy}
          onChange={setGroupBy}
          options={[
            { value: "day", label: "Per hari" },
            { value: "medicine", label: "Per obat" },
          ]}
          onCanvas
          className="order-last col-span-2 justify-self-start sm:order-none"
        />
      </ReportToolbar>
      <ReportView
        query={query}
        summary={({ summary }) => (
          <>
            <KpiStrip
              items={[
                { label: "Laba kotor obat", value: formatRupiah(summary.gross_profit) },
                { label: "Margin", value: summary.margin_percent === null ? "-" : formatPercent(summary.margin_percent) },
                { label: "Omzet obat setelah diskon", value: formatRupiah(summary.drug_revenue) },
                { label: "Harga pokok", value: formatRupiah(summary.cost) },
              ]}
            />
            <Notice>
              Laba kotor adalah omzet obat setelah diskon dikurangi harga pokok batch saat terjual. Biaya konsultasi{" "}
              {formatRupiah(summary.consultation_fee)} tidak dihitung sebagai laba obat.
              {groupBy === "medicine" &&
                summary.transaction_discount > 0 &&
                ` Diskon transaksi ${formatRupiah(summary.transaction_discount)} tidak dibagi ke masing-masing obat, jadi jumlah laba di tabel lebih besar sebanyak itu.`}
            </Notice>
          </>
        )}
        rows={(data) => (groupBy === "medicine" ? data.by_medicine : activeDays(data.by_day, (row) => row.drug_revenue > 0 || row.cost > 0))}
        columns={PROFIT_COLUMNS[groupBy]}
        rowKey={(row) => row.date ?? row.medicine_id}
      />
    </div>
  );
}

const qtyColumn = (key, header) => ({ key, header, align: "right", render: (row) => <Count>{formatNumber(row[key])}</Count> });
const INVENTORY_COLUMNS = [
  {
    key: "name",
    header: "Obat",
    mobile: "title",
    render: (row) => (
      <span className="font-semibold">
        {row.medicine_name} <span className="font-normal text-[#5C5C60]">({row.unit})</span>
      </span>
    ),
  },
  qtyColumn("opening_qty", "Awal"),
  qtyColumn("received_qty", "Masuk"),
  qtyColumn("sold_qty", "Terjual"),
  qtyColumn("dispensed_qty", "Diserahkan"),
  qtyColumn("adjusted_qty", "Penyesuaian"),
  qtyColumn("reversed_qty", "Pembatalan"),
  { key: "closing_qty", header: "Akhir", align: "right", render: (row) => <span className="font-mono text-[13px] font-semibold tabular-nums">{formatNumber(row.closing_qty)}</span> },
];

/** Sisa batch dibandingkan dengan jumlah seluruh mutasinya. Keduanya harus selalu sama. */
function ReconciliationNotice() {
  const allowed = useCan()("inventory.read");
  const { data } = useQuery(allowed ? getReconciliation : null);
  if (!data) return null;
  if (data.is_balanced) {
    return (
      <Notice tone="success">
        Stok cocok dengan catatannya: {formatNumber(data.checked_batches)} batch dan {formatNumber(data.checked_movements)} mutasi diperiksa.
      </Notice>
    );
  }
  return (
    <Notice tone="danger" title="Stok tidak cocok dengan catatan mutasinya">
      <p>Jangan menyesuaikan stok dulu. Hubungi pengelola sistem.</p>
      <ul className="mt-1.5 space-y-0.5">
        {data.mismatches.map((row) => (
          <li key={row.batch_id}>
            {row.medicine_name}, batch {row.batch_no ?? "tanpa nomor"}: sisa {formatNumber(row.remaining_qty)}, menurut mutasi {formatNumber(row.ledger_qty)}
          </li>
        ))}
      </ul>
    </Notice>
  );
}

function InventoryReport({ period, onPeriod }) {
  const { dateFrom, dateTo } = period;
  const load = useCallback(() => getInventoryReport({ dateFrom, dateTo }), [dateFrom, dateTo]);
  const query = useQuery(load);
  return (
    <div className="space-y-5">
      <ReportToolbar period={period} onPeriod={onPeriod} choices={[{ type: "STOCK_MOVEMENTS" }]} />
      <ReconciliationNotice />
      <ReportView
        query={query}
        summary={({ valuation }) =>
          valuation && (
            <>
              <KpiStrip
                items={[
                  { label: "Nilai stok layak jual", value: formatRupiah(valuation.sellable_value) },
                  { label: "Nilai stok kedaluwarsa", value: formatRupiah(valuation.expired_value), badge: valuation.expired_value > 0 && "Belum dimusnahkan", tone: "danger" },
                  { label: "Nilai stok karantina", value: formatRupiah(valuation.quarantined_value) },
                ]}
              />
              <p className="px-0.5 text-[12.5px] text-[#5C5C60]">
                Nilai stok dihitung dari harga pokok batch per {formatDateWIB(valuation.as_of)}, bukan pada akhir periode laporan.
              </p>
            </>
          )
        }
        rows={(data) => data.rows}
        columns={INVENTORY_COLUMNS}
        rowKey={(row) => row.medicine_id}
        minWidth={860}
      />
    </div>
  );
}

const PRESCRIPTION_COLUMNS = [
  nameColumn("doctor_name", "Dokter"),
  { key: "total", header: "Total", align: "right", render: (row) => <span className="font-mono text-[13px] font-semibold tabular-nums">{formatNumber(row.total)}</span> },
  count("active", "Aktif"),
  count("partially_dispensed", "Diambil sebagian"),
  count("completed", "Selesai"),
  count("expired", "Kedaluwarsa"),
  count("cancelled", "Dibatalkan"),
  count("draft", "Draf"),
  count("archived", "Arsip"),
];

function PrescriptionReport({ period, onPeriod }) {
  const { dateFrom, dateTo } = period;
  const load = useCallback(() => getPrescriptionReport({ dateFrom, dateTo }), [dateFrom, dateTo]);
  const query = useQuery(load);
  return (
    <div className="space-y-5">
      <ReportToolbar period={period} onPeriod={onPeriod} choices={[{ type: "PRESCRIPTIONS" }]} />
      <ReportView
        query={query}
        summary={({ summary }) => (
          <KpiStrip
            items={[
              { label: "Resep ditulis", value: formatNumber(summary.total) },
              { label: "Masih bisa diserahkan", value: formatNumber(summary.active + summary.partially_dispensed) },
              { label: "Selesai", value: formatNumber(summary.completed) },
              { label: "Lewat masa berlaku", value: formatNumber(summary.expired) },
            ]}
          />
        )}
        rows={(data) => data.rows}
        columns={PRESCRIPTION_COLUMNS}
        rowKey={(row) => row.doctor_id}
        minWidth={860}
      />
    </div>
  );
}

function ExportJobs() {
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(null);
  const load = useCallback(() => listExports({ page }), [page]);
  const jobs = useQuery(load);

  async function download(job) {
    setBusy(job.id);
    const result = await downloadExport(job.id);
    setBusy(null);
    if (!notifyResult(result)) return;
    try {
      await saveFile(result.data.blob, result.data.fileName);
    } catch {
      notify("Berkas tidak bisa disimpan di lokasi itu.", "error");
    }
  }

  const columns = [
    {
      key: "title",
      header: "Berkas",
      mobile: "title",
      render: (job) => (
        <span className="block">
          <span className="block font-semibold">{EXPORT_TYPES[job.type].label}</span>
          <span className="block font-mono text-[12px] text-[#5C5C60] break-all">{job.file_name ?? job.format}</span>
        </span>
      ),
    },
    { key: "created", header: "Diminta", render: (job) => <span className="font-mono text-[12.5px]">{formatTimestampWIB(job.created_at)}</span> },
    { key: "rows", header: "Baris", align: "right", render: (job) => <Count>{job.row_count === null ? "-" : formatNumber(job.row_count)}</Count> },
    { key: "size", header: "Ukuran", align: "right", render: (job) => <Count>{job.size_bytes === null ? "-" : formatBytes(job.size_bytes)}</Count> },
    {
      key: "status",
      header: "Status",
      mobile: "side",
      render: (job) => (
        <span className="inline-flex flex-col gap-1">
          <StatusBadge tone={EXPORT_STATUS[job.status].tone}>{EXPORT_STATUS[job.status].label}</StatusBadge>
          {job.error_message && <span className="text-[12px] text-[#B91C1C]">{job.error_message}</span>}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      mobile: "actions",
      render: (job) =>
        job.status === "SUCCESS" && (
          <Button variant="soft" size="sm" loading={busy === job.id} onClick={() => download(job)}>
            <FileDown className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
            Unduh
          </Button>
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <p className="px-0.5 text-[13px] text-[#5C5C60]">Hanya berkas yang Anda minta sendiri. Server menghapusnya otomatis setelah masa simpan habis.</p>
      <DataList
        query={jobs}
        columns={columns}
        onPage={setPage}
        minWidth={760}
        empty={
          <EmptyState icon={Download} title="Belum ada berkas ekspor">
            Tekan Ekspor di laporan atau histori untuk membuatnya.
          </EmptyState>
        }
      />
    </div>
  );
}
