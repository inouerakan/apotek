import React, { useState } from "react";
import { LogOut } from "lucide-react";
import { useSession } from "../../hooks/useApp";
import { ChangePasswordForm } from "../../pages/Login";
import { signOutEverywhere } from "../../services";
import { roleNames } from "../../utils/labels";
import { notify } from "../../utils/notify";
import { ConfirmDialog, Facts, Section } from "../common";
import { Button, Card } from "../ui";

export function AccountTab() {
  const { user } = useSession();
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
      <Card className="space-y-6">
        <Section title="Akun Anda">
          <Facts
            items={[
              ["Nama", user.display_name],
              ["Username", <span key="username" className="font-mono">{user.username}</span>],
              ["Role", roleNames(user.roles) || "Belum ada"],
            ]}
          />
          <p className="text-[12.5px] text-[#5C5C60]">Nama ini tercetak di struk dan tercatat di setiap transaksi. Perubahannya lewat admin.</p>
        </Section>
        <Section title="Perangkat lain">
          <p className="text-[13px] text-[#5C5C60] leading-relaxed">
            Tekan ini bila perangkat hilang, atau bila Anda lupa keluar di komputer lain. Perangkat ini ikut keluar.
          </p>
          <Button variant="secondary" write onClick={() => setConfirming(true)}>
            <LogOut className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
            Keluar dari semua perangkat
          </Button>
        </Section>
      </Card>
      <Card>
        <Section title="Ganti kata sandi">
          <ChangePasswordForm onDone={() => notify("Kata sandi diganti. Perangkat lain harus masuk ulang.")} />
        </Section>
      </Card>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Keluar dari semua perangkat"
        confirmLabel="Keluar dari semua"
        danger
        action={signOutEverywhere}
      >
        Semua perangkat yang memakai akun {user.username} harus masuk lagi dengan kata sandi.
      </ConfirmDialog>
    </div>
  );
}
