import React, { useCallback, useState } from "react";
import { FileCheck, FileText, Plus } from "lucide-react";
import { useCan, useDebounced, useQuery } from "../../hooks/useApp";
import { listPurchaseOrders } from "../../services";
import { formatDateWIB } from "../../utils/dates";
import { formatNumber } from "../../utils/format";
import { ORDER_SOURCES, ORDER_STATUS, ORDER_TYPES } from "../../utils/labels";
import { navigate } from "../../utils/router";
import { DataList, EmptyState, PeriodFilter, SupplierPicker, Toolbar, periodOf } from "../common";
import { Button, SearchInput, SelectInput, StatusBadge } from "../ui";
import { OrderSamplesDialog } from "./OrderSamplesDialog";

export const OrderStatusBadge = ({ status }) => <StatusBadge tone={ORDER_STATUS[status].tone}>{ORDER_STATUS[status].label}</StatusBadge>;

const COLUMNS = [
  {
    key: "no",
    header: "Surat",
    mobile: "title",
    render: (row) => (
      <span className="block">
        <span className="block font-semibold">{row.supplier_name}</span>
        <span className="block font-mono text-[12px] text-[#5C5C60] break-all">{row.order_no}</span>
      </span>
    ),
  },
  { key: "type", header: "Jenis", render: (row) => ORDER_TYPES[row.order_type] },
  { key: "date", header: "Tanggal surat", render: (row) => <span className="font-mono text-[12.5px]">{formatDateWIB(row.order_date)}</span> },
  { key: "source", header: "Sumber", render: (row) => ORDER_SOURCES[row.source] },
  { key: "count", header: "Obat", align: "right", render: (row) => <span className="font-mono text-[12.5px]">{formatNumber(row.item_count)}</span> },
  { key: "by", header: "Dibuat oleh", render: (row) => row.created_by_name ?? "-" },
  { key: "status", header: "Status", mobile: "side", render: (row) => <OrderStatusBadge status={row.status} /> },
];

const choices = (all, labels) => [{ value: "", label: all }, ...Object.entries(labels).map(([value, label]) => ({ value, label: label.label ?? label }))];

export function OrderList() {
  const allow = useCan();
  const [filters, setFilters] = useState(() => ({ search: "", type: "", source: "", status: "", supplier: null, period: periodOf("all"), page: 1 }));
  const [showsSamples, setShowsSamples] = useState(false);
  const set = (name) => (value) => setFilters((current) => ({ ...current, page: 1, [name]: value }));
  const search = useDebounced(filters.search.trim());
  const { type, source, status, supplier, period, page } = filters;
  const { dateFrom, dateTo } = period;
  const supplierId = supplier?.id;
  const load = useCallback(
    () => listPurchaseOrders({ search, type, source, status, supplierId, dateFrom, dateTo, page }),
    [search, type, source, status, supplierId, dateFrom, dateTo, page]
  );
  const orders = useQuery(load);
  const select = (name, label, options) => (
    <SelectInput
      aria-label={label}
      value={filters[name]}
      onChange={(event) => set(name)(event.target.value)}
      options={options}
      className="sm:w-[190px]"
      selectClassName="bg-white"
    />
  );

  return (
    <div className="space-y-4">
      <Toolbar>
        <SearchInput
          data-page-search
          aria-label="Cari surat pesanan"
          value={filters.search}
          onChange={(event) => set("search")(event.target.value)}
          placeholder="Cari nomor, PBF, atau obat"
          className="col-span-2 sm:w-full md:w-[300px]"
          inputClassName="bg-white"
        />
        <div className="col-span-2 flex flex-wrap gap-2.5 [&>*]:flex-1 md:ml-auto sm:[&>*]:flex-none">
          <Button variant="secondary" onClick={() => setShowsSamples(true)}>
            <FileCheck className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
            Format surat
          </Button>
          {allow("purchase_orders.create") && (
            <>
              <Button variant="secondary" write onClick={() => navigate("pembelian/surat/baru/manual")}>
                Catat surat manual
              </Button>
              <Button write onClick={() => navigate("pembelian/surat/baru/digital")}>
                <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                Buat surat
              </Button>
            </>
          )}
        </div>
      </Toolbar>
      <Toolbar>
        <PeriodFilter allowAll value={period} onChange={set("period")} />
        {select("type", "Jenis surat", choices("Semua jenis", ORDER_TYPES))}
        {select("source", "Sumber surat", choices("Semua sumber", ORDER_SOURCES))}
        {select("status", "Status surat", choices("Semua status", ORDER_STATUS))}
        <SupplierPicker placeholder="Semua PBF" value={supplier} onSelect={set("supplier")} className="col-span-2 sm:w-[240px]" inputClassName="bg-white focus:bg-white" />
      </Toolbar>
      <DataList
        query={orders}
        columns={COLUMNS}
        onRowClick={(row) => navigate(`pembelian/surat/${row.id}`)}
        onPage={set("page")}
        minWidth={860}
        empty={
          <EmptyState icon={FileText} title="Tidak ada surat pesanan yang cocok">
            Surat pesanan tidak mengubah stok. Stok bertambah saat faktur pembeliannya diposting.
          </EmptyState>
        }
      />
      {showsSamples && <OrderSamplesDialog onClose={() => setShowsSamples(false)} />}
    </div>
  );
}
