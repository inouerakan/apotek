import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  SlidersHorizontal,
  Pill,
  AlertTriangle,
  PackageCheck,
} from "lucide-react";
import {
  Button,
  Card,
  KpiBadge,
  Modal,
  PillInput,
  SegmentedControl,
  StatusBadge,
} from "../components/ui";
import { MedicineFormModal } from "../components/medicines/MedicineFormModal";
import { StockAdjustModal } from "../components/medicines/StockAdjustModal";
import {
  getMedicines,
  createMedicine,
  updateMedicine,
  adjustMedicineStock,
  deleteMedicine,
} from "../services";
import { formatRupiah, cn } from "../utils/format";

function resolveStatus(med) {
  if (med.stock <= 0) return { key: "EMPTY", label: "Habis", tone: "danger" };
  if (med.stock <= Math.max(15, med.min_stock * 0.35)) {
    return { key: "LOW", label: "Kritis", tone: "danger" };
  }
  if (med.stock <= med.min_stock) return { key: "LOW", label: "Menipis", tone: "warning" };
  return { key: "SAFE", label: "Aman", tone: "success" };
}

export function Medicines({ onDataChange, onNotify }) {
  const [allMedicines, setAllMedicines] = useState([]);
  const [filteredMedicines, setFilteredMedicines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Modal states
  const [formOpen, setFormOpen] = useState(false);
  const [editingMedicine, setEditingMedicine] = useState(null);
  const [adjustingMedicine, setAdjustingMedicine] = useState(null);
  const [deletingMedicine, setDeletingMedicine] = useState(null);

  const showToast = useCallback(
    (message, tone = "success") => {
      onNotify?.(message, tone);
    },
    [onNotify]
  );

  const fetchMedicines = useCallback(async () => {
    setLoading(true);
    const [allRes, filteredRes] = await Promise.all([
      getMedicines({ search: "", status: "ALL" }),
      getMedicines({ search, status: statusFilter }),
    ]);
    if (allRes.ok) setAllMedicines(allRes.data);
    else showToast(allRes.error || "Gagal memuat data obat.", "error");
    if (filteredRes.ok) setFilteredMedicines(filteredRes.data);
    setLoading(false);
  }, [search, statusFilter, showToast]);

  useEffect(() => {
    fetchMedicines();
  }, [fetchMedicines]);

  const counts = useMemo(() => {
    let safe = 0;
    let low = 0;
    let empty = 0;
    for (const m of allMedicines) {
      if (m.stock <= 0) empty++;
      else if (m.stock <= m.min_stock) low++;
      else safe++;
    }
    return {
      ALL: allMedicines.length,
      SAFE: safe,
      LOW: low,
      EMPTY: empty,
    };
  }, [allMedicines]);

  const existingGroups = useMemo(() => {
    return Array.from(new Set(allMedicines.map((m) => m.generic_group).filter(Boolean))).sort();
  }, [allMedicines]);

  async function handleFormSubmit(payload) {
    const res = editingMedicine
      ? await updateMedicine(editingMedicine.id, payload)
      : await createMedicine(payload);

    if (res.ok) {
      await fetchMedicines();
      onDataChange?.();
      showToast(
        editingMedicine
          ? `${res.data.name} berhasil diperbarui.`
          : `${res.data.name} ditambahkan ke master obat.`
      );
    }
    return res;
  }

  async function handleStockAdjust(id, delta, reason) {
    const res = await adjustMedicineStock(id, delta, reason);
    if (res.ok) {
      await fetchMedicines();
      onDataChange?.();
      showToast(
        `Stok ${res.data.name} diperbarui menjadi ${res.data.stock} ${res.data.unit}.`
      );
    }
    return res;
  }

  async function handleDeleteConfirm() {
    if (!deletingMedicine) return;
    const res = await deleteMedicine(deletingMedicine.id);
    if (res.ok) {
      setDeletingMedicine(null);
      await fetchMedicines();
      onDataChange?.();
      showToast(`${res.data.name} dihapus dari daftar obat.`);
    } else {
      showToast(res.error || "Gagal menghapus obat.", "error");
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[28px] md:text-[30px] font-medium tracking-[-0.025em] text-[#141416] leading-tight">
            Obat &amp; Stok
          </h1>
          <span className="text-[12.5px] font-mono text-[#8E8E93] tabular-nums">
            {counts.ALL} item master
          </span>
        </div>

        <Button
          variant="primary"
          onClick={() => {
            setEditingMedicine(null);
            setFormOpen(true);
          }}
        >
          <Plus className="w-4 h-4" strokeWidth={2} />
          Tambah Obat
        </Button>
      </div>

      {/* KPI Strip directly on warm canvas (consistent with Dashboard) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-5 lg:gap-6 px-0.5">
        <button
          type="button"
          onClick={() => setStatusFilter("ALL")}
          className="flex flex-col gap-1.5 text-left cursor-pointer group focus:outline-none"
        >
          <span className="text-[13px] text-[#5C5C60] group-hover:text-[#141416] transition-colors">
            Total Obat
          </span>
          <div className="flex items-center gap-2.5">
            <span className="text-[26px] md:text-[28px] font-medium font-mono text-[#141416] tabular-nums leading-none">
              {counts.ALL}
            </span>
            <KpiBadge icon={Pill}>{existingGroups.length} Grup</KpiBadge>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("SAFE")}
          className="flex flex-col gap-1.5 text-left cursor-pointer group focus:outline-none"
        >
          <span className="text-[13px] text-[#5C5C60] group-hover:text-[#141416] transition-colors">
            Stok Aman
          </span>
          <div className="flex items-center gap-2.5">
            <span className="text-[26px] md:text-[28px] font-medium font-mono text-[#141416] tabular-nums leading-none">
              {counts.SAFE}
            </span>
            <KpiBadge icon={PackageCheck} tone="success">
              Di atas min.
            </KpiBadge>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("LOW")}
          className="flex flex-col gap-1.5 text-left cursor-pointer group focus:outline-none"
        >
          <span className="text-[13px] text-[#5C5C60] group-hover:text-[#141416] transition-colors">
            Stok Menipis
          </span>
          <div className="flex items-center gap-2.5">
            <span className="text-[26px] md:text-[28px] font-medium font-mono text-[#141416] tabular-nums leading-none">
              {counts.LOW}
            </span>
            <KpiBadge icon={counts.LOW > 0 ? AlertTriangle : undefined} tone={counts.LOW > 0 ? "warning" : "white"}>
              Perlu Restock
            </KpiBadge>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("EMPTY")}
          className="flex flex-col gap-1.5 text-left cursor-pointer group focus:outline-none"
        >
          <span className="text-[13px] text-[#5C5C60] group-hover:text-[#141416] transition-colors">
            Stok Habis
          </span>
          <div className="flex items-center gap-2.5">
            <span className="text-[26px] md:text-[28px] font-medium font-mono text-[#141416] tabular-nums leading-none">
              {counts.EMPTY}
            </span>
            <KpiBadge tone={counts.EMPTY > 0 ? "danger" : "success"}>
              {counts.EMPTY > 0 ? "Kosong" : "Nihil"}
            </KpiBadge>
          </div>
        </button>
      </section>

      {/* Main White Card Container: Filter Controls + DataTable */}
      <Card className="p-5 md:p-6">
        {/* Filter Toolbar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5 pb-5">
          <SegmentedControl
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: "ALL", label: "Semua", count: counts.ALL },
              { value: "SAFE", label: "Aman", count: counts.SAFE },
              { value: "LOW", label: "Menipis", count: counts.LOW },
              { value: "EMPTY", label: "Habis", count: counts.EMPTY },
            ]}
            className="self-start overflow-x-auto max-w-full"
          />

          <div className="w-full md:w-[320px]">
            <PillInput
              leftIcon={Search}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama obat, kode, atau zat aktif..."
            />
          </div>
        </div>

        {/* Clean DataTable */}
        <div className="overflow-x-auto -mx-2 px-2">
          <table className="w-full border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-[#EFEFEF]">
                <th className="text-left text-[12px] font-medium text-[#8E8E93] pb-3 pl-3 pr-3 w-[108px]">
                  Kode
                </th>
                <th className="text-left text-[12px] font-medium text-[#8E8E93] pb-3 px-3">
                  Nama Obat &amp; Dosis
                </th>
                <th className="text-left text-[12px] font-medium text-[#8E8E93] pb-3 px-3">
                  Zat Aktif / Grup
                </th>
                <th className="text-left text-[12px] font-medium text-[#8E8E93] pb-3 px-3 w-[80px]">
                  Satuan
                </th>
                <th className="text-right text-[12px] font-medium text-[#8E8E93] pb-3 px-3 w-[170px]">
                  Stok
                </th>
                <th className="text-right text-[12px] font-medium text-[#8E8E93] pb-3 px-3 w-[124px]">
                  Harga
                </th>
                <th className="text-center text-[12px] font-medium text-[#8E8E93] pb-3 px-3 w-[100px]">
                  Status
                </th>
                <th className="text-right text-[12px] font-medium text-[#8E8E93] pb-3 pl-3 pr-3 w-[180px]">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEFEF]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-[#8E8E93]">
                    Memuat data obat...
                  </td>
                </tr>
              ) : filteredMedicines.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-14 text-center">
                    <div className="flex flex-col items-center gap-2.5">
                      <div className="w-11 h-11 rounded-full bg-[#F1F1F1] text-[#8E8E93] flex items-center justify-center">
                        <Pill className="w-5 h-5" strokeWidth={1.6} />
                      </div>
                      <div className="text-sm font-medium text-[#141416]">
                        Tidak ada obat yang cocok
                      </div>
                      <p className="text-xs text-[#8E8E93] max-w-xs">
                        Coba ubah kata kunci pencarian atau reset filter status stok.
                      </p>
                      {(search || statusFilter !== "ALL") && (
                        <Button
                          variant="soft"
                          size="sm"
                          className="mt-1"
                          onClick={() => {
                            setSearch("");
                            setStatusFilter("ALL");
                          }}
                        >
                          Reset Filter
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredMedicines.map((med) => {
                  const status = resolveStatus(med);
                  const ratioPct =
                    med.min_stock > 0
                      ? Math.min(100, Math.round((med.stock / (med.min_stock * 2)) * 100))
                      : 100;

                  return (
                    <tr
                      key={med.id}
                      className="min-h-[60px] hover:bg-[#F9F9F9] transition-colors group"
                    >
                      {/* Kode */}
                      <td className="py-3.5 pl-3 pr-3">
                        <span className="font-mono text-[12.5px] font-medium text-[#5C5C60] tabular-nums">
                          {med.code}
                        </span>
                      </td>

                      {/* Nama Obat & Dosis */}
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[14px] font-medium text-[#141416]">
                            {med.name}
                          </span>
                          <span className="font-mono text-[11.5px] font-medium px-2 py-0.5 rounded-full bg-[#F1F1F1] text-[#5C5C60]">
                            {med.strength}
                          </span>
                        </div>
                        {med.notes && (
                          <div className="text-[11.5px] text-[#8E8E93] mt-0.5 truncate max-w-[300px]">
                            {med.notes}
                          </div>
                        )}
                      </td>

                      {/* Zat Aktif / Grup */}
                      <td className="py-3.5 px-3">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#F5F5F5] text-[12px] font-medium text-[#5C5C60]">
                          {med.generic_group}
                        </span>
                      </td>

                      {/* Satuan */}
                      <td className="py-3.5 px-3 text-[13px] text-[#5C5C60]">
                        {med.unit}
                      </td>

                      {/* Stok (Monospace + subtle hatched meter) */}
                      <td className="py-3.5 px-3">
                        <div className="flex flex-col items-end gap-1.5">
                          <div className="font-mono text-[13.5px] tabular-nums">
                            <span
                              className={cn(
                                "font-semibold",
                                status.tone === "danger"
                                  ? "text-[#B91C1C]"
                                  : status.tone === "warning"
                                  ? "text-[#A85010]"
                                  : "text-[#141416]"
                              )}
                            >
                              {med.stock}
                            </span>
                            <span className="text-[#8E8E93] text-[11.5px]">
                              {" "}
                              / min {med.min_stock}
                            </span>
                          </div>
                          <div className="w-[104px] h-1.5 rounded-full bg-hatch-muted overflow-hidden">
                            <div
                              style={{
                                width: `${med.stock <= 0 ? 0 : Math.max(8, ratioPct)}%`,
                              }}
                              className={cn(
                                "h-full rounded-full bg-hatch-accent transition-all duration-300",
                                status.tone === "danger"
                                  ? "bg-[#B91C1C]"
                                  : status.tone === "warning"
                                  ? "bg-[#E07028]"
                                  : "bg-[#18181A]"
                              )}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Harga */}
                      <td className="py-3.5 px-3 text-right">
                        <span className="font-mono text-[13.5px] font-medium text-[#141416] tabular-nums">
                          {formatRupiah(med.price_per_unit)}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-3 text-center">
                        <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                      </td>

                      {/* Aksi */}
                      <td className="py-3.5 pl-3 pr-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="soft"
                            size="sm"
                            onClick={() => setAdjustingMedicine(med)}
                            title={`Sesuaikan stok ${med.name}`}
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} />
                            Stok
                          </Button>
                          <Button
                            variant="icon-sm"
                            onClick={() => {
                              setEditingMedicine(med);
                              setFormOpen(true);
                            }}
                            title={`Edit ${med.name}`}
                            aria-label={`Edit ${med.name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </Button>
                          <Button
                            variant="icon-sm"
                            onClick={() => setDeletingMedicine(med)}
                            title={`Hapus ${med.name}`}
                            aria-label={`Hapus ${med.name}`}
                            className="hover:bg-[#FEECEC] hover:text-[#B91C1C]"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Modals */}
      <MedicineFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingMedicine(null);
        }}
        medicine={editingMedicine}
        existingGroups={existingGroups}
        onSubmit={handleFormSubmit}
      />

      <StockAdjustModal
        open={Boolean(adjustingMedicine)}
        onClose={() => setAdjustingMedicine(null)}
        medicine={adjustingMedicine}
        onConfirm={handleStockAdjust}
      />

      <Modal
        open={Boolean(deletingMedicine)}
        onClose={() => setDeletingMedicine(null)}
        title="Hapus Obat"
        subtitle="Konfirmasi penghapusan dari master obat"
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeletingMedicine(null)}>
              Batal
            </Button>
            <Button variant="danger" onClick={handleDeleteConfirm}>
              <Trash2 className="w-4 h-4" strokeWidth={1.75} />
              Hapus Obat
            </Button>
          </>
        }
      >
        <p className="text-sm text-[#5C5C60] leading-relaxed">
          Yakin ingin menghapus{" "}
          <strong className="text-[#141416] font-semibold">
            {deletingMedicine?.name} {deletingMedicine?.strength}
          </strong>{" "}
          (<span className="font-mono text-[#141416]">{deletingMedicine?.code}</span>) dari
          daftar stok apotek?
        </p>
      </Modal>
    </div>
  );
}
