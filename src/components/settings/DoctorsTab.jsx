import React, { useCallback, useState } from "react";
import { Plus, Stethoscope } from "lucide-react";
import { useCan, useDebounced, useForm, useQuery } from "../../hooks/useApp";
import { createDoctor, listDoctors, listUsers, updateDoctor } from "../../services";
import { notify } from "../../utils/notify";
import { DataList, EmptyState, FormModal } from "../common";
import { Button, PillInput, SearchInput, SelectInput, StatusBadge } from "../ui";

const loadAccounts = () => listUsers({ active: true, pageSize: 100 });

export function DoctorsTab() {
  const canManage = useCan()("doctors.manage");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const term = useDebounced(search.trim());
  const load = useCallback(() => listDoctors({ search: term, page }), [term, page]);
  const doctors = useQuery(load);

  const columns = [
    { key: "name", header: "Nama", mobile: "title", render: (row) => <span className="font-semibold">{row.name}</span> },
    { key: "license", header: "Nomor SIP", render: (row) => <span className="font-mono text-[12.5px]">{row.license_no || "-"}</span> },
    { key: "phone", header: "Telepon", render: (row) => <span className="font-mono text-[12.5px]">{row.phone || "-"}</span> },
    { key: "account", header: "Akun masuk", render: (row) => row.username ?? "Tidak ada" },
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
          aria-label="Cari dokter"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          placeholder="Cari nama atau nomor SIP"
          className="w-full md:w-[300px]"
          inputClassName="bg-white"
        />
        {canManage && (
          <Button write className="md:ml-auto w-full sm:w-auto" onClick={() => setEditing({})}>
            <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
            Dokter baru
          </Button>
        )}
      </div>
      <DataList
        query={doctors}
        columns={columns}
        onRowClick={canManage ? setEditing : undefined}
        onPage={setPage}
        empty={
          <EmptyState icon={Stethoscope} title="Tidak ada dokter yang cocok">
            Dokter harus terdaftar sebelum resepnya bisa dicatat.
          </EmptyState>
        }
      />
      {editing && <DoctorFormModal doctor={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={doctors.reload} />}
    </div>
  );
}

function DoctorFormModal({ doctor, onClose, onSaved }) {
  const allow = useCan();
  const canLink = allow("roles.manage") && allow("users.read");
  const accounts = useQuery(canLink ? loadAccounts : null);
  const form = useForm({
    name: doctor?.name ?? "",
    licenseNo: doctor?.license_no ?? "",
    phone: doctor?.phone ?? "",
    userId: doctor?.user_id ?? "",
    isActive: String(doctor?.is_active ?? true),
  });
  // Satu akun hanya untuk satu dokter.
  const available = (accounts.data ?? []).filter((user) => user.roles.includes("DOCTOR") && (!user.doctor_id || user.doctor_id === doctor?.id));

  async function save() {
    const result = await form.submit(({ userId, isActive, ...values }) => {
      const link = canLink && accounts.data ? { userId: userId || null } : {};
      return doctor ? updateDoctor(doctor.id, { ...values, ...link, isActive: isActive === "true" }) : createDoctor({ ...values, ...link });
    });
    if (!result?.ok) return;
    notify(doctor ? `Data ${result.data.name} diperbarui.` : `${result.data.name} ditambahkan.`);
    onSaved();
    onClose();
  }

  return (
    <FormModal open onClose={onClose} title={doctor ? "Ubah dokter" : "Dokter baru"} onSubmit={save} pending={form.pending} error={form.error}>
      <PillInput label="Nama beserta gelar" placeholder="dr. Nama Dokter" required maxLength={120} autoFocus {...form.field("name")} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <PillInput label="Nomor SIP" maxLength={60} inputClassName="font-mono" {...form.field("licenseNo")} />
        <PillInput label="Telepon" type="tel" maxLength={30} {...form.field("phone")} />
      </div>
      {canLink && (
        <SelectInput
          label="Akun masuk"
          helper="Akun ber-role Dokter. Pemiliknya hanya melihat resep dokter ini."
          options={[{ value: "", label: "Tidak punya akun" }, ...available.map((user) => ({ value: user.id, label: `${user.display_name} (${user.username})` }))]}
          {...form.field("userId")}
        />
      )}
      {doctor && (
        <SelectInput
          label="Status"
          helper="Dokter nonaktif tidak bisa dipilih di resep baru. Resep lamanya tetap ada."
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
