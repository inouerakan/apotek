import React, { useCallback, useState } from "react";
import { KeyRound, Plus, UserRoundCheck, UserRoundX, Users } from "lucide-react";
import { useCan, useDebounced, useForm, useQuery, useSession } from "../../hooks/useApp";
import { createUser, deactivateUser, listUsers, resetUserPassword, setUserRoles, updateUser } from "../../services";
import { formatTimestampWIB } from "../../utils/dates";
import { ROLES, roleNames } from "../../utils/labels";
import { notify, notifyResult } from "../../utils/notify";
import { ConfirmDialog, DataList, EmptyState, FormModal, SecretDialog } from "../common";
import { Button, Checkbox, PillInput, SearchInput, StatusBadge } from "../ui";

export function UsersTab() {
  const allow = useCan();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null);
  const term = useDebounced(search.trim());
  const load = useCallback(() => listUsers({ search: term, page }), [term, page]);
  const users = useQuery(load);
  const canEdit = allow("users.update");
  const close = () => setDialog(null);

  const columns = [
    {
      key: "name",
      header: "Nama",
      mobile: "title",
      render: (row) => (
        <span className="block">
          <span className="block font-semibold">{row.display_name}</span>
          <span className="block font-mono text-[12px] text-[#5C5C60]">{row.username}</span>
        </span>
      ),
    },
    { key: "roles", header: "Role", render: (row) => roleNames(row.roles) || "Belum ada" },
    {
      key: "login",
      header: "Terakhir masuk",
      render: (row) => <span className="font-mono text-[12.5px]">{row.last_login_at ? formatTimestampWIB(row.last_login_at) : "Belum pernah"}</span>,
    },
    {
      key: "status",
      header: "Status",
      mobile: "side",
      render: (row) =>
        row.is_active ? (
          <StatusBadge tone={row.must_change_password ? "warning" : "success"}>{row.must_change_password ? "Kata sandi sementara" : "Aktif"}</StatusBadge>
        ) : (
          <StatusBadge tone="muted">Nonaktif</StatusBadge>
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <SearchInput
          data-page-search
          aria-label="Cari pengguna"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          placeholder="Cari nama atau username"
          className="w-full md:w-[300px]"
          inputClassName="bg-white"
        />
        {allow("users.create") && (
          <Button write className="md:ml-auto w-full sm:w-auto" onClick={() => setDialog({ type: "form", user: null })}>
            <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
            Pengguna baru
          </Button>
        )}
      </div>
      <DataList
        query={users}
        columns={columns}
        onRowClick={canEdit ? (user) => setDialog({ type: "form", user }) : undefined}
        onPage={setPage}
        empty={<EmptyState icon={Users} title="Tidak ada pengguna yang cocok" />}
      />

      {dialog?.type === "form" && (
        <UserFormModal
          user={dialog.user}
          onClose={close}
          onSaved={users.reload}
          onCreated={(user) => setDialog({ type: "secret", secret: { username: user.username, password: user.temporary_password } })}
          onReset={() => setDialog({ type: "reset", user: dialog.user })}
          onDeactivate={() => setDialog({ type: "deactivate", user: dialog.user })}
        />
      )}
      <ConfirmDialog
        open={dialog?.type === "reset"}
        onClose={close}
        title="Buat kata sandi sementara"
        confirmLabel="Buat kata sandi"
        action={() => resetUserPassword(dialog.user.id)}
        onDone={({ temporary_password }) => {
          setDialog({ type: "secret", secret: { username: dialog.user.username, password: temporary_password } });
          users.reload();
        }}
      >
        {dialog?.user?.display_name} langsung keluar dari semua perangkat dan harus masuk dengan kata sandi sementara yang baru.
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog?.type === "deactivate"}
        onClose={close}
        title="Nonaktifkan pengguna"
        confirmLabel="Nonaktifkan"
        danger
        action={() => deactivateUser(dialog.user.id)}
        onDone={(user) => {
          notify(`${user.display_name} dinonaktifkan.`, "info");
          users.reload();
        }}
      >
        {dialog?.user?.display_name} langsung keluar dari semua perangkat dan tidak bisa masuk lagi. Transaksi dan resep yang pernah dicatatnya
        tetap ada, dan akunnya bisa diaktifkan kembali.
      </ConfirmDialog>
      <SecretDialog secret={dialog?.type === "secret" ? dialog.secret : null} onClose={close} />
    </div>
  );
}

const sameRoles = (left, right) => left.length === right.length && left.every((role) => right.includes(role));

function UserFormModal({ user, onClose, onSaved, onCreated, onReset, onDeactivate }) {
  const allow = useCan();
  const { user: me } = useSession();
  const canSetRoles = allow("roles.manage");
  const isSelf = user?.id === me.id;
  const form = useForm({
    username: "",
    displayName: user?.display_name ?? "",
    email: user?.email ?? "",
    roles: user?.roles ?? [],
  });
  const { roles } = form.values;

  async function save() {
    const result = await form.submit(async (values) => {
      if (!user) return createUser(values);
      const updated = await updateUser(user.id, { displayName: values.displayName, email: values.email });
      return updated.ok && canSetRoles && !sameRoles(roles, user.roles) ? setUserRoles(user.id, roles) : updated;
    });
    if (!result?.ok) return;
    onSaved();
    if (!user) return onCreated(result.data);
    notify(`Data ${result.data.display_name} diperbarui.`);
    onClose();
  }

  return (
    <FormModal
      open
      onClose={onClose}
      title={user ? "Ubah pengguna" : "Pengguna baru"}
      subtitle={user?.username}
      submitLabel={user ? "Simpan" : "Buat akun"}
      onSubmit={save}
      pending={form.pending}
      error={form.error}
    >
      {!user && (
        <PillInput
          label="Username"
          helper="Dipakai untuk masuk dan tidak bisa diganti. Huruf, angka, titik, atau strip, paling sedikit 3 karakter."
          required
          minLength={3}
          maxLength={40}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck="false"
          autoFocus
          inputClassName="font-mono"
          {...form.field("username")}
        />
      )}
      <PillInput label="Nama lengkap" helper="Tercetak di struk." required maxLength={120} {...form.field("displayName")} />
      <PillInput label="Email (boleh kosong)" type="email" maxLength={160} autoComplete="off" {...form.field("email")} />
      {canSetRoles && (
        <fieldset>
          <legend className="text-[13px] font-medium px-0.5 mb-1">Role</legend>
          {Object.entries(ROLES).map(([code, label]) => (
            <Checkbox
              key={code}
              label={label}
              checked={roles.includes(code)}
              onChange={(event) => form.set("roles", event.target.checked ? [...roles, code] : roles.filter((role) => role !== code))}
            />
          ))}
          {roles.includes("DOCTOR") && (
            <p className="text-[12.5px] text-[#5C5C60]">Hubungkan akun ini ke data dokternya di tab Dokter supaya resepnya terlihat.</p>
          )}
        </fieldset>
      )}
      {user && !isSelf && (
        <div className="flex flex-wrap gap-2 pt-2 border-t border-[#EFEFEF]">
          <Button variant="soft" size="sm" write onClick={onReset}>
            <KeyRound className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
            Kata sandi sementara
          </Button>
          {allow("users.deactivate") &&
            (user.is_active ? (
              <Button variant="danger" size="sm" write onClick={onDeactivate}>
                <UserRoundX className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
                Nonaktifkan
              </Button>
            ) : (
              <Button
                variant="soft"
                size="sm"
                write
                onClick={async () => {
                  if (!notifyResult(await updateUser(user.id, { isActive: true }), `${user.display_name} diaktifkan kembali.`)) return;
                  onSaved();
                  onClose();
                }}
              >
                <UserRoundCheck className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
                Aktifkan kembali
              </Button>
            ))}
        </div>
      )}
    </FormModal>
  );
}
