import React, { useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { useForm, useQuery } from "../../hooks/useApp";
import { createPurchaseInvoice, getPurchaseOrder, listPurchaseOrders, updatePurchaseInvoice } from "../../services";
import { formatDateWIB, getWibTodayISO } from "../../utils/dates";
import { formatQty, formatRupiah, fromQtyInput, toQtyInput } from "../../utils/format";
import { multiplyQty, perUnit } from "../../utils/money";
import { notify } from "../../utils/notify";
import { FormError, Notice } from "../common";
import { Button, Card, DateField, MoneyInput, PillInput, QtyInput, SelectInput } from "../ui";
import { useMedicineUnits } from "./useMedicineUnits";

let nextKey = 0;
/** `orderItemId`: baris surat pesanan yang dipenuhi baris faktur ini. */
const emptyLine = () => ({
  key: ++nextKey,
  medicine: null,
  unitId: "",
  quantity: "",
  unitCost: null,
  lineDiscount: null,
  batchNo: "",
  expiryDate: "",
  orderItemId: null,
  orderNo: "",
});
const lineOf = (item) => ({
  key: ++nextKey,
  medicine: { id: item.medicine_id, name: item.medicine_name },
  unitId: item.unit_id,
  quantity: toQtyInput(item.qty),
  unitCost: item.unit_cost,
  lineDiscount: item.line_discount || null,
  batchNo: item.batch_no ?? "",
  expiryDate: item.expiry_date ?? "",
  orderItemId: item.purchase_order_item_id,
  orderNo: item.purchase_order_no ?? "",
});
/** Baris yang diisi dengan sisa pesanan; satuannya mengikuti surat bila sisanya pas. */
const lineFromOrder = (order) => (item) => {
  const packs = item.remaining_base_qty / item.to_base_factor;
  const isWhole = Number.isInteger(packs);
  return {
    ...emptyLine(),
    medicine: { id: item.medicine_id, name: item.medicine_name },
    unitId: isWhole ? item.unit_id : "",
    quantity: toQtyInput(isWhole ? packs : item.remaining_base_qty),
    orderItemId: item.id,
    orderNo: order.order_no,
  };
};

const lineTotal = (line) => multiplyQty(fromQtyInput(line.quantity || "0", 3), line.unitCost ?? 0) - (line.lineDiscount ?? 0);

/**
 * Faktur baru (`invoice` null) atau draf yang diubah. Total di sini pratinjau; server menghitung ulang semuanya.
 * `order`: surat pesanan yang barangnya datang; sisanya langsung terisi dan tertaut.
 */
export function InvoiceForm({ invoice = null, order = null, onCancel, onSaved }) {
  const origin = invoice ?? order;
  const initialOrderId = invoice?.items.find((item) => item.purchase_order_id)?.purchase_order_id ?? order?.id ?? "";
  const [selectedOrderId, setSelectedOrderId] = useState(initialOrderId);
  const loadReceivableOrders = useCallback(() => listPurchaseOrders({ receivable: true, pageSize: 100 }), []);
  const ordersQuery = useQuery(!invoice && !order ? loadReceivableOrders : null);
  const loadOrderDetail = useCallback(() => getPurchaseOrder(selectedOrderId), [selectedOrderId]);
  const selectedOrderQuery = useQuery(!invoice && !order && selectedOrderId ? loadOrderDetail : null, { keepPrevious: false });

  const form = useForm({
    supplier: origin?.supplier_id ? { id: origin.supplier_id, name: origin.supplier_name } : null,
    supplierInvoiceNo: invoice?.supplier_invoice_no ?? "",
    purchaseDate: invoice?.purchase_date ?? getWibTodayISO(),
    discountAmount: invoice?.discount_amount || null,
    notes: invoice?.notes ?? "",
    lines: invoice
      ? invoice.items.map(lineOf)
      : order
        ? order.items.filter((item) => item.remaining_base_qty > 0).map(lineFromOrder(order))
        : [],
  });
  const { supplier, lines, discountAmount } = form.values;
  const subtotal = lines.reduce((total, line) => total + lineTotal(line), 0);
  const setLine = (key, patch) =>
    form.setValues((current) => ({ ...current, lines: current.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)) }));

  const { setValues } = form;
  useEffect(() => {
    const chosen = selectedOrderQuery.data;
    if (!chosen || invoice || order) return;
    setValues((current) => ({
      ...current,
      supplier: chosen.supplier_id ? { id: chosen.supplier_id, name: chosen.supplier_name } : null,
      lines: chosen.items.filter((item) => item.remaining_base_qty > 0).map(lineFromOrder(chosen)),
    }));
  }, [selectedOrderQuery.data, invoice, order, setValues]);

  async function save() {
    const result = await form.submit((values) => {
      const body = {
        supplierId: values.supplier?.id ?? null,
        supplierInvoiceNo: values.supplierInvoiceNo,
        purchaseDate: values.purchaseDate,
        discountAmount: values.discountAmount ?? 0,
        notes: values.notes,
        items: values.lines.map((line) => ({
          medicineId: line.medicine.id,
          unitId: line.unitId || null,
          quantity: line.quantity.replace(",", "."),
          unitCost: line.unitCost,
          lineDiscount: line.lineDiscount ?? 0,
          batchNo: line.batchNo,
          expiryDate: line.expiryDate,
          purchaseOrderItemId: line.orderItemId,
        })),
      };
      return invoice ? updatePurchaseInvoice(invoice.id, { ...body, expectedVersion: invoice.version }) : createPurchaseInvoice(body);
    });
    if (!result?.ok) return;
    notify(`Draf ${result.data.invoice_no} disimpan. Stok belum berubah.`);
    onSaved(result.data);
  }

  const orderOptions = (ordersQuery.data ?? []).map((item) => ({
    value: item.id,
    label: [item.order_no, item.supplier_name, item.order_date && formatDateWIB(item.order_date)].filter(Boolean).join(" · "),
  }));

  return (
    <>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <FormError error={form.error} />
        <Card className="p-5 lg:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {!invoice && !order ? (
            <SelectInput
              label="Surat pesanan"
              required
              placeholder="Pilih surat pesanan yang sudah dipesan"
              value={selectedOrderId}
              onChange={(event) => setSelectedOrderId(event.target.value)}
              options={orderOptions}
              className="sm:col-span-2"
            />
          ) : (
            <PillInput
              label="Surat pesanan"
              readOnly
              value={order?.order_no ?? invoice?.items.find((item) => item.purchase_order_no)?.purchase_order_no ?? "-"}
              inputClassName="font-mono"
            />
          )}
          <PillInput label="Supplier" readOnly value={supplier?.name ?? "-"} />
          <PillInput label="No. faktur supplier" maxLength={60} inputClassName="font-mono" {...form.field("supplierInvoiceNo")} />
          <DateField
            label="Tanggal faktur"
            required
            floating
            align="right"
            value={form.values.purchaseDate}
            onChange={(value) => form.set("purchaseDate", value)}
            error={form.field("purchaseDate").error}
          />
        </Card>

        {!invoice && !order && ordersQuery.data?.length === 0 && (
          <Notice tone="warning">
            Belum ada surat pesanan yang siap diterima. Buat surat pesanan dan tandai sudah dipesan terlebih dahulu.
          </Notice>
        )}

        <ol className="space-y-3" aria-label="Isi faktur">
          {lines.map((line, index) => (
            <InvoiceLine
              key={line.key}
              line={line}
              number={index + 1}
              errorOf={(name) => form.error?.details?.fields?.[`items.${index}.${name}`]}
              onChange={(patch) => setLine(line.key, patch)}
              onRemove={lines.length > 1 ? () => form.set("lines", lines.filter((item) => item !== line)) : null}
            />
          ))}
        </ol>

        <Card className="p-5 lg:p-6 grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-10">
          <PillInput label="Catatan" maxLength={500} {...form.field("notes")} />
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 text-[13.5px]">
              <span className="text-[#5C5C60]">Subtotal</span>
              <span className="font-mono tabular-nums">{formatRupiah(subtotal)}</span>
            </div>
            <MoneyInput
              label="Diskon faktur"
              value={discountAmount}
              onChange={(value) => form.set("discountAmount", value)}
              error={form.error?.details?.fields?.discountAmount}
              helper="Diskon ini tidak mengubah harga pokok per obat. Untuk itu, isi diskon di baris obatnya."
            />
            <div className="flex items-baseline justify-between gap-3 border-t border-[#EFEFEF] pt-3">
              <span className="text-[14px] font-medium">Total faktur</span>
              <output className="font-mono text-[20px] font-semibold tabular-nums">{formatRupiah(subtotal - (discountAmount ?? 0))}</output>
            </div>
          </div>
        </Card>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={form.pending}>
            Batal
          </Button>
          <Button type="submit" write loading={form.pending} disabled={lines.length === 0}>
            Simpan draf
          </Button>
        </div>
      </form>
    </>
  );
}

function InvoiceLine({ line, number, errorOf, onChange, onRemove }) {
  const { medicine, orderNo } = line;
  const { detail, units, unit } = useMedicineUnits(medicine?.id, line.unitId);
  const quantity = fromQtyInput(line.quantity || "0", 3);
  const total = lineTotal(line);
  const baseQty = unit ? Number((quantity * unit.to_base_factor).toFixed(3)) : 0;
  const baseCost = perUnit(total, baseQty);

  return (
    <li>
      <Card className="p-4 lg:p-5 space-y-3">
        <div className="flex items-end gap-2">
          <PillInput
            label={`Obat ${number}`}
            readOnly
            value={medicine?.name ?? "-"}
            className="flex-1 min-w-0"
          />
          {onRemove && (
            <Button variant="icon-soft" className="md:w-11 md:h-11" aria-label={`Hapus obat ${number}`} onClick={onRemove}>
              <Trash2 className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
            </Button>
          )}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <QtyInput label="Jumlah" required value={line.quantity} onChange={(value) => onChange({ quantity: value })} error={errorOf("quantity")} />
          <SelectInput
            label="Satuan"
            disabled={units.length === 0}
            value={unit?.unit_id ?? ""}
            onChange={(event) => onChange({ unitId: event.target.value })}
            options={units.map((item) => ({ value: item.unit_id, label: item.unit }))}
          />
          <MoneyInput
            label={`Harga${unit ? ` per ${unit.unit}` : ""}`}
            required
            value={line.unitCost}
            onChange={(value) => onChange({ unitCost: value })}
            error={errorOf("unitCost")}
          />
          <MoneyInput label="Diskon baris" value={line.lineDiscount} onChange={(value) => onChange({ lineDiscount: value })} error={errorOf("lineDiscount")} />
          <PillInput label="No. batch" maxLength={60} value={line.batchNo} onChange={(event) => onChange({ batchNo: event.target.value })} className="max-sm:col-span-2" inputClassName="font-mono" />
          <DateField label="Kedaluwarsa" required floating align="right" value={line.expiryDate} onChange={(value) => onChange({ expiryDate: value })} error={errorOf("expiryDate")} className="max-sm:col-span-2" />
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[13px]">
          <span className="text-[#5C5C60]">
            {/* Di ponsel nama yang panjang terpotong di isiannya, padahal kekuatannya di ujung nama. */}
            {detail && <span className="block md:hidden">{[detail.dosage_form, detail.strength].filter(Boolean).join(" · ")}</span>}
            {orderNo && (
              <span className="block">
                Dari surat pesanan <span className="font-mono text-[#141416]">{orderNo}</span>
              </span>
            )}
            {baseQty > 0 && (
              <>
                Masuk stok <span className="font-mono text-[#141416]">{formatQty(baseQty, detail.unit)}</span>
                {line.unitCost !== null && total >= 0 && (
                  <>
                    , harga pokok <span className="font-mono text-[#141416]">{formatRupiah(baseCost)}</span> per {detail.unit}
                  </>
                )}
              </>
            )}
          </span>
          <span className="font-mono text-[15px] font-semibold tabular-nums ml-auto">{formatRupiah(total)}</span>
        </div>
      </Card>
    </li>
  );
}
