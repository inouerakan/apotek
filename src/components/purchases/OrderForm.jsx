import React, { useCallback, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useCan, useForm, useTransaction } from "../../hooks/useApp";
import { createPurchaseOrder, listMedicines, updatePurchaseOrder } from "../../services";
import { getWibTodayISO } from "../../utils/dates";
import { formatQty, fromQtyInput, toQtyInput } from "../../utils/format";
import { ORDER_TYPES } from "../../utils/labels";
import { notify } from "../../utils/notify";
import { FormError, MedicinePicker, Notice, SupplierPicker } from "../common";
import { Button, Card, DateField, PillInput, QtyInput, SelectInput } from "../ui";
import { SupplierFormModal } from "./SupplierFormModal";
import { useMedicineUnits } from "./useMedicineUnits";

let nextKey = 0;
const emptyLine = () => ({ key: ++nextKey, medicine: null, unitId: "", quantity: "", notes: "" });
const lineOf = (item) => ({
  key: ++nextKey,
  medicine: { id: item.medicine_id, name: item.medicine_name },
  unitId: item.unit_id,
  quantity: toQtyInput(item.qty),
  notes: item.notes ?? "",
});

/** Surat baru (`order` null) atau surat yang belum diajukan. `source`: DIGITAL disusun di sini, MANUAL disalin dari kertas. */
export function OrderForm({ order = null, source, onCancel, onSaved }) {
  const allow = useCan();
  const isManual = source === "MANUAL";
  const [addingSupplier, setAddingSupplier] = useState(null);
  const creation = useTransaction(`purchase-order:${source}`, createPurchaseOrder);
  const form = useForm({
    orderType: order?.order_type ?? "REGULAR",
    orderNo: order?.order_no ?? "",
    supplier: order ? { id: order.supplier_id, name: order.supplier_name } : null,
    orderDate: order?.order_date ?? getWibTodayISO(),
    notes: order?.notes ?? "",
    lines: order ? order.items.map(lineOf) : [emptyLine()],
  });
  const { orderType, supplier, lines } = form.values;
  const hasMedicine = lines.some((line) => line.medicine);
  const setLine = (key, patch) =>
    form.setValues((current) => ({ ...current, lines: current.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)) }));

  async function save() {
    const result = await form.submit((values) => {
      // Permintaan yang jawabannya belum pasti dikirim ulang apa adanya; isian di layar sedang terkunci.
      if (creation.uncertain) return creation.submit();
      const body = {
        ...(isManual ? { orderNo: values.orderNo } : {}),
        supplierId: values.supplier.id,
        orderDate: values.orderDate,
        notes: values.notes,
        items: values.lines.map((line) => ({
          medicineId: line.medicine.id,
          unitId: line.unitId || null,
          quantity: line.quantity.replace(",", "."),
          notes: line.notes,
        })),
      };
      return order
        ? updatePurchaseOrder(order.id, { ...body, expectedVersion: order.version })
        : creation.submit({ source, orderType: values.orderType, ...body });
    });
    if (!result?.ok) return;
    notify(`Surat ${result.data.order_no} disimpan. Stok tidak berubah.`);
    onSaved(result.data);
  }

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
        {creation.uncertain && !form.error && (
          <Notice tone="warning">
            Surat yang terakhir disimpan belum mendapat jawaban server. Tekan “Coba lagi” untuk memastikannya; surat tidak akan tercatat dua kali.
          </Notice>
        )}
        <fieldset disabled={creation.uncertain} className="space-y-4 min-w-0">
          <Card className="p-5 lg:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <SelectInput
              label="Jenis surat"
              disabled={Boolean(order) || hasMedicine}
              helper={hasMedicine && !order ? "Kosongkan daftar obat untuk mengganti jenisnya." : "Satu surat hanya memuat obat segolongan."}
              options={Object.entries(ORDER_TYPES).map(([value, label]) => ({ value, label }))}
              {...form.field("orderType")}
            />
            {isManual && (
              <PillInput
                label="Nomor surat"
                required
                maxLength={60}
                helper="Salin persis dari surat aslinya."
                inputClassName="font-mono"
                {...form.field("orderNo")}
              />
            )}
            <SupplierPicker
              label="PBF tujuan"
              requireSelection
              value={supplier}
              onSelect={(value) => form.set("supplier", value)}
              className={isManual ? undefined : "lg:col-span-2"}
              footer={
                allow("suppliers.manage")
                  ? ({ text, close }) => (
                      <Button
                        variant="ghost"
                        size="sm"
                        write
                        className="w-full justify-start"
                        onClick={() => {
                          close();
                          setAddingSupplier(text);
                        }}
                      >
                        <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                        {text ? `Tambah supplier "${text}"` : "Tambah supplier baru"}
                      </Button>
                    )
                  : undefined
              }
            />
            <DateField
              label="Tanggal surat"
              required
              align="right"
              max={getWibTodayISO()}
              value={form.values.orderDate}
              onChange={(value) => form.set("orderDate", value)}
              error={form.field("orderDate").error}
            />
          </Card>

          <ol className="space-y-3" aria-label="Obat yang dipesan">
            {lines.map((line, index) => (
              <OrderLine
                key={line.key}
                line={line}
                number={index + 1}
                orderType={orderType}
                errorOf={(name) => form.error?.details?.fields?.[`items.${index}.${name}`]}
                onChange={(patch) => setLine(line.key, patch)}
                onRemove={lines.length > 1 ? () => form.set("lines", lines.filter((item) => item !== line)) : null}
              />
            ))}
          </ol>
          <Button variant="secondary" onClick={() => form.set("lines", [...lines, emptyLine()])}>
            <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
            Tambah obat
          </Button>

          <Card className="p-5 lg:p-6">
            <PillInput label="Catatan" helper={isManual ? undefined : "Ikut tercetak di surat."} maxLength={500} {...form.field("notes")} />
          </Card>
        </fieldset>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={form.pending}>
            Batal
          </Button>
          <Button type="submit" write loading={form.pending}>
            {creation.uncertain ? "Coba lagi" : isManual ? "Simpan catatan" : "Simpan draf"}
          </Button>
        </div>
      </form>
      {addingSupplier !== null && (
        <SupplierFormModal initialName={addingSupplier} onClose={() => setAddingSupplier(null)} onSaved={(value) => form.set("supplier", value)} />
      )}
    </>
  );
}

function OrderLine({ line, number, orderType, errorOf, onChange, onRemove }) {
  const { medicine } = line;
  const { detail, units, unit } = useMedicineUnits(medicine?.id, line.unitId);
  const search = useCallback((text) => listMedicines({ search: text, orderType, pageSize: 12 }), [orderType]);
  const baseQty = unit ? Number(((fromQtyInput(line.quantity || "0", 3) ?? 0) * unit.to_base_factor).toFixed(3)) : 0;
  const identity = detail && [detail.generic_name, detail.dosage_form, detail.strength].filter(Boolean).join(" · ");
  const isIncomplete = orderType !== "REGULAR" && detail && !(detail.generic_name && detail.dosage_form && detail.strength);

  return (
    <li>
      <Card className="p-4 lg:p-5 space-y-3">
        <div className="flex items-end gap-2">
          <MedicinePicker
            label={`Obat ${number}`}
            value={medicine}
            onSelect={(value) => onChange({ medicine: value, unitId: "" })}
            search={search}
            emptyText={`Tidak ada obat golongan ${ORDER_TYPES[orderType]} yang cocok. Golongannya ditetapkan apoteker di data obat.`}
            requireSelection
            className="flex-1 min-w-0"
          />
          {onRemove && (
            <Button variant="icon-soft" className="md:w-11 md:h-11" aria-label={`Hapus obat ${number}`} onClick={onRemove}>
              <Trash2 className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
            </Button>
          )}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <QtyInput label="Jumlah" required value={line.quantity} onChange={(value) => onChange({ quantity: value })} error={errorOf("quantity")} />
          <SelectInput
            label="Satuan"
            disabled={units.length === 0}
            value={unit?.unit_id ?? ""}
            onChange={(event) => onChange({ unitId: event.target.value })}
            options={units.map((item) => ({ value: item.unit_id, label: item.unit }))}
          />
          <PillInput
            label="Keterangan"
            maxLength={200}
            value={line.notes}
            onChange={(event) => onChange({ notes: event.target.value })}
            error={errorOf("notes")}
            className="col-span-2"
          />
        </div>
        {detail && (
          <p className="text-[13px] text-[#5C5C60]">
            {identity && <span className="block">{identity}</span>}
            {baseQty > 0 && unit.to_base_factor > 1 && (
              <>
                Sama dengan <span className="font-mono text-[#141416]">{formatQty(baseQty, detail.unit)}</span>
              </>
            )}
          </p>
        )}
        {isIncomplete && (
          <Notice tone="warning">Nama generik, bentuk sediaan, atau kekuatannya belum diisi di data obat. Surat ini belum bisa diajukan sampai lengkap.</Notice>
        )}
      </Card>
    </li>
  );
}
