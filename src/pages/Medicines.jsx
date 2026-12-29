import React, { useCallback, useState } from "react";
import { Pill, Plus } from "lucide-react";
import { DataList, EmptyState, PageHeader, Toolbar, medicineLabel } from "../components/common";
import { MedicineDrawer } from "../components/medicines/MedicineDrawer";
import { MedicineFormModal } from "../components/medicines/MedicineFormModal";
import { AdjustmentList, BatchList, MovementList } from "../components/medicines/StockViews";
import { ExportButton } from "../components/reports/ExportButton";
import { Button, SearchInput, SegmentedControl, SelectInput, StatusBadge } from "../components/ui";
import { useCan, useDebounced, useQuery } from "../hooks/useApp";
import { listCategories, listMedicines } from "../services";
import { formatDateWIB } from "../utils/dates";
import { formatNumber, formatQty, formatRupiah } from "../utils/format";
import { ORDER_TYPES } from "../utils/labels";
import { navigate } from "../utils/router";

const TABS = [
  { value: "daftar", label: "Daftar obat" },
  { value: "batch", label: "Batch" },
  { value: "mutasi", label: "Mutasi stok" },
  { value: "penyesuaian", label: "Penyesuaian" },
];

export function Medicines({ params }) {
  const allow = useCan();
  const canSeeInventory = allow("inventory.read");
  const tab = canSeeInventory && TABS.some((item) => item.value === params[0]) ? params[0] : "daftar";

  return (
    <div className="space-y-5">
      <PageHeader title="Obat dan stok" />
      {canSeeInventory && (
        <SegmentedControl label="Bagian obat dan stok" value={tab} onChange={(value) => navigate(`obat/${value}`)} options={TABS} onCanvas />
      )}
      {tab === "daftar" && <MedicineList />}
      {tab === "batch" && <BatchList />}
      {tab === "mutasi" && <MovementList />}
      {tab === "penyesuaian" && <AdjustmentList />}
    </div>
  );
}

function StockBadge({ medicine }) {
  if (medicine.stock_qty <= 0) return <StatusBadge tone="danger">Habis</StatusBadge>;
  if (medicine.is_low_stock) return <StatusBadge tone="warning">Menipis</StatusBadge>;
  return <StatusBadge tone="success">Tersedia</StatusBadge>;
}

function MedicineList() {
  const allow = useCan();
  const [search, setSearch] = useState("");
  const [availability, setAvailability] = useState("ALL");
  const [categoryId, setCategoryId] = useState("");
  const [orderType, setOrderType] = useState("");
  const [archived, setArchived] = useState("false");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [creating, setCreating] = useState(false);
  const term = useDebounced(search.trim());
  const categories = useQuery(listCategories);
  const load = useCallback(
    () => listMedicines({ search: term, availability, categoryId, orderType, archived, page }),
    [term, availability, categoryId, orderType, archived, page]
  );
  const medicines = useQuery(load);
  const filter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };
  const canSeeExpired = allow("inventory.expired.read");
  const canSeePrice = allow(["sales.create", "pricing.read"]);

  const columns = [
    {
      key: "name",
      header: "Nama obat",
      mobile: "title",
      render: (medicine) => (
        <span className="block">
          <span className="block text-[14.5px] font-semibold">{medicineLabel(medicine)}</span>
          <span className="block text-[12px] text-[#5C5C60]">{[medicine.sku, medicine.generic_name].filter(Boolean).join(" · ")}</span>
        </span>
      ),
    },
    { key: "category", header: "Kategori", render: (medicine) => medicine.category_name ?? "-" },
    {
      key: "stock",
      header: "Stok",
      align: "right",
      render: (medicine) => <span className="font-mono text-[13px] font-medium tabular-nums">{formatQty(medicine.stock_qty, medicine.unit)}</span>,
    },
    canSeePrice && {
      key: "price",
      header: "Harga jual",
      align: "right",
      render: (medicine) => (
        <span className="font-mono text-[13px] tabular-nums">{medicine.selling_price === null ? "Belum diatur" : formatRupiah(medicine.selling_price)}</span>
      ),
    },
    canSeeExpired && {
      key: "expiry",
      header: "Kedaluwarsa terdekat",
      render: (medicine) => (
        <span className="font-mono text-[12.5px]">
          {formatDateWIB(medicine.nearest_expiry)}
          {medicine.expired_qty > 0 && <span className="block text-[#B91C1C]">{formatQty(medicine.expired_qty, medicine.unit)} lewat tanggal</span>}
        </span>
      ),
    },
    { key: "status", header: "Status", mobile: "side", render: (medicine) => <StockBadge medicine={medicine} /> },
  ].filter(Boolean);

  return (
    <div className="space-y-4">
      <Toolbar>
        <SearchInput
          data-page-search
          aria-label="Cari obat"
          value={search}
          onChange={(event) => filter(setSearch)(event.target.value)}
          placeholder="Cari nama, SKU, atau barcode"
          className="col-span-2 sm:w-full md:w-[320px]"
          inputClassName="bg-white"
        />
        <SelectInput
          aria-label="Kategori"
          value={categoryId}
          onChange={(event) => filter(setCategoryId)(event.target.value)}
          options={[{ value: "", label: "Semua kategori" }, ...(categories.data ?? []).map((item) => ({ value: item.id, label: item.name }))]}
          className="sm:w-[190px]"
          selectClassName="bg-white"
        />
        {allow("medicines.archive") && (
          <SelectInput
            aria-label="Status arsip"
            value={archived}
            onChange={(event) => filter(setArchived)(event.target.value)}
            options={[
              { value: "false", label: "Obat aktif" },
              { value: "true", label: "Arsip" },
            ]}
            className="sm:w-[150px]"
            selectClassName="bg-white"
          />
        )}
        {allow("purchase_orders.read") && (
          <SelectInput
            aria-label="Golongan surat pesanan"
            value={orderType}
            onChange={(event) => filter(setOrderType)(event.target.value)}
            options={[
              { value: "", label: "Semua golongan" },
              { value: "NONE", label: "Belum ditetapkan" },
              ...Object.entries(ORDER_TYPES).map(([value, label]) => ({ value, label })),
            ]}
            className="col-span-2 sm:w-[190px]"
            selectClassName="bg-white"
          />
        )}
        <div className="col-span-2 flex gap-2.5 [&>*]:flex-1 md:ml-auto sm:[&>*]:flex-none">
          {archived === "false" && <ExportButton choices={[{ type: "STOCK", filters: { search: term, availability, categoryId, orderType } }]} />}
          {allow("medicines.create") && (
            <Button write onClick={() => setCreating(true)}>
              <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              Obat baru
            </Button>
          )}
        </div>
      </Toolbar>
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl
          label="Ketersediaan"
          value={availability}
          onChange={filter(setAvailability)}
          options={[
            { value: "ALL", label: "Semua" },
            { value: "AVAILABLE", label: "Tersedia" },
            { value: "LOW_STOCK", label: "Menipis" },
            { value: "OUT_OF_STOCK", label: "Habis" },
            ...(canSeeExpired ? [{ value: "EXPIRED", label: "Kedaluwarsa" }] : []),
          ]}
          onCanvas
        />
        {medicines.meta && <span className="text-[12.5px] font-mono text-[#5C5C60]">{formatNumber(medicines.meta.total)} obat</span>}
      </div>

      <DataList
        query={medicines}
        columns={columns}
        onRowClick={(medicine) => setSelectedId(medicine.id)}
        onPage={setPage}
        minWidth={760}
        empty={
          <EmptyState icon={Pill} title="Tidak ada obat yang cocok">
            Ubah kata pencarian atau filter stok.
          </EmptyState>
        }
      />
      {creating && (
        <MedicineFormModal
          onClose={() => setCreating(false)}
          onSaved={(medicine) => {
            medicines.reload();
            setSelectedId(medicine.id);
          }}
        />
      )}
      {selectedId && <MedicineDrawer key={selectedId} id={selectedId} onClose={() => setSelectedId(null)} onChanged={medicines.reload} />}
    </div>
  );
}
