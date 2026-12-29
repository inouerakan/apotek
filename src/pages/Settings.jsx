import React from "react";
import { PageHeader } from "../components/common";
import { AccessTab } from "../components/settings/AccessTab";
import { AccountTab } from "../components/settings/AccountTab";
import { AuditTab } from "../components/settings/AuditTab";
import { BackupTab } from "../components/settings/BackupTab";
import { DoctorsTab } from "../components/settings/DoctorsTab";
import { PharmacyTab } from "../components/settings/PharmacyTab";
import { UsersTab } from "../components/settings/UsersTab";
import { SegmentedControl } from "../components/ui";
import { useCan } from "../hooks/useApp";
import { navigate } from "../utils/router";

const TABS = [
  { value: "akun", label: "Akun", View: AccountTab },
  { value: "apotek", label: "Apotek", View: PharmacyTab },
  { value: "dokter", label: "Dokter", permission: "doctors.read", View: DoctorsTab },
  { value: "pengguna", label: "Pengguna", permission: "users.read", View: UsersTab },
  { value: "akses", label: "Hak akses", permission: "roles.manage", View: AccessTab },
  { value: "backup", label: "Backup", permission: "backup.read", View: BackupTab },
  { value: "audit", label: "Jejak audit", permission: "audit.read", View: AuditTab },
];

/** #/pengaturan/<tab> */
export function Settings({ params }) {
  const allow = useCan();
  const tabs = TABS.filter(({ permission }) => !permission || allow(permission));
  const { View, value } = tabs.find((tab) => tab.value === params[0]) ?? tabs[0];
  return (
    <div className="space-y-5">
      <PageHeader title="Pengaturan" />
      <SegmentedControl
        label="Bagian pengaturan"
        value={value}
        onChange={(next) => navigate(`pengaturan/${next}`)}
        options={tabs}
        onCanvas
      />
      <View />
    </div>
  );
}
