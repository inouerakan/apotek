import React, { useCallback, useState } from "react";
import { ArrowDownUp, Boxes, ClipboardCheck, Plus, Trash2 } from "lucide-react";
import { useCan, useDebounced, useForm, useQuery, useTransaction } from "../../hooks/useApp";
import {
  cancelAdjustment,
  createAdjustment,
  getAdjustment,
  listAdjustments,
  listBatches,
  listMovements,
  postAdjustment,
  updateBatch,
} from "../../services";
import { formatDateWIB, formatTimestampWIB } from "../../utils/dates";
import { cn, formatNumber, formatQty, formatRupiah, toQtyInput } from "../../utils/format";
import { ADJUSTMENT_STATUS, BATCH_STATUS, MOVEMENT_TYPES } from "../../utils/labels";
import { notify } from "../../utils/notify";
import {
  ConfirmDialog,
  DataList,
  EmptyState,
  FormError,
  FormModal,
  MedicinePicker,
  Notice,
  PeriodFilter,
  QueryView,
  Toolbar,
  medicineLabel,
  periodOf,
} from "../common";
import {
  Button,
  Combobox,
  DateField,
  Drawer,
  MoneyInput,
  PillInput,
  QtyInput,
  SearchInput,
  SegmentedControl,
  SelectInput,
  StatusBadge,
  Textarea,
} from "../ui";

const mono = "font-mono text-[12.5px] tabular-nums";
const badge = (map, status) => <StatusBadge tone={map[status]?.tone}>{map[status]?.label ?? status}</StatusBadge>;

/** "12 hari lagi", "Hari ini", atau "Lewat 5 hari". */
export function expiryNote(days) {
  if (days === null || days === undefined) return "";
  if (days === 0) return "Hari ini";
  return days > 0 ? `${formatNumber(days)} hari lagi` : `Lewat ${formatNumber(-days)} hari`;
}

const Expiry = ({ batch }) => (
  <span className={cn(mono, "block")}>
    {formatDateWIB(batch.expiry_date)}
    {batch.expiry_date && (
      <span className={cn("block text-[11.5px]", batch.days_to_expiry < 0 ? "text-[#B91C1C]" : batch.days_to_expiry <= 90 ? "text-[#A85010]" : "text-[#5C5C60]")}>
        {expiryNote(batch.days_to_expiry)}
      </span>
    )}
  </span>
);

/** Batch stok. Dengan `medicineId`, hanya milik satu obat (dipakai di panel detail obat). */
export function BatchList({ medicineId, onChanged }) {
  const allow = useCan();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("IN_STOCK");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const term = useDebounced(search.trim());
  const load = useCallback(() => listBatches({ medicineId, search: term, status, page }), [medicineId, term, status, page]);
  const batches = useQuery(load);
  const refresh = () => {
    batches.reload();
    onChanged?.();
  };

  const columns = [
    !medicineId && { key: "medicine", header: "Obat", mobile: "title", render: (batch) => <span className="font-semibold">{batch.medicine_name}</span> },
    { key: "no", header: "No. batch", mobile: medicineId && "title", render: (batch) => <span className={cn(mono, "font-medium")}>{batch.batch_no || "Tanpa nomor"}</span> },
    { key: "expiry", header: "Kedaluwarsa", render: (batch) => <Expiry batch={batch} /> },
    { key: "qty", header: "Sisa", align: "right", render: (batch) => <span className={mono}>{formatQty(batch.remaining_qty, batch.unit)}</span> },
    allow("pricing.read") && { key: "cost", header: "Harga pokok", align: "right", render: (batch) => <span className={mono}>{formatRupiah(batch.unit_cost)}</span> },
    { key: "source", header: "Asal", render: (batch) => batch.purchase_invoice_no || "Penyesuaian" },
    { key: "status", header: "Status", mobile: "side", render: (batch) => badge(BATCH_STATUS, batch.status) },
    allow("inventory.adjust") && {
      key: "actions",
      header: "Aksi",
      align: "right",
      mobile: "actions",
      render: (batch) =>
        !["VOIDED", "DEPLETED"].includes(batch.status) && (
          <Button variant="soft" size="sm" write onClick={() => setEditing(batch)}>
            Koreksi
          </Button>
        ),
    },
  ].filter(Boolean);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {!medicineId && (
          <SearchInput
            data-page-search
            aria-label="Cari batch"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Cari obat atau nomor batch"
            className="w-full md:w-[320px]"
            inputClassName="bg-white"
          />
        )}
        <SelectInput
          aria-label="Status batch"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
          options={[
            { value: "IN_STOCK", label: "Masih ada isinya" },
            ...Object.entries(BATCH_STATUS).map(([value, { label }]) => ({ value, label })),
          ]}
          className="w-full sm:w-[200px]"
          selectClassName={medicineId ? "" : "bg-white"}
        />
      </div>
      <DataList query={batches} columns={columns} onPage={setPage} minWidth={860} empty={<EmptyState icon={Boxes} title="Tidak ada batch dengan status ini" />} />
      {editing && <BatchModal batch={editing} onClose={() => setEditing(null)} onSaved={refresh} />}
    </div>
  );
}

/** Koreksi identitas batch. Jumlahnya tidak bisa diubah di sini; pakai penyesuaian stok. */
function BatchModal({ batch, onClose, onSaved }) {
  const form = useForm({
    batchNo: batch.batch_no ?? "",
    expiryDate: batch.expiry_date ?? "",
    status: batch.status === "QUARANTINED" ? "QUARANTINED" : "ACTIVE",
    reason: "",
  });
  async function save() {
    const result = await form.submit((values) => updateBatch(batch.id, values));
    if (!result?.ok) return;
    notify("Data batch diperbarui.");
    onSaved();
    onClose();
  }
  return (
    <FormModal open onClose={onClose} title="Koreksi batch" subtitle={batch.medicine_name} onSubmit={save} pending={form.pending} error={form.error} overlayClassName="z-[55]">
      <PillInput label="Nomor batch" maxLength={60} inputClassName="font-mono" {...form.field("batchNo")} />
      <DateField label="Tanggal kedaluwarsa" value={form.values.expiryDate} onChange={(value) => form.set("expiryDate", value)} error={form.field("expiryDate").error} />
      <SelectInput
        label="Status"
        helper="Stok karantina tidak bisa dijual atau diserahkan."
        options={[
          { value: "ACTIVE", label: "Aktif, boleh dijual" },
          { value: "QUARANTINED", label: "Karantina, ditahan dulu" },
        ]}
        {...form.field("status")}
      />
      <Textarea label="Alasan" required minLength={5} maxLength={500} textareaClassName="min-h-[72px]" {...form.field("reason")} />
    </FormModal>
  );
}

/** Ledger: setiap perubahan stok, tidak pernah dihapus. */
export function MovementList() {
  const [period, setPeriod] = useState(() => periodOf("7d"));
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const { dateFrom, dateTo } = period;
  const load = useCallback(
    () => listMovements({ dateFrom, dateTo, movementType: type, page }),
    [dateFrom, dateTo, type, page]
  );
  const movements = useQuery(load);

  const columns = [
    { key: "time", header: "Waktu", render: (row) => <span className={mono}>{formatTimestampWIB(row.created_at)}</span> },
    { key: "medicine", header: "Obat", mobile: "title", render: (row) => <span className="font-semibold">{row.medicine_name}</span> },
    { key: "type", header: "Jenis", render: (row) => MOVEMENT_TYPES[row.movement_type] ?? row.movement_type },
    {
      key: "delta",
      header: "Perubahan",
      align: "right",
      mobile: "side",
      render: (row) => (
        <span className={cn(mono, "font-semibold", row.quantity_delta < 0 ? "text-[#A85010]" : "text-[#166534]")}>
          {row.quantity_delta > 0 ? "+" : ""}
          {formatQty(row.quantity_delta, row.unit)}
        </span>
      ),
    },
    { key: "batch", header: "Batch", render: (row) => <span className={mono}>{row.batch_no || "-"}</span> },
    { key: "reference", header: "Rujukan", render: (row) => <span className={mono}>{row.reference_no || "-"}</span> },
    { key: "actor", header: "Oleh", render: (row) => row.actor_name ?? "-" },
    { key: "reason", header: "Keterangan", render: (row) => row.reason || "-" },
  ];

  return (
    <div className="space-y-4">
      <Toolbar>
        <PeriodFilter
          allowAll
          value={period}
          onChange={(value) => {
            setPeriod(value);
            setPage(1);
          }}
        />
        <SelectInput
          aria-label="Jenis mutasi"
          value={type}
          onChange={(event) => {
            setType(event.target.value);
            setPage(1);
          }}
          options={[{ value: "", label: "Semua jenis" }, ...Object.entries(MOVEMENT_TYPES).map(([value, label]) => ({ value, label }))]}
          className="sm:w-[200px]"
          selectClassName="bg-white"
        />
      </Toolbar>
      <DataList query={movements} columns={columns} onPage={setPage} minWidth={920} empty={<EmptyState icon={ArrowDownUp} title="Tidak ada mutasi di periode ini" />} />
    </div>
  );
}

export function AdjustmentList() {
  const allow = useCan();
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState(null);
  const load = useCallback(() => listAdjustments({ status, page }), [status, page]);
  const adjustments = useQuery(load);

  const columns = [
    {
      key: "no",
      header: "Penyesuaian",
      mobile: "title",
      render: (row) => (
        <span className="block">
          <span className="block font-semibold">{row.reason}</span>
          <span className={cn(mono, "block text-[#5C5C60]")}>{row.adjustment_no}</span>
        </span>
      ),
    },
    { key: "type", header: "Jenis", render: (row) => (row.type === "OPENING_BALANCE" ? "Stok awal" : "Koreksi") },
    { key: "count", header: "Baris", align: "right", render: (row) => <span className={mono}>{formatNumber(row.item_count)}</span> },
    { key: "created", header: "Dibuat", render: (row) => <span className={mono}>{formatTimestampWIB(row.created_at)}</span> },
    { key: "by", header: "Oleh", render: (row) => row.created_by_name },
    { key: "status", header: "Status", mobile: "side", render: (row) => badge(ADJUSTMENT_STATUS, row.status) },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label="Status penyesuaian"
          value={status}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
          options={[{ value: "", label: "Semua" }, ...Object.entries(ADJUSTMENT_STATUS).map(([value, { label }]) => ({ value, label }))]}
          onCanvas
        />
        {allow("inventory.adjust") && (
          <Button write onClick={() => setCreating(true)}>
            <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
            Penyesuaian baru
          </Button>
        )}
      </div>
      <DataList
        query={adjustments}
        columns={columns}
        onRowClick={(row) => setOpenId(row.id)}
        onPage={setPage}
        minWidth={860}
        empty={
          <EmptyState icon={ClipboardCheck} title="Belum ada penyesuaian stok">
            Pakai penyesuaian saat hasil hitung fisik berbeda dari catatan, atau untuk memasukkan stok awal.
          </EmptyState>
        }
      />
      {creating && (
        <AdjustmentModal
          onClose={() => setCreating(false)}
          onSaved={(adjustment) => {
            adjustments.reload();
            setOpenId(adjustment.id);
          }}
        />
      )}
      {openId && <AdjustmentDrawer key={openId} id={openId} onClose={() => setOpenId(null)} onChanged={adjustments.reload} />}
    </div>
  );
}

function AdjustmentDrawer({ id, onClose, onChanged }) {
  const allow = useCan();
  const [cancelling, setCancelling] = useState(false);
  const load = useCallback(() => getAdjustment(id), [id]);
  const query = useQuery(load, { keepPrevious: false });
  const send = useCallback((_, key) => postAdjustment(id, key), [id]);
  const posting = useTransaction(`adjustment:${id}`, send);
  const data = query.data;
  const isDraft = data?.status === "DRAFT";

  async function post() {
    const result = await posting.submit();
    if (!result.ok) return;
    notify(`${data.adjustment_no} diterapkan ke stok.`);
    query.reload();
    onChanged();
  }

  return (
    <Drawer
      open
      onClose={onClose}
      title={data?.reason ?? "Penyesuaian stok"}
      subtitle={data?.adjustment_no}
      widthClass="md:max-w-[560px]"
      footer={
        isDraft &&
        allow("inventory.adjust") && (
          <>
            <Button variant="soft" write disabled={posting.pending || posting.uncertain} onClick={() => setCancelling(true)}>
              Batalkan draf
            </Button>
            <Button write loading={posting.pending} onClick={post}>
              {posting.uncertain ? "Coba lagi" : "Terapkan ke stok"}
            </Button>
          </>
        )
      }
    >
      <QueryView query={query}>
        {(detail) => (
          <div className="space-y-4">
            <FormError error={posting.error} />
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#5C5C60]">
              {badge(ADJUSTMENT_STATUS, detail.status)}
              <span>
                Dibuat {detail.created_by_name}, {formatTimestampWIB(detail.created_at)}
              </span>
              {detail.posted_at && (
                <span>
                  Diterapkan {detail.posted_by_name}, {formatTimestampWIB(detail.posted_at)}
                </span>
              )}
            </div>
            {isDraft && <Notice tone="warning">Draf belum mengubah stok. Periksa selisihnya, lalu terapkan.</Notice>}
            <ul className="rounded-[18px] border border-[#EFEFEF] divide-y divide-[#EFEFEF]">
              {detail.items.map((item) => (
                <li key={item.id} className="px-4 py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-medium">{item.medicine_name}</div>
                    <div className={cn(mono, "text-[#5C5C60]")}>
                      {item.batch_no || "Batch baru"} · {formatDateWIB(item.expiry_date)}
                    </div>
                  </div>
                  <div className={cn(mono, "text-right shrink-0")}>
                    <div>
                      {formatNumber(item.system_qty)} menjadi {formatQty(item.counted_qty, item.unit)}
                    </div>
                    <div className={cn("font-semibold", item.delta_qty < 0 ? "text-[#A85010]" : "text-[#166534]")}>
                      {item.delta_qty > 0 ? "+" : ""}
                      {formatNumber(item.delta_qty)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </QueryView>
      <ConfirmDialog
        open={cancelling}
        onClose={() => setCancelling(false)}
        title="Batalkan draf penyesuaian"
        confirmLabel="Batalkan draf"
        danger
        action={() => cancelAdjustment(id)}
        onDone={() => {
          notify("Draf penyesuaian dibatalkan.", "info");
          query.reload();
          onChanged();
        }}
      >
        Stok tidak berubah. Draf tetap tersimpan sebagai catatan dengan status dibatalkan.
      </ConfirmDialog>
    </Drawer>
  );
}

const searchBatches = (search) => listBatches({ search, status: "IN_STOCK", pageSize: 12 });
const emptyCount = { batch: null, counted: "" };
const emptyNew = { medicine: null, counted: "", unitCost: null, batchNo: "", expiryDate: "" };

function AdjustmentModal({ onClose, onSaved }) {
  const form = useForm({ mode: "COUNT", reason: "", counts: [emptyCount], stocks: [emptyNew] });
  const { mode, counts, stocks } = form.values;
  const isCount = mode === "COUNT";
  const listName = isCount ? "counts" : "stocks";
  const rows = isCount ? counts : stocks;
  const setRow = (index, patch) => form.set(listName, rows.map((row, position) => (position === index ? { ...row, ...patch } : row)));
  const errorOf = (index, name) => form.error?.details?.fields?.[`items.${index}.${name}`];

  async function save() {
    const result = await form.submit(({ reason }) =>
      createAdjustment({
        type: mode === "OPENING" ? "OPENING_BALANCE" : "CORRECTION",
        reason,
        items: isCount
          ? counts.map((row) => ({ batchId: row.batch.id, countedQty: row.counted.replace(",", ".") }))
          : stocks.map((row) => ({
              medicineId: row.medicine.id,
              countedQty: row.counted.replace(",", "."),
              unitCost: row.unitCost,
              batchNo: row.batchNo,
              expiryDate: row.expiryDate,
            })),
      })
    );
    if (!result?.ok) return;
    onSaved(result.data);
    onClose();
  }

  const qtyInput = (row, index, unit) => (
    <QtyInput
      label={`Hasil hitung${unit ? ` (${unit})` : ""}`}
      required
      value={row.counted}
      onChange={(counted) => setRow(index, { counted })}
      error={errorOf(index, "countedQty")}
    />
  );

  return (
    <FormModal
      open
      onClose={onClose}
      title="Penyesuaian stok"
      subtitle="Disimpan sebagai draf dulu. Stok berubah setelah diterapkan."
      submitLabel="Simpan draf"
      onSubmit={save}
      pending={form.pending}
      error={form.error}
      maxWidth="max-w-2xl"
    >
      <SegmentedControl
        label="Jenis penyesuaian"
        value={mode}
        onChange={(value) => form.set("mode", value)}
        options={[
          { value: "COUNT", label: "Hitung batch" },
          { value: "NEW", label: "Stok tanpa batch" },
          { value: "OPENING", label: "Stok awal" },
        ]}
      />
      <PillInput label="Alasan" placeholder="Misalnya stok opname Desember" required minLength={5} maxLength={500} {...form.field("reason")} />
      <ul className="space-y-3">
        {rows.map((row, index) => (
          <li key={index} className="rounded-[18px] border border-[#EFEFEF] p-4 space-y-3">
            <div className="flex items-end gap-2">
              {isCount ? (
                <Combobox
                  label="Batch"
                  placeholder="Cari obat atau nomor batch"
                  search={searchBatches}
                  value={row.batch}
                  onSelect={(batch) => setRow(index, { batch, counted: batch ? toQtyInput(batch.remaining_qty) : "" })}
                  getLabel={(batch) => `${batch.medicine_name} · ${batch.batch_no || "tanpa nomor"}`}
                  renderOption={(batch) => (
                    <span className="flex justify-between gap-3">
                      <span className="min-w-0">
                        <span className="font-medium">{batch.medicine_name}</span>
                        <span className={cn(mono, "block text-[#5C5C60]")}>
                          {batch.batch_no || "Tanpa nomor"} · {formatDateWIB(batch.expiry_date)}
                        </span>
                      </span>
                      <span className={mono}>{formatQty(batch.remaining_qty, batch.unit)}</span>
                    </span>
                  )}
                  requireSelection
                  emptyText="Tidak ada batch yang masih berisi."
                  className="flex-1 min-w-0"
                />
              ) : (
                <MedicinePicker
                  label="Obat"
                  value={row.medicine}
                  onSelect={(medicine) => setRow(index, { medicine })}
                  requireSelection
                  className="flex-1 min-w-0"
                />
              )}
              {rows.length > 1 && (
                <Button
                  variant="icon-soft"
                  className="md:w-11 md:h-11"
                  aria-label={`Hapus baris ${index + 1}`}
                  onClick={() => form.set(listName, rows.filter((_, position) => position !== index))}
                >
                  <Trash2 className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                </Button>
              )}
            </div>
            {isCount ? (
              <div className="grid grid-cols-2 gap-3 items-end">
                <div className="text-[13px] text-[#5C5C60] pb-3">
                  Menurut catatan{" "}
                  <span className={cn(mono, "block text-[#141416] font-medium")}>{row.batch ? formatQty(row.batch.remaining_qty, row.batch.unit) : "-"}</span>
                </div>
                {qtyInput(row, index, row.batch?.unit)}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {qtyInput(row, index, row.medicine?.unit)}
                <MoneyInput
                  label={`Harga pokok${row.medicine ? ` per ${row.medicine.unit}` : ""}`}
                  required
                  value={row.unitCost}
                  onChange={(unitCost) => setRow(index, { unitCost })}
                  error={errorOf(index, "unitCost")}
                />
                <PillInput label="Nomor batch" maxLength={60} value={row.batchNo} onChange={(event) => setRow(index, { batchNo: event.target.value })} inputClassName="font-mono" />
                <DateField label="Tanggal kedaluwarsa" value={row.expiryDate} onChange={(expiryDate) => setRow(index, { expiryDate })} error={errorOf(index, "expiryDate")} />
              </div>
            )}
            {!isCount && row.medicine && <p className="text-[12.5px] text-[#5C5C60]">Menambah stok {medicineLabel(row.medicine)} sebagai batch baru.</p>}
          </li>
        ))}
      </ul>
      <Button variant="soft" size="sm" onClick={() => form.set(listName, [...rows, isCount ? emptyCount : emptyNew])}>
        <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
        Tambah baris
      </Button>
    </FormModal>
  );
}
