import React, { useCallback, useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  CheckCircle2,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Pill,
  ReceiptText,
  RotateCcw,
  X,
} from "lucide-react";
import {
  Button,
  Card,
  DatePickerField,
  KpiBadge,
  Modal,
  Popover,
  SearchInput,
  SegmentedControl,
} from "../components/ui";
import { HistoryResponsiveList } from "../components/dispensing/HistoryResponsiveList";
import { DispensingPreviewModal } from "../components/dispensing/DispensingPreviewModal";
import { VoidTransactionModal } from "../components/dispensing/VoidTransactionModal";
import { getDispensingLogs } from "../services";
import {
  exportCsv,
  exportExcel,
  formatTimestampWIB,
  getWibTodayISO,
} from "../utils/platform";
import { TACTILE_SPRING } from "../utils/motion";

const STATUS_OPTIONS = [
  { value: "ALL", label: "Semua" },
  { value: "COMPLETED", label: "Valid" },
  { value: "VOIDED", label: "Void" },
];

const HISTORY_EXCEL_COLUMNS = [
  { header: "Tanggal & Jam (WIB)", width: 24, type: "string" },
  { header: "No. Resep", width: 16, type: "string" },
  { header: "Nama Pasien", width: 22, type: "string" },
  { header: "Identitas Pembeda", width: 20, type: "string" },
  { header: "Nama Obat", width: 24, type: "string" },
  { header: "Qty Diambil", width: 14, type: "number" },
  { header: "Satuan", width: 10, type: "string" },
  { header: "Sisa Setelah Ambil", width: 19, type: "number" },
  { header: "Petugas", width: 16, type: "string" },
  { header: "Status (Valid/Void)", width: 19, type: "string" },
  { header: "Alasan Void", width: 28, type: "string", maxWidth: 48 },
];

function flattenLogsForExcel(logs = []) {
  const rows = [];
  for (const log of logs) {
    const items = log.items && log.items.length > 0 ? log.items : [null];
    const timestamp = formatTimestampWIB(log.dispensed_at);
    const statusLabel = log.status === "VOIDED" ? "Void" : "Valid";

    for (const item of items) {
      rows.push([
        timestamp,
        log.prescription_no || "-",
        log.patient_name || "-",
        log.patient_identifier || "-",
        item ? item.medicine_name : "-",
        item ? Number(item.qty_taken) || 0 : 0,
        item ? item.unit || "-" : "-",
        item ? Number(item.remaining_after) || 0 : 0,
        log.operator_name || "-",
        statusLabel,
        log.void_reason || "",
      ]);
    }
  }
  return rows;
}

export function History({
  operatorName = "Apt. Rina",
  refreshSignal = 0,
  onOpenPrescription,
  onDataChange,
  onNotify,
}) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [previewTarget, setPreviewTarget] = useState(null);
  const [voidTarget, setVoidTarget] = useState(null);
  const [exporting, setExporting] = useState(false);

  // Export menu state (Popover on Desktop md:+, Bottom Sheet on Mobile < md)
  const prefersReduced = useReducedMotion();
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportSheetOpen, setExportSheetOpen] = useState(false);

  const fetchLogs = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      const res = await getDispensingLogs({
        search,
        dateFrom,
        dateTo,
        status: statusFilter,
      });
      if (res.ok) setLogs(res.data);
      else onNotify?.(res.error || "Gagal memuat histori pengambilan.", "error");
      setLoading(false);
    },
    [search, dateFrom, dateTo, statusFilter, onNotify]
  );

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs, refreshSignal]);

  const stats = useMemo(() => {
    let validCount = 0;
    let voidCount = 0;
    let totalUnitsValid = 0;

    for (const log of logs) {
      if (log.status === "VOIDED") {
        voidCount += 1;
      } else {
        validCount += 1;
        totalUnitsValid += (log.items || []).reduce(
          (sum, it) => sum + (Number(it.qty_taken) || 0),
          0
        );
      }
    }

    return {
      total: logs.length,
      validCount,
      voidCount,
      totalUnitsValid,
    };
  }, [logs]);

  const hasActiveFilter = Boolean(
    search.trim() || dateFrom || dateTo || statusFilter !== "ALL"
  );

  function resetFilters() {
    setSearch("");
    setDateFrom("");
    setDateTo("");
    setStatusFilter("ALL");
  }

  function handleOpenExport() {
    if (logs.length === 0) {
      onNotify?.("Tidak ada data histori untuk diekspor.", "error");
      return;
    }
    const isMobile =
      typeof window !== "undefined" ? window.innerWidth < 768 : false;
    if (isMobile) {
      setExportSheetOpen(true);
    } else {
      setExportMenuOpen((v) => !v);
    }
  }

  async function handleExportExcel() {
    setExportMenuOpen(false);
    setExportSheetOpen(false);

    if (logs.length === 0) {
      onNotify?.("Tidak ada data histori untuk diekspor.", "error");
      return;
    }

    const rows = flattenLogsForExcel(logs);
    setExporting(true);
    const filename = `histori-pengambilan-${getWibTodayISO()}.xlsx`;

    const res = await exportExcel({
      filename,
      sheetName: "Histori Pengambilan",
      columns: HISTORY_EXCEL_COLUMNS,
      rows,
    });
    setExporting(false);

    if (!res.ok) {
      onNotify?.(res.error || "Gagal mengekspor Excel (.xlsx).", "error");
      return;
    }
    if (res.data?.cancelled) return;

    onNotify?.(
      `${res.data.rowCount} baris histori berhasil diekspor ke Excel (.xlsx).`,
      "success"
    );
  }

  async function handleExportCsv() {
    setExportMenuOpen(false);
    setExportSheetOpen(false);

    if (logs.length === 0) {
      onNotify?.("Tidak ada data histori untuk diekspor.", "error");
      return;
    }

    setExporting(true);
    const headers = [
      "Tanggal & Jam (WIB)",
      "No. Resep",
      "Nama Pasien",
      "Identitas Pembeda",
      "Obat & Qty Diambil",
      "Sisa Setelah Ambil",
      "Petugas",
      "Status",
      "Catatan",
      "Alasan Void",
      "Di-void Oleh",
      "Waktu Void (WIB)",
    ];

    const rows = logs.map((log) => {
      const items = log.items || [];
      const obatSummary = items
        .map((it) => `${it.medicine_name} x${it.qty_taken} ${it.unit}`)
        .join("; ");
      const sisaSummary = items
        .map((it) => `${it.medicine_name}: ${it.remaining_after} ${it.unit}`)
        .join("; ");

      return [
        formatTimestampWIB(log.dispensed_at),
        log.prescription_no || "-",
        log.patient_name,
        log.patient_identifier || "-",
        obatSummary,
        sisaSummary,
        log.operator_name || "-",
        log.status === "VOIDED" ? "VOID" : "Valid",
        log.notes || "",
        log.void_reason || "",
        log.voided_by || "",
        log.voided_at ? formatTimestampWIB(log.voided_at) : "",
      ];
    });

    const filename = `histori-pengambilan-${getWibTodayISO()}.csv`;
    const res = await exportCsv({ filename, headers, rows });
    setExporting(false);

    if (!res.ok) {
      onNotify?.(res.error || "Gagal mengekspor CSV.", "error");
      return;
    }
    if (res.data?.cancelled) return;

    onNotify?.(
      `${res.data.rowCount} baris histori berhasil diekspor ke CSV.`,
      "success"
    );
  }

  async function handleVoidSuccess() {
    await fetchLogs({ silent: true });
    onDataChange?.();
    onNotify?.(
      "Transaksi di-void & sisa limit obat telah dikembalikan ke resep.",
      "info"
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[26px] md:text-[30px] font-medium tracking-[-0.025em] text-[#141416] leading-tight">
            Histori Pengambilan
          </h1>
          <span className="text-[12.5px] font-mono text-[#8E8E93] tabular-nums">
            {stats.total} log
          </span>
        </div>

        {/* Export: Lightweight Popover (Desktop md:+) / Bottom Sheet Trigger (Mobile < md) */}
        <div className="md:hidden">
          <Button
            variant="primary"
            loading={exporting}
            disabled={logs.length === 0}
            aria-haspopup="dialog"
            aria-expanded={exportSheetOpen}
            onClick={handleOpenExport}
          >
            <Download className="w-4 h-4" strokeWidth={1.85} />
            Export
            <ChevronDown className="w-4 h-4 opacity-80" strokeWidth={2} />
          </Button>
        </div>

        <div className="hidden md:block">
          <Popover
            open={exportMenuOpen}
            onOpenChange={setExportMenuOpen}
            surface="dark"
            align="right"
            panelWidth={268}
            gap={10}
            trigger={
              <Button
                variant="primary"
                loading={exporting}
                disabled={logs.length === 0}
                aria-haspopup="menu"
                aria-expanded={exportMenuOpen}
                onClick={handleOpenExport}
              >
                <Download className="w-4 h-4" strokeWidth={1.85} />
                Export
                <motion.span
                  animate={{ rotate: exportMenuOpen ? 180 : 0 }}
                  transition={prefersReduced ? { duration: 0 } : TACTILE_SPRING}
                  className="inline-flex"
                >
                  <ChevronDown className="w-4 h-4 opacity-80" strokeWidth={2} />
                </motion.span>
              </Button>
            }
          >
            <div className="p-1 space-y-1 text-white">
              <button
                type="button"
                role="menuitem"
                onClick={handleExportExcel}
                className="tap-clean w-full rounded-[14px] px-3 py-2.5 text-left hover:bg-white/10 transition-colors flex items-start gap-3 cursor-pointer"
              >
                <div className="w-9 h-9 rounded-full bg-[#E07028]/25 text-[#F8A870] flex items-center justify-center shrink-0 mt-0.5">
                  <FileSpreadsheet className="w-4 h-4" strokeWidth={1.85} />
                </div>
                <div className="min-w-0">
                  <div className="text-[13.5px] font-semibold text-white leading-snug">
                    Export Excel (.xlsx)
                  </div>
                  <div className="text-[11.5px] text-white/60 leading-snug mt-0.5">
                    1 baris per obat · angka siap hitung
                  </div>
                </div>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={handleExportCsv}
                className="tap-clean w-full rounded-[14px] px-3 py-2.5 text-left hover:bg-white/10 transition-colors flex items-start gap-3 cursor-pointer"
              >
                <div className="w-9 h-9 rounded-full bg-white/10 text-white/80 flex items-center justify-center shrink-0 mt-0.5">
                  <FileText className="w-4 h-4" strokeWidth={1.85} />
                </div>
                <div className="min-w-0">
                  <div className="text-[13.5px] font-semibold text-white leading-snug">
                    Export CSV (.csv)
                  </div>
                  <div className="text-[11.5px] text-white/60 leading-snug mt-0.5">
                    Format teks universal (UTF-8)
                  </div>
                </div>
              </button>
            </div>
          </Popover>
        </div>
      </div>

      {/* KPI Strip directly on warm canvas */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-6 px-0.5">
        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] text-[#5C5C60]">Total Log (Filter)</span>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[24px] md:text-[28px] font-mono font-medium text-[#141416] tabular-nums leading-none">
              {stats.total}
            </span>
            <KpiBadge icon={ReceiptText}>Entri</KpiBadge>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] text-[#5C5C60]">Transaksi Valid</span>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[24px] md:text-[28px] font-mono font-medium text-[#141416] tabular-nums leading-none">
              {stats.validCount}
            </span>
            <KpiBadge icon={CheckCircle2} tone="success">
              Selesai
            </KpiBadge>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] text-[#5C5C60]">Unit Diambil (Valid)</span>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[24px] md:text-[28px] font-mono font-medium text-[#141416] tabular-nums leading-none">
              {stats.totalUnitsValid}
            </span>
            <KpiBadge icon={Pill}>Unit</KpiBadge>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] text-[#5C5C60]">Koreksi (Void)</span>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[24px] md:text-[28px] font-mono font-medium text-[#141416] tabular-nums leading-none">
              {stats.voidCount}
            </span>
            <KpiBadge
              icon={stats.voidCount > 0 ? RotateCcw : undefined}
              tone={stats.voidCount > 0 ? "danger" : "white"}
            >
              {stats.voidCount > 0 ? "Dibatalkan" : "Bersih"}
            </KpiBadge>
          </div>
        </div>
      </section>

      {/* Filters Card */}
      <Card className="p-4 md:p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 flex-1">
            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-medium text-[#141416] px-0.5 leading-tight">
                Cari Pasien / Obat
              </label>
              <SearchInput
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Nama, identitas, no. resep, obat..."
                shortcutHint=""
              />
            </div>

            <div className="relative">
              <DatePickerField
                label="Dari Tanggal"
                value={dateFrom}
                onChange={setDateFrom}
              />
              {dateFrom && (
                <button
                  type="button"
                  onClick={() => setDateFrom("")}
                  aria-label="Hapus filter dari tanggal"
                  className="tap-clean absolute -top-1 right-0 min-h-[32px] px-2 text-[11.5px] text-[#8E8E93] hover:text-[#B91C1C] inline-flex items-center gap-0.5 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  Hapus
                </button>
              )}
            </div>

            <div className="relative sm:col-span-2 lg:col-span-1">
              <DatePickerField
                label="Sampai Tanggal"
                value={dateTo}
                onChange={setDateTo}
                align="right"
              />
              {dateTo && (
                <button
                  type="button"
                  onClick={() => setDateTo("")}
                  aria-label="Hapus filter sampai tanggal"
                  className="tap-clean absolute -top-1 right-0 min-h-[32px] px-2 text-[11.5px] text-[#8E8E93] hover:text-[#B91C1C] inline-flex items-center gap-0.5 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  Hapus
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <SegmentedControl
              value={statusFilter}
              onChange={setStatusFilter}
              options={STATUS_OPTIONS}
            />
            {hasActiveFilter && (
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                <X className="w-3.5 h-3.5" />
                Reset
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Responsive Table (Desktop) ↔ Tactile Cards (Mobile) */}
      <HistoryResponsiveList
        logs={logs}
        loading={loading}
        hasActiveFilter={hasActiveFilter}
        onResetFilter={resetFilters}
        onPreview={(log) => setPreviewTarget(log)}
        onOpenPrescription={onOpenPrescription}
      />

      {/* Mobile Export Bottom Sheet (< 768px) */}
      <Modal
        open={exportSheetOpen}
        onClose={() => setExportSheetOpen(false)}
        title="Export Histori Pengambilan"
        subtitle={`${logs.length} log mengikuti filter aktif`}
        maxWidth="max-w-sm"
      >
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleExportExcel}
            className="tap-clean w-full min-h-[64px] rounded-[20px] bg-[#F9F9F9] hover:bg-[#F1F1F1] active:scale-[0.99] border border-[#EFEFEF] px-4 py-3 text-left flex items-center gap-3.5 transition-all cursor-pointer"
          >
            <div className="w-11 h-11 rounded-full bg-[#FFF3EB] text-[#E07028] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" strokeWidth={1.85} />
            </div>
            <div className="min-w-0">
              <div className="text-[14.5px] font-semibold text-[#141416]">
                Export Excel (.xlsx)
              </div>
              <div className="text-[12px] text-[#8E8E93]">
                1 baris per obat · angka siap dihitung
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="tap-clean w-full min-h-[64px] rounded-[20px] bg-[#F9F9F9] hover:bg-[#F1F1F1] active:scale-[0.99] border border-[#EFEFEF] px-4 py-3 text-left flex items-center gap-3.5 transition-all cursor-pointer"
          >
            <div className="w-11 h-11 rounded-full bg-[#F1F1F1] text-[#5C5C60] flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" strokeWidth={1.85} />
            </div>
            <div className="min-w-0">
              <div className="text-[14.5px] font-semibold text-[#141416]">
                Export CSV (.csv)
              </div>
              <div className="text-[12px] text-[#8E8E93]">
                Format teks universal (UTF-8)
              </div>
            </div>
          </button>
        </div>
      </Modal>

      {/* Preview Copy Prescription (Apograph) Modal */}
      <DispensingPreviewModal
        open={Boolean(previewTarget)}
        onClose={() => setPreviewTarget(null)}
        log={previewTarget}
        onRequestVoid={(log) => setVoidTarget(log)}
        onNotify={onNotify}
      />

      {/* Global Void / Correction Modal */}
      <VoidTransactionModal
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        log={voidTarget}
        operatorName={operatorName}
        onSuccess={handleVoidSuccess}
      />
    </div>
  );
}
