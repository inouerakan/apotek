import React, { useState } from "react";
import { Plus } from "lucide-react";
import { useForm, useQuery } from "../../hooks/useApp";
import { createCategory, createMedicine, createUnit, listCategories, listUnits, updateMedicine } from "../../services";
import { fromQtyInput, toQtyInput } from "../../utils/format";
import { ORDER_TYPES } from "../../utils/labels";
import { notify } from "../../utils/notify";
import { FormModal } from "../common";
import { Button, PillInput, QtyInput, SelectInput } from "../ui";

/** Pilihan dari master beserta tombol untuk menambah yang belum ada. */
function SelectWithAdd({ addLabel, onAdd, ...props }) {
  return (
    <div className="flex items-start gap-2">
      <SelectInput {...props} className="flex-1 min-w-0" />
      <Button variant="icon-soft" write aria-label={addLabel} onClick={onAdd} className="mt-[22px] md:w-11 md:h-11">
        <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
      </Button>
    </div>
  );
}

function AddCategoryModal({ onClose, onSaved }) {
  const form = useForm({ name: "" });
  const save = async () => {
    const result = await form.submit(({ name }) => createCategory(name));
    if (result?.ok) onSaved(result.data);
  };
  return (
    <FormModal open onClose={onClose} title="Kategori baru" onSubmit={save} pending={form.pending} error={form.error} maxWidth="max-w-sm" overlayClassName="z-[60]">
      <PillInput label="Nama kategori" required maxLength={80} autoFocus {...form.field("name")} />
    </FormModal>
  );
}

function AddUnitModal({ onClose, onSaved }) {
  const form = useForm({ code: "", name: "", precisionScale: "0" });
  const save = async () => {
    const result = await form.submit((values) => createUnit({ ...values, precisionScale: Number(values.precisionScale) }));
    if (result?.ok) onSaved(result.data);
  };
  return (
    <FormModal open onClose={onClose} title="Satuan baru" onSubmit={save} pending={form.pending} error={form.error} maxWidth="max-w-sm" overlayClassName="z-[60]">
      <PillInput label="Singkatan" helper="Tampil di struk dan resep, misalnya Tab atau mL." required maxLength={12} autoFocus {...form.field("code")} />
      <PillInput label="Nama satuan" required maxLength={60} {...form.field("name")} />
      <SelectInput
        label="Boleh pecahan?"
        options={[
          { value: "0", label: "Tidak, selalu bulat" },
          { value: "1", label: "Ya, 1 desimal" },
          { value: "2", label: "Ya, 2 desimal" },
          { value: "3", label: "Ya, 3 desimal" },
        ]}
        {...form.field("precisionScale")}
      />
    </FormModal>
  );
}

/** Obat baru atau ubah master obat. Harga dan stok punya layar sendiri. */
export function MedicineFormModal({ medicine = null, onClose, onSaved }) {
  const categories = useQuery(listCategories);
  const units = useQuery(listUnits);
  const [adding, setAdding] = useState("");
  const form = useForm({
    name: medicine?.name ?? "",
    strength: medicine?.strength ?? "",
    genericName: medicine?.generic_name ?? "",
    brandName: medicine?.brand_name ?? "",
    dosageForm: medicine?.dosage_form ?? "",
    categoryId: medicine?.category_id ?? "",
    baseUnitId: medicine?.unit_id ?? "",
    sku: medicine?.sku ?? "",
    barcode: medicine?.barcode ?? "",
    minStock: toQtyInput(medicine?.min_stock ?? 0),
    purchaseOrderType: medicine?.purchase_order_type ?? "",
  });

  async function save() {
    const result = await form.submit((values) => {
      const body = {
        ...values,
        categoryId: values.categoryId || null,
        minStock: fromQtyInput(values.minStock || "0", 3),
        purchaseOrderType: values.purchaseOrderType,
      };
      return medicine ? updateMedicine(medicine.id, body) : createMedicine(body);
    });
    if (!result?.ok) return;
    notify(medicine ? `Data ${result.data.name} diperbarui.` : `${result.data.name} ditambahkan. Atur harga dan stoknya berikutnya.`);
    onSaved(result.data);
    onClose();
  }

  const added = (name, query) => async (item) => {
    setAdding("");
    await query.reload();
    form.set(name, item.id);
  };

  return (
    <>
      <FormModal
        open
        onClose={onClose}
        title={medicine ? "Ubah data obat" : "Obat baru"}
        onSubmit={save}
        pending={form.pending}
        error={form.error}
        maxWidth="max-w-2xl"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <PillInput label="Nama obat" required maxLength={160} autoFocus {...form.field("name")} />
          <PillInput label="Dosis / Kadar" placeholder="500 mg" maxLength={60} {...form.field("strength")} />
          <PillInput label="Merek" maxLength={160} {...form.field("brandName")} />
          <SelectWithAdd
            label="Kategori"
            addLabel="Tambah kategori"
            onAdd={() => setAdding("category")}
            options={[
              { value: "", label: "Tanpa kategori" },
              ...(categories.data ?? []).filter((item) => item.is_active || item.id === medicine?.category_id).map((item) => ({ value: item.id, label: item.name })),
            ]}
            {...form.field("categoryId")}
          />
          <SelectWithAdd
            label="Satuan stok"
            addLabel="Tambah satuan"
            onAdd={() => setAdding("unit")}
            required
            placeholder="Pilih satuan"
            helper={medicine ? "Tidak bisa diganti setelah dipakai transaksi." : "Satuan terkecil yang dijual atau diserahkan."}
            options={(units.data ?? []).map((unit) => ({ value: unit.id, label: `${unit.name} (${unit.code})` }))}
            {...form.field("baseUnitId")}
          />
          <QtyInput label="Batas stok menipis" {...form.field("minStock")} onChange={(minStock) => form.set("minStock", minStock)} />
          <SelectInput
            label="Golongan surat pesanan"
            required
            placeholder="Pilih golongan"
            helper="Ditetapkan apoteker menurut kemasan atau izin edarnya, bukan dari namanya."
            options={Object.entries(ORDER_TYPES).map(([value, label]) => ({ value, label }))}
            {...form.field("purchaseOrderType")}
          />
          {!["", "REGULAR"].includes(form.values.purchaseOrderType) && (
            <>
              <PillInput label="Zat aktif" helper="Dicetak di surat pesanan golongan ini." maxLength={160} {...form.field("genericName")} />
              <PillInput label="Bentuk sediaan" placeholder="Tablet, sirup, salep" maxLength={60} {...form.field("dosageForm")} />
            </>
          )}
          <PillInput label="SKU" helper="Boleh kosong." maxLength={40} inputClassName="font-mono" {...form.field("sku")} />
        </div>
      </FormModal>
      {adding === "category" && <AddCategoryModal onClose={() => setAdding("")} onSaved={added("categoryId", categories)} />}
      {adding === "unit" && <AddUnitModal onClose={() => setAdding("")} onSaved={added("baseUnitId", units)} />}
    </>
  );
}
