import React, { useCallback, useState } from "react";
import { useForm, useQuery } from "../../hooks/useApp";
import { getPurchaseOrder, linkPurchaseOrders, listPurchaseOrders } from "../../services";
import { formatDateWIB } from "../../utils/dates";
import { formatQty, inOrderUnit } from "../../utils/format";
import { notify } from "../../utils/notify";
import { FormModal, Notice, QueryView } from "../common";
import { Checkbox, SelectInput } from "../ui";

/** Memakai satuan surat bila faktur memakai satuan yang sama, selain itu satuan stok, supaya angkanya bisa dibandingkan. */
function remainingOf(target, item) {
  const isSameUnit = item.unit === target.unit;
  const ordered = isSameUnit ? formatQty(target.qty, target.unit) : formatQty(target.base_qty, target.base_unit);
  const remaining = isSameUnit ? inOrderUnit(target, target.remaining_base_qty) : formatQty(target.remaining_base_qty, target.base_unit);
  return `Dipesan ${ordered}, belum diterima ${remaining}`;
}

/**
 * Menautkan baris faktur ke satu surat pesanan. Baris dicocokkan menurut obatnya; pengguna tinggal memastikan.
 * Faktur yang memenuhi beberapa surat ditautkan satu surat setiap kali.
 */
export function LinkOrdersModal({ invoice, onClose, onSaved }) {
  const { supplier_id: supplierId } = invoice;
  const loadOrders = useCallback(() => listPurchaseOrders({ supplierId, receivable: true, pageSize: 100 }), [supplierId]);
  const waiting = useQuery(loadOrders);
  const linked = invoice.items.filter((item) => item.purchase_order_id).map((item) => ({ id: item.purchase_order_id, order_no: item.purchase_order_no }));
  const orders = [...linked, ...(waiting.data ?? [])].filter((order, index, all) => all.findIndex(({ id }) => id === order.id) === index);
  const [chosen, setChosen] = useState("");
  const orderId = chosen || orders[0]?.id || "";
  const loadOrder = useCallback(() => getPurchaseOrder(orderId), [orderId]);
  const order = useQuery(orderId ? loadOrder : null, { keepPrevious: false });
  /** Pilihan pengguna per baris faktur; yang belum disentuh mengikuti usulan. */
  const form = useForm({});

  const lines = invoice.items.map((item) => {
    const target = order.data?.items.find((row) => row.medicine_id === item.medicine_id);
    const isLinked = item.purchase_order_id === orderId;
    const isElsewhere = Boolean(item.purchase_order_id) && !isLinked;
    return { item, target, isLinked, isElsewhere, checked: form.values[item.id] ?? (Boolean(target) && !isElsewhere) };
  });
  const links = lines
    .filter(({ target, isElsewhere, isLinked, checked }) => target && !isElsewhere && checked !== isLinked)
    .map(({ item, target, checked }) => ({ invoiceItemId: item.id, purchaseOrderItemId: checked ? target.id : null }));

  async function save() {
    const result = await form.submit(() => linkPurchaseOrders(invoice.id, { expectedVersion: invoice.version, links }));
    if (!result?.ok) return;
    notify(`Tautan ${invoice.invoice_no} disimpan. Stok tidak berubah.`);
    onClose();
    onSaved();
  }

  return (
    <FormModal
      open
      onClose={onClose}
      title="Tautkan ke surat pesanan"
      subtitle={invoice.supplier_name}
      submitLabel="Simpan tautan"
      onSubmit={save}
      pending={form.pending}
      error={form.error}
      disabled={links.length === 0}
      maxWidth="max-w-xl"
    >
      <QueryView
        query={waiting}
        isEmpty={orders.length === 0}
        empty={<Notice>Tidak ada surat pesanan ke {invoice.supplier_name} yang sedang menunggu barang.</Notice>}
      >
        {() => (
          <>
            <SelectInput
              label="Surat pesanan"
              value={orderId}
              onChange={(event) => {
                setChosen(event.target.value);
                form.setValues({});
              }}
              options={orders.map((item) => ({ value: item.id, label: [item.order_no, item.order_date && formatDateWIB(item.order_date)].filter(Boolean).join(", ") }))}
            />
            <QueryView query={order}>
              {() => (
                <ul className="divide-y divide-[#EFEFEF]">
                  {lines.map(({ item, target, isElsewhere, checked }) => (
                    <li key={item.id} className="py-2">
                      <Checkbox
                        checked={checked}
                        disabled={!target || isElsewhere}
                        onChange={(event) => form.set(item.id, event.target.checked)}
                        label={`${item.medicine_name}, ${formatQty(item.qty, item.unit)}`}
                        hint={
                          isElsewhere
                            ? `Sudah tertaut ke ${item.purchase_order_no}`
                            : target
                              ? remainingOf(target, item)
                              : "Tidak ada di surat ini"
                        }
                      />
                    </li>
                  ))}
                </ul>
              )}
            </QueryView>
          </>
        )}
      </QueryView>
    </FormModal>
  );
}
