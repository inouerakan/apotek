import React, { useState } from "react";
import { Laptop } from "lucide-react";
import { useForm } from "../hooks/useApp";
import { UAT_SERVER } from "../services/config";
import { connectUatServer } from "../services/uatServer";
import { isNative } from "../services/vault";
import { FormModal } from "./common";
import { Button, PillInput } from "./ui";

/** Khusus build UAT: penanda data fiktif, dan di ponsel juga alamat laptop yang menjalankan server. */
export function UatServer() {
  const [open, setOpen] = useState(isNative && !UAT_SERVER);
  const form = useForm({ host: UAT_SERVER ?? "" });

  async function connect() {
    const result = await form.submit(({ host }) => connectUatServer(host));
    if (result?.ok) window.location.reload();
  }

  return (
    <div className="px-1 text-[13px] text-[#5C5C60] leading-relaxed">
      <p>Versi uji coba (UAT) dengan data fiktif. Jangan memasukkan data pasien asli.</p>
      {isNative && (
        <div className="flex items-center justify-between gap-3">
          <span>Server: {UAT_SERVER ?? "belum diisi"}</span>
          <Button variant="ghost" size="sm" className="-mr-3 text-[#141416]" onClick={() => setOpen(true)}>
            Ganti alamat
          </Button>
        </div>
      )}
      <FormModal
        open={open}
        onClose={() => setOpen(false)}
        title="Alamat server UAT"
        subtitle="Nyalakan server UAT di laptop, lalu isi alamat yang tampil di sana. Ponsel dan laptop harus memakai Wi-Fi yang sama."
        submitLabel="Sambungkan"
        onSubmit={connect}
        pending={form.pending}
        error={form.error}
        write={false}
        maxWidth="max-w-md"
      >
        <PillInput
          label="Alamat laptop"
          leftIcon={Laptop}
          placeholder="192.168.1.10"
          inputMode="decimal"
          autoComplete="off"
          required
          {...form.field("host")}
        />
      </FormModal>
    </div>
  );
}
