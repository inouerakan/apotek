import React from "react";
import { Pill, Stethoscope, Truck, User } from "lucide-react";
import { listDoctors, listMedicines, listPatients, listSuppliers } from "../../services";
import { formatDateWIB } from "../../utils/dates";
import { cn, formatQty, formatRupiah } from "../../utils/format";
import { Combobox } from "../ui";

const LIMIT = 12;
const searchMedicines = (search) => listMedicines({ search, pageSize: LIMIT });
const searchPatients = (search) => listPatients({ search, pageSize: LIMIT, archived: "false" });
const searchDoctors = (search) => listDoctors({ search, pageSize: LIMIT, active: "true" });
const searchSuppliers = (search) => listSuppliers({ search, pageSize: LIMIT, active: "true" });

const squash = (text) => text.replace(/\s+/g, "").toLowerCase();

/** Nama obat beserta kekuatannya, sama dengan yang tertulis di resep dan struk. */
export const medicineLabel = ({ name, strength }) =>
  strength && !squash(name).includes(squash(strength)) ? `${name} ${strength}` : name;

const isExactMedicine = (medicine, text) =>
  [medicine.barcode, medicine.sku].some((code) => code && code.toLowerCase() === text.toLowerCase());

/** Baris saran: nama di kiri, stok dan harga (bila boleh dilihat) di kanan. */
export function MedicineOption(medicine) {
  const price = "selling_price" in medicine ? medicine.selling_price : undefined;
  return (
    <span className="flex items-baseline justify-between gap-3">
      <span className="min-w-0">
        <span className="font-medium break-words">{medicineLabel(medicine)}</span>
        {medicine.generic_name && <span className="block text-[12px] text-[#5C5C60]">{medicine.generic_name}</span>}
      </span>
      <span className="shrink-0 text-right font-mono text-[12px] tabular-nums">
        {price !== undefined && <span className="block">{price === null ? "Belum ada harga" : formatRupiah(price)}</span>}
        <span className={cn("block", medicine.stock_qty > 0 ? "text-[#5C5C60]" : "text-[#B91C1C]")}>
          {medicine.stock_qty > 0 ? formatQty(medicine.stock_qty, medicine.unit) : "Habis"}
        </span>
      </span>
    </span>
  );
}

export const MedicinePicker = (props) => (
  <Combobox
    icon={Pill}
    placeholder="Cari nama, SKU, atau pindai barcode"
    search={searchMedicines}
    getLabel={medicineLabel}
    renderOption={MedicineOption}
    isExact={isExactMedicine}
    emptyText="Obat tidak ditemukan."
    {...props}
  />
);

export const PatientPicker = (props) => (
  <Combobox
    icon={User}
    placeholder="Cari No. RM, nama, atau HP"
    search={searchPatients}
    getLabel={(patient) => `${patient.name} · ${patient.medical_record_no}`}
    renderOption={(patient) => (
      <span>
        <span className="font-medium">{patient.name}</span>
        <span className="block font-mono text-[12px] text-[#5C5C60]">
          {patient.medical_record_no} · lahir {formatDateWIB(patient.birth_date)}
        </span>
      </span>
    )}
    isExact={(patient, text) => patient.medical_record_no.toLowerCase() === text.toLowerCase()}
    emptyText="Pasien tidak ditemukan."
    {...props}
  />
);

export const DoctorPicker = (props) => (
  <Combobox icon={Stethoscope} placeholder="Cari nama dokter" search={searchDoctors} emptyText="Dokter tidak ditemukan." {...props} />
);

export const SupplierPicker = (props) => (
  <Combobox icon={Truck} placeholder="Cari nama supplier" search={searchSuppliers} emptyText="Supplier tidak ditemukan." {...props} />
);
