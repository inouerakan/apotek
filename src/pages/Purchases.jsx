import React, { useCallback, useState } from "react";
import { ArrowLeft, PackagePlus, Plus, Truck } from "lucide-react";
import { DataList, EmptyState, PageHeader, PeriodFilter, QueryView, Toolbar, periodOf } from "../components/common";
import { InvoiceDetail } from "../components/purchases/InvoiceDetail";
import { InvoiceForm } from "../components/purchases/InvoiceForm";
import { SupplierFormModal } from "../components/purchases/SupplierFormModal";
import { ExportButton } from "../components/reports/ExportButton";
import { Button, SearchInput, SegmentedControl, StatusBadge } from "../components/ui";
import { useCan, useDebounced, useQuery } from "../hooks/useApp";
import { getPurchaseInvoice, listPurchaseInvoices, listSuppliers } from "../services";
import { formatDateWIB } from "../utils/dates";
import { formatNumber, formatRupiah } from "../utils/format";
import { PURCHASE_STATUS } from "../utils/labels";
import { navigate } from "../utils/router";

/** #/pembelian, /pembelian/supplier, /pembelian/baru, /pembelian/<id>, /pembelian/<id>/ubah */
export function Purchases({ params }) {
  const allow = useCan();
  const [first] = params;
  const canReadInvoices = allow("purchases.read");

  if (first === "baru" && allow("purchases.create")) {
    return (
      <SubPage title="Faktur baru">
        <InvoiceForm
          onCancel={() => navigate("pembelian")}
          onSaved={(invoice) => navigate(`pembelian/${invoice.id}`, { replace: true, from: params })}
        />
      </SubPage>
    );
  }
  if (first && !["supplier", "baru"].includes(first) && canReadInvoices) {
    return <InvoicePage key={first} params={params} />;
  }

  const showSuppliers = allow("suppliers.read") && (first === "supplier" || !canReadInvoices);
  return (
    <div className="space-y-5">
      <PageHeader title="Pembelian" />
      {canReadInvoices && allow("suppliers.read") && (
        <SegmentedControl
          label="Bagian pembelian"
          value={showSuppliers ? "supplier" : "faktur"}
          onChange={(value) => navigate(value === "supplier" ? "pembelian/supplier" : "pembelian")}
          options={[
            { value: "faktur", label: "Faktur" },
            { value: "supplier", label: "Supplier" },
          ]}
          onCanvas
        />
      )}
      {showSuppliers ? <SupplierList /> : <InvoiceList />}
    </div>
  );
}

function SubPage({ title, count, children }) {
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Button variant="icon" aria-label="Kembali ke daftar faktur" onClick={() => navigate("pembelian")}>
          <ArrowLeft className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
        </Button>
        <PageHeader title={title} count={count} />
      </div>
      {children}
    </div>
  );
}

function InvoicePage({ params }) {
  const allow = useCan();
  const [id, action] = params;
  const load = useCallback(() => getPurchaseInvoice(id), [id]);
  const invoice = useQuery(load, { keepPrevious: false });
  const data = invoice.data;
  const editing = action === "ubah" && allow("purchases.create") && data?.status === "DRAFT";
  return (
    <SubPage title={editing ? "Ubah faktur" : "Faktur pembelian"} count={data?.invoice_no}>
      <QueryView query={invoice}>
        {(detail) =>
          editing ? (
            <InvoiceForm
              key={detail.version}
              invoice={detail}
              onCancel={() => navigate(`pembelian/${id}`, { replace: true })}
              onSaved={async () => {
                await invoice.reload();
                navigate(`pembelian/${id}`, { replace: true, from: params });
              }}
            />
          ) : (
            <InvoiceDetail invoice={detail} onEdit={() => navigate(`pembelian/${id}/ubah`)} onChanged={invoice.reload} />
          )
        }
      </QueryView>
    </SubPage>
  );
}

function InvoiceList() {
  const allow = useCan();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [period, setPeriod] = useState(() => periodOf("all"));
  const [page, setPage] = useState(1);
  const term = useDebounced(search.trim());
  const { dateFrom, dateTo } = period;
  const load = useCallback(
    () => listPurchaseInvoices({ search: term, status, dateFrom, dateTo, page }),
    [term, status, dateFrom, dateTo, page]
  );
  const invoices = useQuery(load);
  const filter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const columns = [
    {
      key: "no",
      header: "Faktur",
      mobile: "title",
      render: (row) => (
        <span className="block">
          <span className="block font-semibold">{row.supplier_name ?? "Tanpa supplier"}</span>
          <span className="block font-mono text-[12px] text-[#5C5C60]">{[row.invoice_no, row.supplier_invoice_no].filter(Boolean).join(" · ")}</span>
        </span>
      ),
    },
    { key: "date", header: "Tanggal", render: (row) => <span className="font-mono text-[12.5px]">{formatDateWIB(row.purchase_date)}</span> },
    { key: "count", header: "Obat", align: "right", render: (row) => <span className="font-mono text-[12.5px]">{formatNumber(row.item_count)}</span> },
    { key: "total", header: "Total", align: "right", render: (row) => <span className="font-mono text-[13px] font-medium">{formatRupiah(row.grand_total_cost)}</span> },
    { key: "by", header: "Dicatat oleh", render: (row) => row.created_by_name ?? "-" },
    {
      key: "status",
      header: "Status",
      mobile: "side",
      render: (row) => <StatusBadge tone={PURCHASE_STATUS[row.status].tone}>{PURCHASE_STATUS[row.status].label}</StatusBadge>,
    },
  ];

  return (
    <div className="space-y-4">
      <Toolbar>
        <SearchInput
          data-page-search
          aria-label="Cari faktur"
          value={search}
          onChange={(event) => filter(setSearch)(event.target.value)}
          placeholder="Cari nomor, supplier, atau obat"
          className="col-span-2 sm:w-full md:w-[300px]"
          inputClassName="bg-white"
        />
        <PeriodFilter allowAll value={period} onChange={filter(setPeriod)} />
        <div className="col-span-2 flex gap-2.5 [&>*]:flex-1 md:ml-auto sm:[&>*]:flex-none">
          <ExportButton period={period} choices={[{ type: "PURCHASES", filters: { search: term, status } }]} />
          {allow("purchases.create") && (
            <Button write onClick={() => navigate("pembelian/baru")}>
              <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              Faktur baru
            </Button>
          )}
        </div>
      </Toolbar>
      <SegmentedControl
        label="Status faktur"
        value={status}
        onChange={filter(setStatus)}
        options={[{ value: "", label: "Semua" }, ...Object.entries(PURCHASE_STATUS).map(([value, { label }]) => ({ value, label }))]}
        onCanvas
      />
      <DataList
        query={invoices}
        columns={columns}
        onRowClick={(row) => navigate(`pembelian/${row.id}`)}
        onPage={setPage}
        minWidth={760}
        empty={
          <EmptyState icon={PackagePlus} title="Tidak ada faktur yang cocok">
            Stok bertambah dari faktur pembelian yang diposting.
          </EmptyState>
        }
      />
    </div>
  );
}

function SupplierList() {
  const allow = useCan();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const term = useDebounced(search.trim());
  const load = useCallback(() => listSuppliers({ search: term, page }), [term, page]);
  const suppliers = useQuery(load);
  const canManage = allow("suppliers.manage");

  const columns = [
    { key: "name", header: "Nama", mobile: "title", render: (row) => <span className="font-semibold">{row.name}</span> },
    { key: "phone", header: "Telepon", render: (row) => <span className="font-mono text-[12.5px]">{row.phone || "-"}</span> },
    { key: "email", header: "Email", render: (row) => row.email || "-" },
    { key: "address", header: "Alamat", render: (row) => row.address || "-" },
    {
      key: "status",
      header: "Status",
      mobile: "side",
      render: (row) => <StatusBadge tone={row.is_active ? "success" : "muted"}>{row.is_active ? "Aktif" : "Nonaktif"}</StatusBadge>,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <SearchInput
          data-page-search
          aria-label="Cari supplier"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          placeholder="Cari nama atau telepon"
          className="w-full md:w-[300px]"
          inputClassName="bg-white"
        />
        {canManage && (
          <Button write className="md:ml-auto w-full sm:w-auto" onClick={() => setEditing({})}>
            <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
            Supplier baru
          </Button>
        )}
      </div>
      <DataList
        query={suppliers}
        columns={columns}
        onRowClick={canManage ? setEditing : undefined}
        onPage={setPage}
        empty={<EmptyState icon={Truck} title="Tidak ada supplier yang cocok" />}
      />
      {editing && <SupplierFormModal supplier={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={suppliers.reload} />}
    </div>
  );
}
