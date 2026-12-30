import React, { useCallback, useState } from "react";
import { ReceiptText } from "lucide-react";
import { DataList, EmptyState, PageHeader, PeriodFilter, Toolbar, periodOf } from "../components/common";
import { ExportButton } from "../components/reports/ExportButton";
import { SaleRecordDialog, recordOfEvent, recordOfSale } from "../components/sales/SaleRecordDialog";
import { Button, SearchInput, SegmentedControl, SelectInput, TransactionStatusBadge } from "../components/ui";
import { useCan, useDebounced, useQuery } from "../hooks/useApp";
import { listDispensingEvents, listSales } from "../services";
import { usePageExport } from "../services/exportBus";
import { formatTimestampWIB } from "../utils/dates";
import { cn, formatNumber, formatQty, formatRupiah } from "../utils/format";
import { PAYMENT_METHODS, SALE_TYPES } from "../utils/labels";
import { navigate } from "../utils/router";

const TABS = [
  { value: "transaksi", label: "Transaksi", permission: "sales.read" },
  { value: "penyerahan", label: "Penyerahan resep", permission: "dispensing.read" },
];

/** #/histori/transaksi dan #/histori/penyerahan */
export function History({ params }) {
  const allow = useCan();
  const tabs = TABS.filter((tab) => allow(tab.permission));
  const active = tabs.find((tab) => tab.value === params[0]) ?? tabs[0];
  return (
    <div className="space-y-5">
      <PageHeader title="Histori" />
      {tabs.length > 1 && (
        <SegmentedControl
          label="Jenis histori"
          value={active.value}
          onChange={(value) => navigate(`histori/${value}`)}
          options={tabs}
          onCanvas
        />
      )}
      {active.value === "transaksi" ? <SaleList /> : <DispensingList />}
    </div>
  );
}

/** Dua nama pertama cukup untuk mengenali transaksi; sisanya terlihat di dokumennya. */
function MedicineNames({ items }) {
  const rest = items.length - 2;
  return (
    <>
      {items
        .slice(0, 2)
        .map((item) => item.medicine_name)
        .join(", ")}
      {rest > 0 && <span className="text-[#5C5C60]"> dan {formatNumber(rest)} lainnya</span>}
    </>
  );
}

const Total = ({ row }) => (
  <span className={cn("font-mono text-[13px] font-medium tabular-nums", row.status === "VOIDED" && "line-through text-[#5C5C60]")}>
    {formatRupiah(row.grand_total)}
  </span>
);

const Time = ({ at }) => <span className="font-mono text-[12.5px] tabular-nums">{formatTimestampWIB(at)}</span>;

function RecordDialog({ record, onClose, onVoided }) {
  const allow = useCan();
  return (
    <SaleRecordDialog
      {...record}
      onClose={onClose}
      onVoided={onVoided}
      extraAction={
        record.prescriptionId &&
        allow(["prescriptions.read.all", "prescriptions.read.own"]) && (
          <Button variant="soft" onClick={() => navigate(`resep/${record.prescriptionId}`)}>
            Buka resep
          </Button>
        )
      }
    />
  );
}

function SaleList() {
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState(() => periodOf("all"));
  const [saleType, setSaleType] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [record, setRecord] = useState(null);
  const term = useDebounced(search.trim());
  const { dateFrom, dateTo } = period;
  const load = useCallback(
    () => listSales({ search: term, dateFrom, dateTo, saleType, paymentMethod, status, page }),
    [term, dateFrom, dateTo, saleType, paymentMethod, status, page]
  );
  const sales = useQuery(load);
  const saleExportChoices = ["SALES", "SALE_ITEMS"].map((type) => ({ type, filters: { search: term, saleType, paymentMethod, status } }));
  usePageExport({ period, choices: saleExportChoices });
  const filter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const columns = [
    {
      key: "receipt",
      header: "Struk",
      mobile: "title",
      render: (row) => (
        <span className="block">
          <span className="block font-mono text-[13px] font-semibold tabular-nums">{row.receipt_no}</span>
          <span className="block text-[12.5px] text-[#5C5C60]">
            {row.patient_name ?? "Tanpa data pasien"}
            {row.prescription_no && <span className="font-mono whitespace-nowrap"> · {row.prescription_no}</span>}
          </span>
        </span>
      ),
    },
    { key: "time", header: "Waktu", className: "whitespace-nowrap", render: (row) => <Time at={row.sold_at} /> },
    { key: "items", header: "Obat", render: (row) => <MedicineNames items={row.items} /> },
    {
      key: "payment",
      header: "Pembayaran",
      render: (row) => row.payments.map((payment) => PAYMENT_METHODS[payment.method]).join(", ") || "-",
    },
    { key: "cashier", header: "Kasir", render: (row) => row.cashier_name },
    { key: "total", header: "Total", align: "right", render: (row) => <Total row={row} /> },
    { key: "status", header: "Status", mobile: "side", render: (row) => <TransactionStatusBadge status={row.status} /> },
  ];

  return (
    <div className="space-y-4">
      <Toolbar>
        <SearchInput
          data-page-search
          aria-label="Cari transaksi"
          value={search}
          onChange={(event) => filter(setSearch)(event.target.value)}
          placeholder="Cari struk, pasien, atau obat"
          className="col-span-2 sm:w-full md:w-[300px]"
          inputClassName="bg-white"
        />
        <PeriodFilter allowAll value={period} onChange={filter(setPeriod)} />
        <SelectInput
          aria-label="Jenis transaksi"
          value={saleType}
          onChange={(event) => filter(setSaleType)(event.target.value)}
          options={[{ value: "", label: "Semua jenis" }, ...Object.entries(SALE_TYPES).map(([value, label]) => ({ value, label }))]}
          className="sm:w-[150px]"
          selectClassName="bg-white"
        />
        <SelectInput
          aria-label="Cara bayar"
          value={paymentMethod}
          onChange={(event) => filter(setPaymentMethod)(event.target.value)}
          options={[{ value: "", label: "Semua cara bayar" }, ...Object.entries(PAYMENT_METHODS).map(([value, label]) => ({ value, label }))]}
          className="sm:w-[180px]"
          selectClassName="bg-white"
        />
        <ExportButton
          className="lg:hidden md:ml-auto"
          period={period}
          choices={saleExportChoices}
        />
      </Toolbar>
      <SegmentedControl
        label="Status transaksi"
        value={status}
        onChange={filter(setStatus)}
        options={[
          { value: "", label: "Semua" },
          { value: "VOIDED", label: "Dibatalkan" },
        ]}
        onCanvas
      />
      <DataList
        query={sales}
        columns={columns}
        onRowClick={(row) => setRecord(recordOfSale(row))}
        onPage={setPage}
        minWidth={920}
        empty={
          <EmptyState icon={ReceiptText} title="Tidak ada transaksi yang cocok">
            Ubah pencarian, periode, atau saringannya.
          </EmptyState>
        }
      />
      {record && <RecordDialog record={record} onClose={() => setRecord(null)} onVoided={sales.reload} />}
    </div>
  );
}

function DispensingList() {
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState(() => periodOf("all"));
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [record, setRecord] = useState(null);
  const term = useDebounced(search.trim());
  const { dateFrom, dateTo } = period;
  const load = useCallback(
    () => listDispensingEvents({ search: term, dateFrom, dateTo, status, page }),
    [term, dateFrom, dateTo, status, page]
  );
  const events = useQuery(load);
  const filter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const columns = [
    {
      key: "patient",
      header: "Pasien",
      mobile: "title",
      render: (row) => (
        <span className="block">
          <span className="block font-semibold">{row.patient_name}</span>
          <span className="block font-mono text-[12px] text-[#5C5C60]">
            {row.medical_record_no} · <span className="whitespace-nowrap">{row.prescription_no}</span>, <span className="whitespace-nowrap">ke-{row.event_no}</span>
          </span>
        </span>
      ),
    },
    { key: "time", header: "Waktu", className: "whitespace-nowrap", render: (row) => <Time at={row.dispensed_at} /> },
    {
      key: "items",
      header: "Obat diserahkan",
      render: (row) => (
        <ul className="space-y-0.5">
          {row.items.map((item) => (
            <li key={item.prescription_item_id}>
              {item.medicine_name}{" "}
              <span className="font-mono text-[12px] text-[#5C5C60] tabular-nums whitespace-nowrap">
                {formatQty(item.qty_dispensed, item.unit)}, sisa {formatNumber(item.remaining_after)}
              </span>
            </li>
          ))}
        </ul>
      ),
    },
    { key: "by", header: "Petugas", render: (row) => row.dispensed_by_name },
    { key: "total", header: "Total", align: "right", render: (row) => <Total row={row} /> },
    { key: "status", header: "Status", mobile: "side", render: (row) => <TransactionStatusBadge status={row.status} /> },
  ];

  return (
    <div className="space-y-4">
      <Toolbar>
        <SearchInput
          data-page-search
          aria-label="Cari penyerahan resep"
          value={search}
          onChange={(event) => filter(setSearch)(event.target.value)}
          placeholder="Cari pasien, resep, atau obat"
          className="col-span-2 sm:w-full md:w-[300px]"
          inputClassName="bg-white"
        />
        <PeriodFilter allowAll value={period} onChange={filter(setPeriod)} />
        <SegmentedControl
          label="Status penyerahan"
          value={status}
          onChange={filter(setStatus)}
          options={[
            { value: "", label: "Semua" },
            { value: "COMPLETED", label: "Valid" },
            { value: "VOIDED", label: "Dibatalkan" },
          ]}
          onCanvas
          className="col-span-2 justify-self-start"
        />
      </Toolbar>
      <DataList
        query={events}
        columns={columns}
        onRowClick={(row) => setRecord(recordOfEvent(row))}
        onPage={setPage}
        minWidth={920}
        empty={
          <EmptyState icon={ReceiptText} title="Tidak ada penyerahan yang cocok">
            Penyerahan tercatat di sini setelah obat resep diserahkan dan dibayar.
          </EmptyState>
        }
      />
      {record && <RecordDialog record={record} onClose={() => setRecord(null)} onVoided={events.reload} />}
    </div>
  );
}
