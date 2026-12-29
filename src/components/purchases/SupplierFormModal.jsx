import React from "react";
import { useForm } from "../../hooks/useApp";
import { createSupplier, updateSupplier } from "../../services";
import { notify } from "../../utils/notify";
import { FormModal } from "../common";
import { PillInput, SelectInput, Textarea } from "../ui";

export function SupplierFormModal({ supplier = null, initialName = "", onClose, onSaved }) {
  const form = useForm({
    name: supplier?.name ?? initialName,
    phone: supplier?.phone ?? "",
    email: supplier?.email ?? "",
    taxId: supplier?.tax_id ?? "",
    address: supplier?.address ?? "",
    isActive: String(supplier?.is_active ?? true),
  });

  async function save() {
    const result = await form.submit(({ isActive, ...values }) =>
      supplier ? updateSupplier(supplier.id, { ...values, isActive: isActive === "true" }) : createSupplier(values)
    );
    if (!result?.ok) return;
    notify(supplier ? `Data ${result.data.name} diperbarui.` : `Supplier ${result.data.name} ditambahkan.`);
    onSaved(result.data);
    onClose();
  }

  return (
    <FormModal open onClose={onClose} title={supplier ? "Ubah supplier" : "Supplier baru"} onSubmit={save} pending={form.pending} error={form.error}>
      <PillInput label="Nama supplier" required maxLength={160} autoFocus {...form.field("name")} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <PillInput label="Telepon" type="tel" maxLength={30} {...form.field("phone")} />
        <PillInput label="Email" type="email" maxLength={160} {...form.field("email")} />
      </div>
      <PillInput label="NPWP" maxLength={40} inputClassName="font-mono" {...form.field("taxId")} />
      <Textarea label="Alamat" maxLength={300} textareaClassName="min-h-[72px]" {...form.field("address")} />
      {supplier && (
        <SelectInput
          label="Status"
          helper="Supplier nonaktif tidak bisa dipilih di faktur baru."
          options={[
            { value: "true", label: "Aktif" },
            { value: "false", label: "Nonaktif" },
          ]}
          {...form.field("isActive")}
        />
      )}
    </FormModal>
  );
}
