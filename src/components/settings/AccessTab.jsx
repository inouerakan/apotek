import React, { useMemo, useState } from "react";
import { useForm, useQuery } from "../../hooks/useApp";
import { listPermissions, listRoles, setRolePermissions } from "../../services";
import { formatNumber } from "../../utils/format";
import { ROLES } from "../../utils/labels";
import { notify } from "../../utils/notify";
import { FormError, Notice, QueryView } from "../common";
import { Button, Card, Checkbox, SegmentedControl } from "../ui";

const GROUPS = {
  dashboard: "Ringkasan",
  patients: "Pasien",
  doctors: "Dokter",
  prescriptions: "Resep",
  consultation_fee: "Biaya konsultasi",
  dispensing: "Penyerahan obat",
  sales: "Penjualan",
  medicines: "Obat",
  pricing: "Harga",
  inventory: "Stok",
  suppliers: "Supplier",
  purchases: "Pembelian",
  reports: "Laporan",
  users: "Pengguna",
  roles: "Hak akses",
  settings: "Pengaturan",
  backup: "Backup",
  audit: "Jejak audit",
};

export function AccessTab() {
  const roles = useQuery(listRoles);
  const permissions = useQuery(listPermissions);
  const [selected, setSelected] = useState("PHARMACIST");
  return (
    <div className="space-y-4">
      <SegmentedControl
        label="Role"
        onCanvas
        value={selected}
        onChange={setSelected}
        options={Object.entries(ROLES).map(([value, label]) => ({ value, label }))}
      />
      <Card>
        {selected === "ADMIN" ? (
          <Notice>Admin selalu memegang semua hak akses. Isinya tidak bisa dikurangi supaya apotek tidak pernah terkunci dari pengaturannya sendiri.</Notice>
        ) : (
          <QueryView query={roles}>
            {(rows) => (
              <QueryView query={permissions}>
                {(catalogue) => (
                  <RoleForm key={selected} role={rows.find((role) => role.code === selected)} catalogue={catalogue} onSaved={roles.reload} />
                )}
              </QueryView>
            )}
          </QueryView>
        )}
      </Card>
    </div>
  );
}

function RoleForm({ role, catalogue, onSaved }) {
  const form = useForm({ permissions: role.permissions });
  const { permissions } = form.values;
  const groups = useMemo(() => Object.entries(GROUPS).map(([group, label]) => ({ label, items: catalogue.filter((item) => item.group === group) })), [catalogue]);
  const changes =
    permissions.filter((code) => !role.permissions.includes(code)).length + role.permissions.filter((code) => !permissions.includes(code)).length;

  async function save(event) {
    event.preventDefault();
    const result = await form.submit((values) => setRolePermissions(role.code, values.permissions));
    if (!result?.ok) return;
    notify(`Hak akses ${ROLES[role.code]} disimpan. Berlaku pada permintaan berikutnya, tanpa masuk ulang.`);
    onSaved();
  }

  return (
    <form onSubmit={save} className="space-y-5">
      <p className="text-[13px] text-[#5C5C60]">
        Dipakai {formatNumber(role.user_count)} pengguna. Pengguna dengan lebih dari satu role mendapat gabungan haknya.
      </p>
      <div className="columns-1 md:columns-2 xl:columns-3 gap-8">
        {groups.map(({ label, items }) => (
          <fieldset key={label} className="break-inside-avoid mb-5">
            <legend className="text-[13px] font-semibold mb-0.5">{label}</legend>
            {items.map(({ code, description }) => (
              <Checkbox
                key={code}
                label={description}
                checked={permissions.includes(code)}
                onChange={(event) => form.set("permissions", event.target.checked ? [...permissions, code] : permissions.filter((item) => item !== code))}
              />
            ))}
          </fieldset>
        ))}
      </div>
      <FormError error={form.error} />
      <div className="flex flex-wrap items-center gap-3 border-t border-[#EFEFEF] pt-4">
        <Button type="submit" write loading={form.pending} disabled={changes === 0}>
          Simpan hak akses
        </Button>
        {changes > 0 && (
          <>
            <Button variant="ghost" disabled={form.pending} onClick={() => form.set("permissions", role.permissions)}>
              Kembalikan
            </Button>
            <span className="text-[12.5px] text-[#A85010]" role="status">
              {changes} perubahan belum disimpan
            </span>
          </>
        )}
      </div>
    </form>
  );
}
