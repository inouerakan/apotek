import React, { useCallback, useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  CalendarDays,
  ChevronRight,
  Clock,
  Eye,
  FileSpreadsheet,
  FileText,
  History,
  Lock,
  Pencil,
  Plus,
  Stethoscope,
  User,
} from "lucide-react";
import {
  Button,
  Card,
  Modal,
  PillInput,
  PrescriptionStatusBadge,
  SearchInput,
  SegmentedControl,
  TactileListCard,
  TransactionStatusBadge,
} from "../components/ui";
import { PrescriptionIndexList } from "../components/prescriptions/PrescriptionIndexList";
import { QuotaItemCard } from "../components/prescriptions/QuotaItemCard";
import { PrescriptionFormModal } from "../components/prescriptions/PrescriptionFormModal";
import { DispensingReceiptModal } from "../components/dispensing/DispensingReceiptModal";
import { DispensingPreviewModal } from "../components/dispensing/DispensingPreviewModal";
import { VoidTransactionModal } from "../components/dispensing/VoidTransactionModal";
import {
  ERROR_CODES,
  archivePrescription,
  dispensePrescription,
  getDispensingLogs,
  getPrescriptionById,
  getPrescriptions,
} from "../services";
import {
  exportExcel,
  formatDateWIB,
  formatTimestampWIB,
  getWibTodayISO,
} from "../utils/platform";
import { LIQUID_SPRING } from "../utils/motion";
import { cn } from "../utils/format";

const STATUS_FILTERS = [
  { value: "ALL", label: "Semua" },
  { value: "ACTIVE", label: "Aktif" },
  { value: "EXHAUSTED", label: "Habis" },
  { value: "EXPIRED", label: "Kedaluwarsa" },
  { value: "ARCHIVED", label: "Arsip" },
];

const RX_STATUS_LABEL = {
  ACTIVE: "Aktif",
  EXHAUSTED: "Habis",
  EXPIRED: "Kedaluwarsa",
  ARCHIVED: "Arsip",
};

const PRESCRIPTION_EXCEL_COLUMNS = [
  { header: "No. Resep", width: 16, type: "string" },
  { header: "Nama Pasien", width: 22, type: "string" },
  { header: "Identitas Pembeda", width: 20, type: "string" },
  { header: "Status Resep", width: 15, type: "string" },
  { header: "Nama Obat", width: 24, type: "string" },
  { header: "Limit Awal", width: 13, type: "number" },
  { header: "Sisa Limit", width: 13, type: "number" },
  { header: "Satuan", width: 10, type: "string" },
  { header: "Tanggal Kedaluwarsa", width: 20, type: "string" },
];

function flattenPrescriptionsForExcel(prescriptions = []) {
  const rows = [];
  for (const rx of prescriptions) {
    const items = rx.items && rx.items.length > 0 ? rx.items : [null];
    const statusLabel = RX_STATUS_LABEL[rx.status] || rx.status || "-";
    const expiresLabel = rx.expires_at ? formatDateWIB(rx.expires_at) : "Tidak ada";

    for (const item of items) {
      rows.push([
        rx.prescription_no || "-",
        rx.patient_name || "-",
        rx.patient_identifier || "-",
        statusLabel,
        item ? item.medicine_name : "-",
        item ? Number(item.initial_limit) || 0 : 0,
        item ? Number(item.remaining_limit) || 0 : 0,
        item ? item.unit || "-" : "-",
        expiresLabel,
      ]);
    }
  }
  return rows;
}

function getLockBannerInfo(status) {
  if (status === "EXHAUSTED") {
    return {
      tone: "bg-[#FFF3EB] border-[#E07028]/20 text-[#A85010]",
      title: "Kuota Resep Habis",
      desc: "Seluruh item obat pada resep ini telah mencapai sisa limit 0. Gunakan tombol Void pada histori jika terjadi salah input.",
    };
  }
  if (status === "EXPIRED") {
    return {
      tone: "bg-[#FEECEC] border-[#B91C1C]/20 text-[#B91C1C]",
      title: "Resep Kedaluwarsa",
      desc: "Batas tanggal kedaluwarsa sudah terlewati sehingga pengambilan obat dikunci. Perbarui tanggal atau buat resep baru.",
    };
  }
  if (status === "ARCHIVED") {
    return {
      tone: "bg-[#EFEFEF] border-[#D4D4D8] text-[#5C5C60]",
      title: "Resep Diarsipkan (Nonaktif)",
      desc: "Resep ini sudah dinonaktifkan melalui soft delete. Seluruh histori pengambilan lama tetap tersimpan utuh untuk audit.",
    };
  }
  return null;
}

export function Prescriptions({
  operatorName = "Apt. Rina",
  searchInputRef,
  openCreateSignal = 0,
  onConsumeCreateSignal,
  preselectedPatient = null,
  onConsumePreselectedPatient,
  refreshSignal = 0,
  initialSelectedId = null,
  onClearInitialSelected,
  onMobileHeaderChange,
  onDataChange,
  onNotify,
}) {
  // List & filter state
  const [prescriptions, setPrescriptions] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Selection & responsive master-detail state
  const prefersReduced = useReducedMotion();
  const [isMobileView, setIsMobileView] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 768 : false
  );
  const [selectedId, setSelectedId] = useState(null);
  const [selectedRx, setSelectedRx] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [mobileView, setMobileView] = useState("list"); // "list" | "detail"
  const [mobileDetailTab, setMobileDetailTab] = useState("limit"); // "limit" | "history"

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobileView(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Logs for selected prescription
  const [rxLogs, setRxLogs] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Dispensing form state
  const [qtyMap, setQtyMap] = useState({});
  const [dispenseNotes, setDispenseNotes] = useState("");
  const [dispenseOperator, setDispenseOperator] = useState(operatorName);
  const [dispenseError, setDispenseError] = useState("");
  const [dispensing, setDispensing] = useState(false);

  // Modals state
  const [formOpen, setFormOpen] = useState(false);
  const [editingRx, setEditingRx] = useState(null);
  const [activePreselectedPatient, setActivePreselectedPatient] = useState(null);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [archiving, setArchiving] = useState(false);
  const [receiptData, setReceiptData] = useState(null);
  const [previewTarget, setPreviewTarget] = useState(null);
  const [voidTarget, setVoidTarget] = useState(null);
  const [exportingExcel, setExportingExcel] = useState(false);

  // Keep default operator synced when user changes profile in Settings
  useEffect(() => {
    setDispenseOperator(operatorName);
  }, [operatorName]);

  // Fetch prescription index list
  const fetchList = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoadingList(true);
      const res = await getPrescriptions({ search, status: statusFilter });
      if (res.ok) {
        setPrescriptions(res.data);
      } else {
        onNotify?.(res.error || "Gagal memuat indeks resep.", "error");
      }
      setLoadingList(false);
      return res;
    },
    [search, statusFilter, onNotify]
  );

  useEffect(() => {
    fetchList();
  }, [fetchList, refreshSignal]);

  // Fetch selected prescription detail + its dispensing logs
  const fetchDetail = useCallback(
    async (id, { resetForm = false } = {}) => {
      if (!id) {
        setSelectedRx(null);
        setRxLogs([]);
        return;
      }
      setLoadingDetail(true);
      setLoadingLogs(true);
      const [rxRes, logRes] = await Promise.all([
        getPrescriptionById(id),
        getDispensingLogs({ prescriptionId: id }),
      ]);
      setLoadingDetail(false);
      setLoadingLogs(false);

      if (rxRes.ok) {
        setSelectedRx(rxRes.data);
        if (resetForm) {
          setQtyMap({});
          setDispenseNotes("");
          setDispenseError("");
        }
      } else {
        onNotify?.(rxRes.error || "Gagal memuat detail resep.", "error");
      }

      if (logRes.ok) {
        setRxLogs(logRes.data);
      }
    },
    [onNotify]
  );

  // Handle initialSelectedId (e.g. jump from Overview or Histori)
  useEffect(() => {
    if (!initialSelectedId) return;
    setSelectedId(initialSelectedId);
    setMobileView("detail");
    setMobileDetailTab("limit");
    fetchDetail(initialSelectedId, { resetForm: true });
    onClearInitialSelected?.();
  }, [initialSelectedId, fetchDetail, onClearInitialSelected]);

  // Refresh currently selected detail when global refreshSignal fires
  useEffect(() => {
    if (refreshSignal > 0 && selectedId) {
      fetchDetail(selectedId, { resetForm: false });
    }
  }, [refreshSignal, selectedId, fetchDetail]);

  // Auto-select first prescription on Tablet/Desktop when nothing selected yet
  useEffect(() => {
    if (loadingList || prescriptions.length === 0) return;
    const isDesktopOrTablet =
      typeof window !== "undefined" ? window.innerWidth >= 768 : true;
    const existsInList = prescriptions.some((p) => p.id === selectedId);

    if (!selectedId && isDesktopOrTablet) {
      const firstId = prescriptions[0].id;
      setSelectedId(firstId);
      fetchDetail(firstId, { resetForm: true });
    } else if (selectedId && !existsInList && isDesktopOrTablet && !search && statusFilter === "ALL") {
      const firstId = prescriptions[0].id;
      setSelectedId(firstId);
      fetchDetail(firstId, { resetForm: true });
    }
  }, [loadingList, prescriptions, selectedId, fetchDetail, search, statusFilter]);

  // Open "+ Resep Baru" modal when triggered externally (Left Quick Rail / Mobile Header + / Pasien page)
  useEffect(() => {
    if (openCreateSignal > 0) {
      setEditingRx(null);
      setActivePreselectedPatient(preselectedPatient || null);
      setFormOpen(true);
      onConsumeCreateSignal?.();
      if (preselectedPatient) {
        onConsumePreselectedPatient?.();
      }
    }
  }, [
    openCreateSignal,
    preselectedPatient,
    onConsumeCreateSignal,
    onConsumePreselectedPatient,
  ]);

  // Update Mobile Compact Top Header when inside mobile detail view
  useEffect(() => {
    if (!onMobileHeaderChange) return;
    if (mobileView !== "detail" || !selectedRx) {
      onMobileHeaderChange(null);
      return;
    }

    onMobileHeaderChange(
      <div className="flex items-center justify-between gap-2 min-h-[44px]">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileView("list")}
            aria-label="Kembali ke indeks resep"
            className="tap-clean h-11 px-3 rounded-full bg-white border border-[#E3E3E3]/70 text-[#141416] inline-flex items-center gap-1 text-[13px] font-medium shrink-0 cursor-pointer active:scale-95"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={2} />
            <span>Kembali</span>
          </button>
          <div className="min-w-0">
            <div className="text-[14.5px] font-semibold text-[#141416] truncate leading-tight">
              {selectedRx.patient_name}
            </div>
            {selectedRx.patient_identifier && (
              <div className="font-mono text-[10.5px] text-[#8E8E93] truncate leading-tight">
                {selectedRx.patient_identifier}
              </div>
            )}
          </div>
        </div>

        {selectedRx.status !== "ARCHIVED" && (
          <button
            type="button"
            onClick={() => {
              setEditingRx(selectedRx);
              setFormOpen(true);
            }}
            aria-label="Edit Resep"
            className="tap-clean w-11 h-11 rounded-full bg-white border border-[#E3E3E3]/70 text-[#141416] flex items-center justify-center shrink-0 cursor-pointer active:scale-95"
          >
            <Pencil className="w-4 h-4" strokeWidth={1.85} />
          </button>
        )}
      </div>
    );

    return () => onMobileHeaderChange(null);
  }, [mobileView, selectedRx, onMobileHeaderChange]);

  function handleSelectPrescription(rx) {
    setSelectedId(rx.id);
    setMobileView("detail");
    setMobileDetailTab("limit");
    fetchDetail(rx.id, { resetForm: true });
  }

  function handleQtyChange(itemId, value) {
    setQtyMap((prev) => ({ ...prev, [itemId]: value }));
    if (dispenseError) setDispenseError("");
  }

  // Real-time dispensing summary & validation
  const dispensingSummary = useMemo(() => {
    const items = selectedRx?.items || [];
    const selectedItems = [];
    const overLimitItems = [];
    let totalUnits = 0;

    for (const item of items) {
      const raw = Number(qtyMap[item.id]) || 0;
      if (raw <= 0) continue;
      if (item.remaining_limit <= 0 || raw > item.remaining_limit) {
        overLimitItems.push({
          name: item.medicine_name,
          requested: raw,
          remaining: item.remaining_limit,
          unit: item.unit,
        });
      }
      selectedItems.push({
        prescription_item_id: item.id,
        qty_taken: raw,
      });
      totalUnits += raw;
    }

    return {
      selectedItems,
      overLimitItems,
      totalUnits,
      hasSelection: selectedItems.length > 0,
      hasError: overLimitItems.length > 0,
    };
  }, [selectedRx, qtyMap]);

  async function handleVersionConflict(msg) {
    onNotify?.(
      msg ||
        "Data resep baru saja diperbarui dari perangkat lain. Memuat ulang data terbaru...",
      "error"
    );
    await fetchList({ silent: true });
    if (selectedId) {
      await fetchDetail(selectedId, { resetForm: true });
    }
    onDataChange?.();
  }

  async function handleDispenseSubmit() {
    if (!selectedRx) return;

    if (selectedRx.status !== "ACTIVE") {
      setDispenseError("Resep ini sedang terkunci dan tidak dapat diambil.");
      return;
    }

    if (!dispensingSummary.hasSelection) {
      setDispenseError(
        "Masukkan jumlah pengambilan (> 0) pada minimal 1 item obat."
      );
      return;
    }

    if (dispensingSummary.hasError) {
      const first = dispensingSummary.overLimitItems[0];
      setDispenseError(
        `Jumlah diambil untuk ${first.name} (${first.requested}) melebihi sisa limit (${first.remaining} ${first.unit}).`
      );
      return;
    }

    setDispenseError("");
    setDispensing(true);

    const res = await dispensePrescription(selectedRx.id, {
      expected_version: selectedRx.version,
      operator_name: dispenseOperator.trim() || operatorName || "Petugas Apotek",
      notes: dispenseNotes.trim() || null,
      items: dispensingSummary.selectedItems,
    });

    setDispensing(false);

    if (!res.ok) {
      if (res.code === ERROR_CODES.VERSION_CONFLICT) {
        await handleVersionConflict(res.error);
        return;
      }
      setDispenseError(res.error || "Gagal memproses pengambilan obat.");
      onNotify?.(res.error || "Gagal memproses pengambilan obat.", "error");
      return;
    }

    // Atomic success: show receipt, reset form, refresh list & logs
    setReceiptData(res.data);
    setSelectedRx(res.data.prescription);
    setQtyMap({});
    setDispenseNotes("");
    await Promise.all([
      fetchList({ silent: true }),
      fetchDetail(res.data.prescription.id, { resetForm: false }),
    ]);
    onDataChange?.();
    onNotify?.(
      res.data.prescription.status === "EXHAUSTED"
        ? "Pengambilan berhasil — seluruh kuota resep kini Habis."
        : "Pengambilan obat berhasil dicatat.",
      "success"
    );
  }

  async function handleFormSuccess(savedRx, isEdit) {
    setSelectedId(savedRx.id);
    setSelectedRx(savedRx);
    if (!isEdit) {
      setMobileView("detail");
      setMobileDetailTab("limit");
      setQtyMap({});
      setDispenseNotes("");
      setDispenseError("");
    }
    await Promise.all([
      fetchList({ silent: true }),
      fetchDetail(savedRx.id, { resetForm: false }),
    ]);
    onDataChange?.();
    onNotify?.(
      isEdit ? "Perubahan resep berhasil disimpan." : "Resep baru berhasil ditambahkan.",
      "success"
    );
  }

  async function handleConfirmArchive() {
    if (!archiveTarget) return;
    setArchiving(true);
    const res = await archivePrescription(archiveTarget.id, {
      expected_version: archiveTarget.version,
    });
    setArchiving(false);

    if (!res.ok) {
      if (res.code === ERROR_CODES.VERSION_CONFLICT) {
        setArchiveTarget(null);
        await handleVersionConflict(res.error);
        return;
      }
      onNotify?.(res.error || "Gagal mengarsipkan resep.", "error");
      return;
    }

    setArchiveTarget(null);
    setSelectedRx(res.data);
    setQtyMap({});
    setDispenseError("");
    await Promise.all([
      fetchList({ silent: true }),
      fetchDetail(res.data.id, { resetForm: false }),
    ]);
    onDataChange?.();
    onNotify?.("Resep dipindahkan ke Arsip. Histori lama tetap utuh.", "info");
  }

  async function handleVoidSuccess(result) {
    setSelectedRx(result.prescription);
    setQtyMap({});
    setDispenseError("");
    await Promise.all([
      fetchList({ silent: true }),
      fetchDetail(result.prescription.id, { resetForm: false }),
    ]);
    onDataChange?.();
    onNotify?.(
      "Transaksi di-void & sisa limit obat telah dikembalikan ke resep.",
      "info"
    );
  }

  async function handleExportPrescriptionsExcel() {
    if (prescriptions.length === 0) {
      onNotify?.("Tidak ada indeks resep untuk diekspor.", "error");
      return;
    }

    const rows = flattenPrescriptionsForExcel(prescriptions);
    setExportingExcel(true);
    const res = await exportExcel({
      filename: `indeks-resep-${getWibTodayISO()}.xlsx`,
      sheetName: "Indeks Resep",
      columns: PRESCRIPTION_EXCEL_COLUMNS,
      rows,
    });
    setExportingExcel(false);

    if (!res.ok) {
      onNotify?.(res.error || "Gagal mengekspor Excel (.xlsx).", "error");
      return;
    }
    if (res.data?.cancelled) return;

    onNotify?.(
      `${res.data.rowCount} baris indeks resep berhasil diekspor ke Excel (.xlsx).`,
      "success"
    );
  }

  const hasActiveFilter = Boolean(search.trim() || statusFilter !== "ALL");
  const isRxLocked = selectedRx ? selectedRx.status !== "ACTIVE" : true;
  const lockBanner = selectedRx ? getLockBannerInfo(selectedRx.status) : null;
  const lockShortLabel =
    selectedRx?.status === "EXPIRED"
      ? "Kedaluwarsa"
      : selectedRx?.status === "ARCHIVED"
      ? "Arsip — Terkunci"
      : selectedRx?.status === "EXHAUSTED"
      ? "Limit Habis"
      : "Terkunci";

  return (
    <div className="space-y-5 md:space-y-0 md:flex md:flex-col md:gap-4 md:flex-1 md:min-h-0">
      {/* Desktop / Tablet Top Title Row */}
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 shrink-0",
          mobileView === "detail" && "hidden md:flex"
        )}
      >
        <div className="flex items-baseline gap-3">
          <h1 className="text-[26px] md:text-[30px] font-medium tracking-[-0.025em] text-[#141416] leading-tight">
            Indeks Resep
          </h1>
          <span className="text-[12.5px] font-mono text-[#8E8E93] tabular-nums">
            {prescriptions.length} resep
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            loading={exportingExcel}
            disabled={prescriptions.length === 0}
            onClick={handleExportPrescriptionsExcel}
          >
            <FileSpreadsheet className="w-4 h-4 text-[#E07028]" strokeWidth={1.85} />
            Export Indeks (.xlsx)
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              setEditingRx(null);
              setActivePreselectedPatient(null);
              setFormOpen(true);
            }}
          >
            <Plus className="w-4 h-4" strokeWidth={2} />
            Resep Baru
          </Button>
        </div>
      </div>

      {/* Main Adaptive Workspace: 2-Col independent scroll (md:+) / Master-Detail 1-Col (< md) */}
      <div className="flex flex-col md:flex-row items-stretch gap-5 md:flex-1 md:min-h-0">
        {/* LEFT COLUMN (Index) — independent scroll on Desktop/Tablet, horizontal slide on Mobile */}
        <motion.section
          key={isMobileView ? `mobile-left-${mobileView}` : "desktop-left"}
          initial={
            isMobileView && !prefersReduced && mobileView === "list"
              ? { opacity: 0.4, x: -20 }
              : false
          }
          animate={{ opacity: 1, x: 0 }}
          transition={isMobileView && !prefersReduced ? LIQUID_SPRING : { duration: 0 }}
          aria-label="Daftar Indeks Resep Pasien"
          className={cn(
            "w-full md:w-[300px] lg:w-[356px] xl:w-[380px] shrink-0 flex flex-col gap-3 md:h-full md:min-h-0",
            mobileView === "detail" && "hidden md:flex"
          )}
        >
          <div className="shrink-0 space-y-3">
            <SearchInput
              ref={searchInputRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari pasien, tgl lahir/HP, obat..."
              inputClassName="bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
            />

            <SegmentedControl
              size="sm"
              value={statusFilter}
              onChange={setStatusFilter}
              options={STATUS_FILTERS}
              className="bg-white p-1 shadow-[0_1px_2px_rgba(0,0,0,0.03)] w-full"
            />
          </div>

          <div className="md:flex-1 md:min-h-0 md:overflow-y-auto overscroll-contain p-0.5 md:pr-1.5 pb-2 space-y-2">
            <PrescriptionIndexList
              prescriptions={prescriptions}
              selectedId={selectedId}
              onSelect={handleSelectPrescription}
              loading={loadingList}
              hasActiveFilter={hasActiveFilter}
              onResetFilter={() => {
                setSearch("");
                setStatusFilter("ALL");
              }}
              onCreateNew={() => {
                setEditingRx(null);
                setActivePreselectedPatient(null);
                setFormOpen(true);
              }}
            />
          </div>
        </motion.section>

        {/* RIGHT COLUMN (Detail + Dispensing + History) — independent scroll on Desktop/Tablet, slide on Mobile */}
        <motion.section
          key={isMobileView ? `mobile-detail-${selectedId || "none"}` : "desktop-detail"}
          initial={
            isMobileView && !prefersReduced && mobileView === "detail"
              ? { opacity: 0.4, x: 24 }
              : false
          }
          animate={{ opacity: 1, x: 0 }}
          transition={isMobileView && !prefersReduced ? LIQUID_SPRING : { duration: 0 }}
          aria-label="Detail Resep dan Pengambilan Obat"
          className={cn(
            "w-full flex-1 min-w-0 space-y-5 md:h-full md:min-h-0 md:overflow-y-auto overscroll-contain md:pr-1.5 md:pb-3",
            mobileView !== "detail" && "hidden md:block"
          )}
        >
          {loadingDetail && !selectedRx ? (
            <Card className="p-6 space-y-4 animate-pulse">
              <div className="h-7 w-56 rounded-full bg-[#F1F1F1]" />
              <div className="h-28 rounded-[20px] bg-[#F1F1F1]" />
              <div className="h-28 rounded-[20px] bg-[#F1F1F1]" />
            </Card>
          ) : !selectedRx ? (
            <Card className="py-16 px-6 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-12 h-12 rounded-full bg-[#F1F1F1] text-[#8E8E93] flex items-center justify-center">
                <ChevronRight className="w-5 h-5" strokeWidth={1.75} />
              </div>
              <div className="text-[15px] font-medium text-[#141416]">
                Pilih pasien dari Indeks Resep
              </div>
              <p className="text-[13px] text-[#8E8E93] max-w-sm leading-relaxed">
                Ketuk salah satu kartu pasien di sebelah kiri untuk melihat sisa limit
                obat, memproses pengambilan, atau mengecek histori resep.
              </p>
            </Card>
          ) : (
            <>
              {/* Prescription Detail Header Card */}
              <Card className="p-5 md:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0 space-y-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-[20px] md:text-[22px] font-semibold tracking-[-0.02em] text-[#141416] leading-tight">
                        {selectedRx.patient_name}
                      </h2>
                      <PrescriptionStatusBadge status={selectedRx.status} />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[12px] font-mono tabular-nums">
                      {selectedRx.patient_nik && (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#18181A] text-white font-medium">
                          NIK {selectedRx.patient_nik}
                        </span>
                      )}
                      {selectedRx.patient_identifier && (
                        <span
                          className={cn(
                            "px-2.5 py-0.5 rounded-full font-medium",
                            selectedRx.patient_nik
                              ? "bg-[#F1F1F1] text-[#141416]"
                              : "bg-[#18181A] text-white"
                          )}
                        >
                          {selectedRx.patient_identifier}
                        </span>
                      )}
                      {selectedRx.prescription_no && (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#F1F1F1] text-[#5C5C60]">
                          {selectedRx.prescription_no}
                        </span>
                      )}
                      <span className="text-[#8E8E93] text-[11px]">
                        v{selectedRx.version}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#5C5C60] font-mono tabular-nums">
                      {selectedRx.doctor_name && (
                        <span className="inline-flex items-center gap-1.5 font-sans text-[#141416]">
                          <Stethoscope className="w-3.5 h-3.5 text-[#8E8E93]" />
                          {selectedRx.doctor_name}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#8E8E93]" />
                        Dibuat {formatDateWIB(selectedRx.created_at)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays className="w-3.5 h-3.5 text-[#8E8E93]" />
                        Kedaluwarsa:{" "}
                        <strong
                          className={
                            selectedRx.status === "EXPIRED"
                              ? "text-[#B91C1C]"
                              : "text-[#141416]"
                          }
                        >
                          {selectedRx.expires_at
                            ? formatDateWIB(selectedRx.expires_at)
                            : "Tidak ada"}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Always-visible Edit & Archive Actions */}
                  {selectedRx.status !== "ARCHIVED" && (
                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setEditingRx(selectedRx);
                          setFormOpen(true);
                        }}
                      >
                        <Pencil className="w-3.5 h-3.5" strokeWidth={1.85} />
                        Edit Resep
                      </Button>
                      <Button
                        variant="soft"
                        size="sm"
                        className="hover:bg-[#FEECEC] hover:text-[#B91C1C]"
                        onClick={() => setArchiveTarget(selectedRx)}
                      >
                        <Archive className="w-3.5 h-3.5" strokeWidth={1.85} />
                        Arsipkan
                      </Button>
                    </div>
                  )}
                </div>

                {selectedRx.notes && (
                  <div className="flex items-start gap-2 rounded-[14px] bg-[#F9F9F9] border border-[#EFEFEF] px-3.5 py-2.5 text-[12.5px] text-[#5C5C60] leading-relaxed">
                    <FileText
                      className="w-3.5 h-3.5 text-[#8E8E93] mt-0.5 shrink-0"
                      strokeWidth={1.8}
                    />
                    <span>{selectedRx.notes}</span>
                  </div>
                )}

                {/* Lock Banner for EXHAUSTED / EXPIRED / ARCHIVED */}
                {lockBanner && (
                  <div
                    className={cn(
                      "rounded-[16px] border px-4 py-3 flex items-start gap-2.5",
                      lockBanner.tone
                    )}
                  >
                    <Lock className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-[13px] font-semibold leading-snug">
                        {lockBanner.title}
                      </div>
                      <p className="text-[12px] leading-relaxed opacity-90">
                        {lockBanner.desc}
                      </p>
                    </div>
                  </div>
                )}
              </Card>

              {/* Mobile Segmented Control inside Detail View */}
              <div className="md:hidden">
                <SegmentedControl
                  fullWidth
                  value={mobileDetailTab}
                  onChange={setMobileDetailTab}
                  options={[
                    { value: "limit", label: "Sisa Limit & Ambil" },
                    { value: "history", label: "Histori Resep", count: rxLogs.length },
                  ]}
                  className="bg-white p-1.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                />
              </div>

              {/* Dispensing Form & Quota Cards */}
              <Card
                className={cn(
                  "p-5 md:p-6 space-y-4",
                  mobileDetailTab !== "limit" && "hidden md:block"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[16px] font-semibold text-[#141416]">
                      Sisa Limit &amp; Pengambilan Obat
                    </h3>
                    <p className="text-[12.5px] text-[#8E8E93]">
                      {isRxLocked
                        ? "Form pengambilan dikunci karena status resep saat ini."
                        : "Tentukan jumlah yang diambil pada satu atau beberapa obat sekaligus."}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-[#8E8E93] tabular-nums">
                    {(selectedRx.items || []).length} item
                  </span>
                </div>

                {/* Quota Item Cards */}
                <div className="space-y-3">
                  {(selectedRx.items || []).map((item) => (
                    <QuotaItemCard
                      key={item.id}
                      item={item}
                      qty={qtyMap[item.id] ?? 0}
                      onQtyChange={handleQtyChange}
                      prescriptionLocked={isRxLocked}
                      lockReason={lockShortLabel}
                    />
                  ))}
                </div>

                {/* Visit Notes, Operator & Submit Action */}
                {!isRxLocked && (
                  <div className="pt-3 border-t border-[#EFEFEF] space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <PillInput
                        label="Catatan Kunjungan (Opsional)"
                        value={dispenseNotes}
                        onChange={(e) => setDispenseNotes(e.target.value)}
                        placeholder="Mis. Diambil langsung oleh pasien"
                      />
                      <PillInput
                        label="Nama Petugas"
                        leftIcon={User}
                        value={dispenseOperator}
                        onChange={(e) => setDispenseOperator(e.target.value)}
                        placeholder="Contoh: Apt. Rina"
                      />
                    </div>

                    {dispenseError && (
                      <div
                        role="alert"
                        className="rounded-[14px] bg-[#FEECEC] border border-[#B91C1C]/20 px-4 py-2.5 flex items-start gap-2 text-[12.5px] text-[#B91C1C] font-medium"
                      >
                        <AlertTriangle
                          className="w-4 h-4 shrink-0 mt-0.5"
                          strokeWidth={2}
                        />
                        <span>{dispenseError}</span>
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                      <div className="text-[13px] text-[#5C5C60] font-mono tabular-nums">
                        {dispensingSummary.hasSelection ? (
                          <>
                            Dipilih:{" "}
                            <strong className="text-[#141416]">
                              {dispensingSummary.selectedItems.length} obat
                            </strong>{" "}
                            · Total{" "}
                            <strong className="text-[#141416]">
                              {dispensingSummary.totalUnits} unit
                            </strong>
                          </>
                        ) : (
                          <span className="font-sans text-[#8E8E93]">
                            Belum ada item obat yang dipilih
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {dispensingSummary.hasSelection && (
                          <Button
                            variant="soft"
                            disabled={dispensing}
                            onClick={() => {
                              setQtyMap({});
                              setDispenseError("");
                            }}
                          >
                            Reset
                          </Button>
                        )}
                        <Button
                          variant="primary"
                          className="flex-1 sm:flex-none"
                          loading={dispensing}
                          disabled={
                            !dispensingSummary.hasSelection ||
                            dispensingSummary.hasError
                          }
                          onClick={handleDispenseSubmit}
                        >
                          Proses Pengambilan
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </Card>

              {/* Bottom Panel: Histori Pengambilan Resep Ini */}
              <Card
                className={cn(
                  "p-5 md:p-6 space-y-4",
                  mobileDetailTab !== "history" && "hidden md:block"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <History className="w-4 h-4 text-[#5C5C60]" strokeWidth={1.85} />
                    <h3 className="text-[16px] font-semibold text-[#141416]">
                      Histori Pengambilan Resep Ini
                    </h3>
                    <span className="font-mono text-xs text-[#8E8E93] bg-[#F1F1F1] px-2 py-0.5 rounded-full tabular-nums">
                      {rxLogs.length}
                    </span>
                  </div>
                </div>

                {loadingLogs ? (
                  <div className="space-y-2 animate-pulse">
                    {[1, 2].map((i) => (
                      <div key={i} className="h-16 rounded-[16px] bg-[#F5F5F5]" />
                    ))}
                  </div>
                ) : rxLogs.length === 0 ? (
                  <div className="py-8 text-center text-[13px] text-[#8E8E93]">
                    Belum ada transaksi pengambilan obat pada resep ini.
                  </div>
                ) : (
                  <TactileListCard>
                    {rxLogs.map((log) => {
                      const isVoided = log.status === "VOIDED";
                      return (
                        <div
                          key={log.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => setPreviewTarget(log)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setPreviewTarget(log);
                            }
                          }}
                          className="tap-clean p-4 space-y-2.5 cursor-pointer hover:bg-[#FAFAFA] transition-colors"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className={cn(
                                    "font-mono text-[12.5px] font-medium tabular-nums",
                                    isVoided
                                      ? "text-[#8E8E93] line-through"
                                      : "text-[#141416]"
                                  )}
                                >
                                  {formatTimestampWIB(log.dispensed_at)}
                                </span>
                                <TransactionStatusBadge status={log.status} />
                              </div>
                              <div className="text-[12px] text-[#8E8E93]">
                                Petugas:{" "}
                                <span className="text-[#5C5C60] font-medium">
                                  {log.operator_name}
                                </span>
                                {log.notes ? ` · ${log.notes}` : ""}
                              </div>
                            </div>

                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewTarget(log);
                              }}
                            >
                              <Eye className="w-3.5 h-3.5" strokeWidth={1.85} />
                              Preview
                            </Button>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {(log.items || []).map((it) => (
                              <div
                                key={it.id}
                                className={cn(
                                  "rounded-[12px] px-3 py-1.5 text-[12px] font-mono tabular-nums inline-flex items-center gap-2 flex-wrap",
                                  isVoided
                                    ? "bg-[#F5F5F5] text-[#8E8E93] line-through"
                                    : "bg-[#F9F9F9] border border-[#EFEFEF] text-[#141416]"
                                )}
                              >
                                <span className="font-sans font-medium">
                                  {it.medicine_name}
                                </span>
                                <strong>
                                  −{it.qty_taken} {it.unit}
                                </strong>
                                <span className="text-[#8E8E93]">
                                  sisa {it.remaining_after}
                                </span>
                              </div>
                            ))}
                          </div>

                          {isVoided && (
                            <div className="rounded-[12px] bg-[#FEECEC]/70 px-3 py-2 text-[12px] text-[#B91C1C] leading-snug space-y-0.5">
                              <div>
                                <strong>Alasan Void:</strong> {log.void_reason}
                              </div>
                              <div className="font-mono text-[11px] opacity-85 tabular-nums">
                                Di-void oleh {log.voided_by || "-"} ·{" "}
                                {formatTimestampWIB(log.voided_at)}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </TactileListCard>
                )}
              </Card>
            </>
          )}
        </motion.section>
      </div>

      {/* Create / Edit Prescription Modal */}
      <PrescriptionFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setActivePreselectedPatient(null);
        }}
        prescription={editingRx}
        preselectedPatient={activePreselectedPatient}
        onSuccess={handleFormSuccess}
        onVersionConflict={handleVersionConflict}
      />

      {/* Dispensing Compact Receipt Modal (with full Apograph preview) */}
      <DispensingReceiptModal
        open={Boolean(receiptData)}
        onClose={() => setReceiptData(null)}
        receipt={receiptData}
        onNotify={onNotify}
      />

      {/* Preview Copy Prescription (Apograph) Modal */}
      <DispensingPreviewModal
        open={Boolean(previewTarget)}
        onClose={() => setPreviewTarget(null)}
        log={previewTarget}
        prescription={selectedRx}
        onRequestVoid={(log) => setVoidTarget(log)}
        onNotify={onNotify}
      />

      {/* Void / Correction Modal */}
      <VoidTransactionModal
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        log={voidTarget}
        operatorName={operatorName}
        onSuccess={handleVoidSuccess}
      />

      {/* Archive (Soft Delete) Confirmation Modal */}
      <Modal
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        title="Arsipkan Resep"
        subtitle="Soft delete — histori pengambilan tetap tersimpan"
        maxWidth="max-w-md"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={archiving}
              onClick={() => setArchiveTarget(null)}
            >
              Batal
            </Button>
            <Button
              variant="primary"
              loading={archiving}
              onClick={handleConfirmArchive}
            >
              <Archive className="w-4 h-4" strokeWidth={1.8} />
              Ya, Arsipkan
            </Button>
          </>
        }
      >
        <p className="text-[13.5px] text-[#5C5C60] leading-relaxed">
          Resep atas nama{" "}
          <strong className="text-[#141416]">
            {archiveTarget?.patient_name}
          </strong>{" "}
          {archiveTarget?.patient_identifier && (
            <span className="font-mono text-[#141416]">
              ({archiveTarget.patient_identifier})
            </span>
          )}{" "}
          akan dinonaktifkan ke status <strong>Arsip</strong>. Form pengambilan akan
          dikunci, tetapi seluruh riwayat pengambilan lama tetap utuh untuk audit.
        </p>
      </Modal>
    </div>
  );
}
