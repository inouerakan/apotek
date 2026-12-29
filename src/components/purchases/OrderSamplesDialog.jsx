import React, { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { useCan, useQuery } from "../../hooks/useApp";
import { getPharmacyProfile, verifyOrderLetters } from "../../services";
import { formatTimestampWIB } from "../../utils/dates";
import { ORDER_TYPES } from "../../utils/labels";
import { notify } from "../../utils/notify";
import { ConfirmDialog, Notice } from "../common";
import { DocumentDialog } from "../documents/DocumentDialog";
import { Button } from "../ui";

const SAMPLES = Object.entries(ORDER_TYPES).map(([id, label]) => ({ type: "ORDER_SAMPLE", id, label }));

/** Contoh keempat format beserta identitas apotek, dan tempat apoteker menyatakannya sudah diperiksa. */
export function OrderSamplesDialog({ onClose }) {
  const allow = useCan();
  const profile = useQuery(getPharmacyProfile);
  const [confirming, setConfirming] = useState(false);
  const verifiedAt = profile.data?.order_letters_verified_at;

  return (
    <>
      <DocumentDialog
        documents={SAMPLES}
        onClose={onClose}
        title="Format surat pesanan"
        subtitle="Contoh berisi obat fiktif dan identitas apotek yang tersimpan."
        banner={
          profile.data &&
          (verifiedAt ? (
            <Notice tone="success">Identitas dan format sudah diperiksa apoteker, {formatTimestampWIB(verifiedAt)}. Perubahan profil apotek membatalkan pemeriksaan ini.</Notice>
          ) : (
            <Notice tone="warning" icon={TriangleAlert}>
              Belum diperiksa apoteker penanggung jawab. Sampai diperiksa, surat yang disahkan tetap bertanda SAMPLE.
            </Notice>
          ))
        }
        actions={
          profile.data &&
          !verifiedAt &&
          allow("purchase_orders.approve") && (
            <Button variant="soft" write onClick={() => setConfirming(true)}>
              Nyatakan sudah diperiksa
            </Button>
          )
        }
      />
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Identitas dan format sudah diperiksa"
        confirmLabel="Ya, sudah diperiksa"
        action={() => verifyOrderLetters(profile.data.updated_at)}
        onDone={() => {
          notify("Pemeriksaan format surat dicatat.");
          profile.reload();
        }}
      >
        Nama apotek, alamat, kota, SIA, nama apoteker, SIPA, dan keempat format surat sudah dicocokkan dengan dokumen
        aslinya oleh apoteker penanggung jawab. Pernyataan ini dicatat atas nama akun Anda. Surat yang sudah disahkan
        sebelumnya tetap bertanda SAMPLE sampai direvisi.
      </ConfirmDialog>
    </>
  );
}
