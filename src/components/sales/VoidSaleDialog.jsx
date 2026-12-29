import React, { useCallback } from "react";
import { useTransaction } from "../../hooks/useApp";
import { voidSale } from "../../services";
import { formatRupiah } from "../../utils/format";
import { notify } from "../../utils/notify";
import { ConfirmDialog } from "../common";

/** sale: { id, receipt_no, grand_total, is_prescription } */
export function VoidSaleDialog({ sale, onClose, onVoided }) {
  const send = useCallback((reason, key) => voidSale(sale.id, reason, key), [sale.id]);
  const transaction = useTransaction(`void:${sale.id}`, send);
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title="Batalkan transaksi"
      confirmLabel={transaction.uncertain ? "Coba lagi" : "Batalkan transaksi"}
      danger
      reasonLabel="Alasan pembatalan"
      reasonPlaceholder="Misalnya salah input jumlah"
      action={transaction.submit}
      onDone={() => {
        notify(`${sale.receipt_no} dibatalkan. Stok sudah kembali.`, "info");
        onVoided();
      }}
    >
      <p>
        Struk {sale.receipt_no} senilai {formatRupiah(sale.grand_total)} dibatalkan seluruhnya dan obatnya kembali ke stok.
        {sale.is_prescription && " Sisa resep bertambah lagi, dan biaya konsultasi yang ikut tertagih bisa ditagih ulang."}
      </p>
      <p>Kembalikan uang pelanggan sebelum menekan tombol di bawah. Struk lama tetap tersimpan dengan tanda dibatalkan.</p>
    </ConfirmDialog>
  );
}
