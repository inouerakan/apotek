import React, { useCallback, useState } from "react";
import { ArrowLeft, PackagePlus, Plus, Truck } from "lucide-react";
import { DataList, EmptyState, PageHeader, PeriodFilter, QueryView, Toolbar, periodOf } from "../components/common";
import { InvoiceDetail } from "../components/purchases/InvoiceDetail";
import { InvoiceForm } from "../components/purchases/InvoiceForm";
import { OrderDetail } from "../components/purchases/OrderDetail";
import { OrderForm } from "../components/purchases/OrderForm";
import { OrderList } from "../components/purchases/OrderList";
import { SupplierFormModal } from "../components/purchases/SupplierFormModal";
import { ExportButton } from "../components/reports/ExportButton";
import { Button, SearchInput, SegmentedControl, StatusBadge } from "../components/ui";
import { useCan, useDebounced, useQuery } from "../hooks/useApp";
import { getPurchaseInvoice, getPurchaseOrder, listPurchaseInvoices, listSuppliers } from "../services";
import { usePageExport } from "../services/exportBus";
import { formatDateWIB } from "../utils/dates";
import { formatNumber, formatRupiah } from "../utils/format";
import { PURCHASE_STATUS } from "../utils/labels";
import { navigate } from "../utils/router";

const SECTIONS = [
  { value: "", label: "Faktur", permission: "purchases.read", List: InvoiceList },
  { value: "surat", label: "Surat pesanan", permission: "purchase_orders.read", List: OrderList },
  { value: "supplier", label: "Supplier", permission: "suppliers.read", List: SupplierList },
];

/**
 * #/pembelian, /pembelian/<id>, /pembelian/<id>/ubah, /pembelian/baru, /pembelian/baru/surat/<id surat>,
 * /pembelian/surat, /pembelian/surat/<id>, /pembelian/surat/<id>/ubah, /pembelian/surat/baru/<digital|manual>,
 * /pembelian/supplier
 */
export function Purchases({ params }) {
  const allow = useCan();
  const [first = "", second, third] = params;

  if (first === "surat" && second && allow("purchase_orders.read")) {
    if (second !== "baru") return <OrderPage key={second} params={params} />;
    if (allow("purchase_orders.create")) return <NewOrderPage key={third} source={third === "manual" ? "MANUAL" : "DIGITAL"} params={params} />;
  }
  if (first === "baru" && allow("purchases.create")) {
    if (second === "surat" && third && allow("purchase_orders.read")) return <InvoiceFromOrderPage key={third} id={third} params={params} />;
    return (
      <SubPage title="Faktur baru">
        <InvoiceForm
          onCancel={() => navigate("pembelian")}
          onSaved={(invoice) => navigate(`pembelian/${invoice.id}`, { replace: true, from: params })}
        />
      </SubPage>
    );
  }
  if (first && !["surat", "supplier", "baru"].includes(first) && allow("purchases.read")) {
    return <InvoicePage key={first} params={params} />;
  }

  const sections = SECTIONS.filter(({ permission }) => allow(permission));
  const { value, List } = sections.find((section) => section.value === first) ?? sections[0];
  return (
    <div className="space-y-5">
      <PageHeader title="Pembelian" />
      {sections.length > 1 && (
        <SegmentedControl
          label="Bagian pembelian"
          value={value}
          onChange={(next) => navigate(next ? `pembelian/${next}` : "pembelian")}
          options={sections}
          onCanvas
        />
      )}
      <List />
    </div>
  );
}

const ORDERS = { path: "pembelian/surat", label: "Kembali ke daftar surat pesanan" };

function SubPage({ title, count, back = { path: "pembelian", label: "Kembali ke daftar faktur" }, children }) {
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Button variant="icon" aria-label={back.label} onClick={() => navigate(back.path)}>
          <ArrowLeft className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
        </Button>
        <PageHeader title={title} count={count} />
      </div>
      {children}
    </div>
  );
}

function NewOrderPage({ source, params }) {
  return (
    <SubPage title={source === "MANUAL" ? "Catat surat manual" : "Surat pesanan baru"} back={ORDERS}>
      <OrderForm
        source={source}
        onCancel={() => navigate(ORDERS.path)}
        onSaved={(order) => navigate(`pembelian/surat/${order.id}`, { replace: true, from: params })}
      />
    </SubPage>
  );
}

function OrderPage({ params }) {
  const allow = useCan();
  const [, id, action] = params;
  const load = useCallback(() => getPurchaseOrder(id), [id]);
  const order = useQuery(load, { keepPrevious: false });
  const data = order.data;
  const editing = action === "ubah" && allow("purchase_orders.create") && ["DRAFT", "RECORDED"].includes(data?.status);
  return (
    <SubPage title={editing ? "Ubah surat pesanan" : "Surat pesanan"} count={data?.order_no} back={ORDERS}>
      <QueryView query={order}>
        {(detail) =>
          editing ? (
            <OrderForm
              key={detail.version}
              order={detail}
              source={detail.source}
              onCancel={() => navigate(`pembelian/surat/${id}`, { replace: true })}
              onSaved={async () => {
                await order.reload();
                navigate(`pembelian/surat/${id}`, { replace: true, from: params });
              }}
            />
          ) : (
            <OrderDetail order={detail} onChanged={order.reload} />
          )
        }
      </QueryView>
    </SubPage>
  );
}

/** Faktur baru yang barisnya diisi dengan sisa pesanan sebuah surat. */
function InvoiceFromOrderPage({ id, params }) {
  const load = useCallback(() => getPurchaseOrder(id), [id]);
  const order = useQuery(load, { keepPrevious: false });
  return (
    <SubPage title="Faktur baru" count={order.data?.order_no} back={{ path: `pembelian/surat/${id}`, label: "Kembali ke surat pesanan" }}>
      <QueryView query={order}>
        {(detail) => (
          <InvoiceForm
            order={detail}
            onCancel={() => navigate(`pembelian/surat/${id}`)}
            onSaved={(invoice) => navigate(`pembelian/${invoice.id}`, { replace: true, from: params })}
          />
        )}
      </QueryView>
    </SubPage>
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
  usePageExport({ period, choices: [{ type: "PURCHASES", filters: { search: term, status } }] });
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
          <ExportButton className="lg:hidden" period={period} choices={[{ type: "PURCHASES", filters: { search: term, status } }]} />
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
