import React, { useState } from "react";
import { useCan } from "../../hooks/useApp";
import { formatTimestampWIB } from "../../utils/dates";
import { DocumentDialog } from "../documents/DocumentDialog";
import { Button } from "../ui";
import { VoidSaleDialog } from "./VoidSaleDialog";

/** Transaksi dari daftar penjualan: struknya tampil lebih dulu. */
export const recordOfSale = (sale) => ({
  title: sale.receipt_no,
  subtitle: formatTimestampWIB(sale.sold_at),
  saleId: sale.id,
  eventId: sale.dispensing_event_id,
  receiptNo: sale.receipt_no,
  total: sale.grand_total,
  isVoided: sale.status === "VOIDED",
  prescriptionId: sale.prescription_id,
  lead: "RECEIPT",
});

/** Transaksi yang sama dilihat dari penyerahan resepnya: salinan resep tampil lebih dulu. */
export const recordOfEvent = (event) => ({
  title: `Penyerahan ke-${event.event_no}`,
  subtitle: formatTimestampWIB(event.dispensed_at),
  saleId: event.sale_id,
  eventId: event.id,
  receiptNo: event.receipt_no,
  total: event.grand_total,
  isVoided: event.status === "VOIDED",
  prescriptionId: event.prescription_id,
  lead: "APOGRAPH",
});

/** Dokumen sebuah transaksi yang sudah tercatat, beserta pembatalannya. */
export function SaleRecordDialog({ title, subtitle, saleId, eventId, receiptNo, total, isVoided, lead, extraAction, onClose, onVoided }) {
  const allow = useCan();
  const [voiding, setVoiding] = useState(false);
  const canVoid = !isVoided && allow("sales.void") && (!eventId || allow("dispensing.void"));
  if (voiding) {
    return (
      <VoidSaleDialog
        sale={{ id: saleId, receipt_no: receiptNo, grand_total: total, is_prescription: Boolean(eventId) }}
        onClose={onClose}
        onVoided={onVoided}
      />
    );
  }

  const receipt = { type: "RECEIPT", id: saleId };
  const apograph = { type: "APOGRAPH", id: eventId };
  return (
    <DocumentDialog
      title={title}
      subtitle={subtitle}
      documents={lead === "RECEIPT" ? [receipt, apograph] : [apograph, receipt]}
      onClose={onClose}
      actions={
        <>
          {extraAction}
          {canVoid && (
            <Button variant="danger" write onClick={() => setVoiding(true)}>
              Batalkan transaksi
            </Button>
          )}
        </>
      }
    />
  );
}
