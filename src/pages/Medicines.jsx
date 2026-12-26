import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  FileSpreadsheet,
  FileText,
  Pill,
  Plus,
  SearchX,
} from "lucide-react";
import {
  Button,
  Card,
  KpiBadge,
  SearchInput,
  SegmentedControl,
  StatusBadge,
} from "../components/ui";
import { MedicinePurchaseModal } from "../components/medicines/MedicinePurchaseModal";
import { getMedicinePurchases, getMedicines } from "../services";
import {
  exportExcel,
  formatDateWIB,
  formatTimestampWIB,
  getWibTodayISO,
} from "../utils/platform";

const LOW_STOCK_LIMIT = 10;

function getStockBadge(qty) {
  const n = Number(qty) || 0;
  if (n <= 0) return { label: "Habis", tone: "danger" };
  if (n <= LOW_STOCK_LIMIT) return { label: "Menipis", tone: "warning" };
  return { label: "Aman", tone: "success" };
}

const MEDICINE_EXCEL_COLUMNS = [
  { header: "Nama Obat", width: 28, type: "string" },
  { header: "Satuan", width: 12, type: "string" },
  { header: "Jumlah Stok", width: 15, type: "number" },
  { header: "Status Stok", width: 14, type: "string" },
  { header: "Terakhir Diperbarui (WIB)", width: 25, type: "string" },
];

const PURCHASE_EXCEL_COLUMNS = [
  { header: "Tanggal Faktur", width: 18, type: "string" },
  { header: "No. Faktur Pembelian", width: 22, type: "string" },
  { header: "Nama Obat", width: 26, type: "string" },
  { header: "Jumlah Masuk", width: 15, type: "number" },
];

export function Medicines({
  refreshSignal = 0,
  onDataChange,
  onNotify,
}) {
  const [tab, setTab] = useState("stock"); // "stock" | "purchases"
  const [medicines, setMedicines] = useState([]);
  const [allMedicines, setAllMedicines] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const loadData = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      const [allMedRes, medRes, purRes] = await Promise.all([
        getMedicines({}),
        getMedicines({ search: tab === "stock" ? search : "" }),
        getMedicinePurchases({ search: tab === "purchases" ? search : "" }),
      ]);
      if (allMedRes.ok) setAllMedicines(allMedRes.data);
      if (medRes.ok) setMedicines(medRes.data);
      else onNotify?.(medRes.error || "Gagal memuat indeks obat.", "error");
      if (purRes.ok) setPurchases(purRes.data);
      else onNotify?.(purRes.error || "Gagal memuat riwayat faktur.", "error");
      setLoading(false);
    },
    [tab, search, onNotify]
  );

  useEffect(() => {
    loadData();
  }, [loadData, refreshSignal]);

  const stats = useMemo(() => {
    const totalUnits = allMedicines.reduce(
      (sum, m) => sum + (Number(m.stock_qty) || 0),
      0
    );
    const lowCount = allMedicines.filter(
      (m) => (Number(m.stock_qty) || 0) <= LOW_STOCK_LIMIT
    ).length;
    return {
      totalKinds: allMedicines.length,
      totalUnits,
      lowCount,
      purchaseCount: purchases.length,
    };
  }, [allMedicines, purchases]);

  async function handleExportExcel() {
    const isStock = tab === "stock";
    const rows = isStock
      ? medicines.map((m) => [
          m.name,
          m.unit,
          Number(m.stock_qty) || 0,
          getStockBadge(m.stock_qty).label,
          formatTimestampWIB(m.updated_at),
        ])
      : purchases.map((p) => [
          formatDateWIB(p.purchase_date),
          p.invoice_no,
          p.medicine_name,
          Number(p.qty) || 0,
        ]);

    if (rows.length === 0) {
      onNotify?.("Tidak ada data untuk diekspor.", "error");
      return;
    }

    setExporting(true);
    const today = getWibTodayISO();
    const res = await exportExcel({
      filename: isStock
        ? `indeks-obat-${today}.xlsx`
        : `riwayat-faktur-obat-${today}.xlsx`,
      sheetName: isStock ? "Indeks Obat" : "Riwayat Faktur",
      columns: isStock ? MEDICINE_EXCEL_COLUMNS : PURCHASE_EXCEL_COLUMNS,
      rows,
    });
    setExporting(false);

    if (!res.ok) {
      onNotify?.(res.error || "Gagal mengekspor Excel (.xlsx).", "error");
      return;
    }
    if (res.data?.cancelled) return;

    onNotify?.(
      `${res.data.rowCount} baris berhasil diekspor ke Excel (.xlsx).`,
      "success"
    );
  }

  async function handlePurchaseSuccess(result) {
    await loadData({ silent: true });
    onDataChange?.();
    onNotify?.(
      result.created
        ? `Obat baru ${result.medicine.name} ditambahkan (+${result.purchase.qty} ${result.medicine.unit}).`
        : `Stok ${result.medicine.name} ditambah +${result.purchase.qty} (kini ${result.medicine.stock_qty} ${result.medicine.unit}).`,
      "success"
    );
  }

  const activeCount = tab === "stock" ? medicines.length : purchases.length;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[26px] md:text-[30px] font-medium tracking-[-0.025em] text-[#141416] leading-tight">
            Indeks Obat
          </h1>
          <span className="text-[12.5px] font-mono text-[#8E8E93] tabular-nums">
            {stats.totalKinds} obat
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            loading={exporting}
            disabled={activeCount === 0}
            onClick={handleExportExcel}
          >
            <FileSpreadsheet className="w-4 h-4 text-[#E07028]" strokeWidth={1.85} />
            Export (.xlsx)
          </Button>
          <Button variant="primary" onClick={() => setModalOpen(true)}>
            <Plus className="w-4 h-4" strokeWidth={2} />
            Tambah Obat
          </Button>
        </div>
      </div>

      {/* KPI Strip directly on warm canvas */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-6 px-0.5">
        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] text-[#5C5C60]">Jenis Obat</span>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[24px] md:text-[28px] font-mono font-medium text-[#141416] tabular-nums leading-none">
              {stats.totalKinds}
            </span>
            <KpiBadge icon={Pill}>Aktif</KpiBadge>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] text-[#5C5C60]">Total Unit Stok</span>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[24px] md:text-[28px] font-mono font-medium text-[#141416] tabular-nums leading-none">
              {stats.totalUnits}
            </span>
            <KpiBadge>Unit</KpiBadge>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] text-[#5C5C60]">Stok Menipis / Habis</span>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[24px] md:text-[28px] font-mono font-medium text-[#141416] tabular-nums leading-none">
              {stats.lowCount}
            </span>
            <KpiBadge
              icon={stats.lowCount > 0 ? AlertTriangle : undefined}
              tone={stats.lowCount > 0 ? "warning" : "success"}
            >
              ≤ {LOW_STOCK_LIMIT} unit
            </KpiBadge>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] text-[#5C5C60]">Faktur Pembelian</span>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[24px] md:text-[28px] font-mono font-medium text-[#141416] tabular-nums leading-none">
              {stats.purchaseCount}
            </span>
            <KpiBadge icon={FileText}>Tercatat</KpiBadge>
          </div>
        </div>
      </section>

      {/* Tabs + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <SegmentedControl
          value={tab}
          onChange={(val) => {
            setTab(val);
            setSearch("");
          }}
          options={[
            { value: "stock", label: "Stok Obat", count: allMedicines.length },
            { value: "purchases", label: "Riwayat Faktur" },
          ]}
          className="bg-white p-1 shadow-[0_1px_2px_rgba(0,0,0,0.03)] self-start"
        />

        <div className="w-full md:w-[340px]">
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === "stock"
                ? "Cari nama obat..."
                : "Cari no. faktur atau nama obat..."
            }
            shortcutHint=""
            inputClassName="bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
          />
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <Card className="p-5 space-y-3 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-14 rounded-[18px] bg-[#F5F5F5]" />
          ))}
        </Card>
      ) : activeCount === 0 ? (
        <Card className="py-14 px-6 flex flex-col items-center justify-center text-center gap-2.5">
          <div className="w-12 h-12 rounded-full bg-[#F1F1F1] text-[#8E8E93] flex items-center justify-center">
            {search.trim() ? (
              <SearchX className="w-5 h-5" strokeWidth={1.6} />
            ) : (
              <Pill className="w-5 h-5" strokeWidth={1.6} />
            )}
          </div>
          <div className="text-[15px] font-medium text-[#141416]">
            {search.trim()
              ? "Data tidak ditemukan"
              : tab === "stock"
              ? "Belum ada indeks obat"
              : "Belum ada riwayat faktur"}
          </div>
          <Button
            variant="primary"
            size="sm"
            className="mt-1"
            onClick={() => setModalOpen(true)}
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2} />
            Tambah Obat
          </Button>
        </Card>
      ) : tab === "stock" ? (
        <>
          {/* Desktop / Tablet Stock Table */}
          <Card className="hidden md:block p-5 lg:p-6 overflow-hidden">
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full border-collapse min-w-[600px]">
                <thead>
                  <tr className="border-b border-[#EFEFEF]">
                    <th className="text-left text-[11.5px] font-medium text-[#8E8E93] pb-3 pr-3">
                      Nama Obat
                    </th>
                    <th className="text-left text-[11.5px] font-medium text-[#8E8E93] pb-3 px-2.5 w-[110px]">
                      Satuan
                    </th>
                    <th className="text-right text-[11.5px] font-medium text-[#8E8E93] pb-3 px-2.5 w-[140px]">
                      Jumlah Obat
                    </th>
                    <th className="text-left text-[11.5px] font-medium text-[#8E8E93] pb-3 px-2.5 w-[120px]">
                      Status
                    </th>
                    <th className="text-right text-[11.5px] font-medium text-[#8E8E93] pb-3 pl-2.5 w-[200px]">
                      Diperbarui (WIB)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEFEF]">
                  {medicines.map((med) => {
                    const badge = getStockBadge(med.stock_qty);
                    return (
                      <tr key={med.id} className="hover:bg-[#FAFAFA] transition-colors">
                        <td className="py-3.5 pr-3 text-[14px] font-semibold text-[#141416]">
                          {med.name}
                        </td>
                        <td className="py-3.5 px-2.5 text-[13px] text-[#5C5C60]">
                          {med.unit}
                        </td>
                        <td className="py-3.5 px-2.5 text-right font-mono text-[15px] font-semibold text-[#141416] tabular-nums">
                          {med.stock_qty}
                        </td>
                        <td className="py-3.5 px-2.5">
                          <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                        </td>
                        <td className="py-3.5 pl-2.5 text-right font-mono text-[12px] text-[#8E8E93] tabular-nums">
                          {formatTimestampWIB(med.updated_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Stock Cards */}
          <div className="md:hidden space-y-2.5">
            {medicines.map((med) => {
              const badge = getStockBadge(med.stock_qty);
              return (
                <div
                  key={med.id}
                  className="bg-white rounded-[20px] border border-[#EFEFEF] p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="text-[14.5px] font-semibold text-[#141416] truncate">
                      {med.name}
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                      <span className="font-mono text-[11px] text-[#8E8E93] tabular-nums">
                        {formatDateWIB(med.updated_at)}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-[20px] font-semibold text-[#141416] tabular-nums leading-none">
                      {med.stock_qty}
                    </div>
                    <div className="text-[11px] text-[#8E8E93] mt-0.5">{med.unit}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <>
          {/* Desktop / Tablet Purchase Invoices Table */}
          <Card className="hidden md:block p-5 lg:p-6 overflow-hidden">
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full border-collapse min-w-[600px]">
                <thead>
                  <tr className="border-b border-[#EFEFEF]">
                    <th className="text-left text-[11.5px] font-medium text-[#8E8E93] pb-3 pr-3 w-[150px]">
                      Tanggal
                    </th>
                    <th className="text-left text-[11.5px] font-medium text-[#8E8E93] pb-3 px-2.5 w-[180px]">
                      No. Faktur Pembelian
                    </th>
                    <th className="text-left text-[11.5px] font-medium text-[#8E8E93] pb-3 px-2.5">
                      Nama Obat
                    </th>
                    <th className="text-right text-[11.5px] font-medium text-[#8E8E93] pb-3 pl-2.5 w-[140px]">
                      Jumlah Masuk
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEFEF]">
                  {purchases.map((pur) => (
                    <tr key={pur.id} className="hover:bg-[#FAFAFA] transition-colors">
                      <td className="py-3.5 pr-3 font-mono text-[12.5px] text-[#5C5C60] tabular-nums">
                        {formatDateWIB(pur.purchase_date)}
                      </td>
                      <td className="py-3.5 px-2.5">
                        <span className="font-mono text-[12px] font-medium bg-[#F1F1F1] text-[#141416] px-2.5 py-1 rounded-full">
                          {pur.invoice_no}
                        </span>
                      </td>
                      <td className="py-3.5 px-2.5 text-[13.5px] font-medium text-[#141416]">
                        {pur.medicine_name}
                      </td>
                      <td className="py-3.5 pl-2.5 text-right font-mono text-[14px] font-semibold text-[#166534] tabular-nums">
                        +{pur.qty}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Purchase Cards */}
          <div className="md:hidden space-y-2.5">
            {purchases.map((pur) => (
              <div
                key={pur.id}
                className="bg-white rounded-[20px] border border-[#EFEFEF] p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="text-[14px] font-semibold text-[#141416] truncate">
                    {pur.medicine_name}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                    <span className="bg-[#F1F1F1] text-[#141416] px-2 py-0.5 rounded-full">
                      {pur.invoice_no}
                    </span>
                    <span className="text-[#8E8E93] tabular-nums">
                      {formatDateWIB(pur.purchase_date)}
                    </span>
                  </div>
                </div>
                <div className="font-mono text-[17px] font-semibold text-[#166534] tabular-nums shrink-0">
                  +{pur.qty}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <MedicinePurchaseModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        medicines={allMedicines}
        onSuccess={handlePurchaseSuccess}
      />
    </div>
  );
}
