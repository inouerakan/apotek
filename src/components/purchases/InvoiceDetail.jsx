import React, { useCallback, useState } from "react";
import { Link2, PackageCheck, Pencil } from "lucide-react";
import { useCan, useTransaction } from "../../hooks/useApp";
import { postPurchaseInvoice, voidPurchaseInvoice } from "../../services";
import { formatDateWIB, formatTimestampWIB } from "../../utils/dates";
import { formatNumber, formatQty, formatRupiah } from "../../utils/format";
import { PURCHASE_STATUS } from "../../utils/labels";
import { notify } from "../../utils/notify";
import { navigate } from "../../utils/router";
import { ConfirmDialog, Facts, FormError, Notice } from "../common";
import { Button, Card, StatusBadge } from "../ui";
import { LinkOrdersModal } from "./LinkOrdersModal";

const numeral = "font-mono text-[13px] tabular-nums";

/** Isi satu faktur. Draf bisa diubah, diposting, atau dibatalkan; faktur terposting hanya bisa dibatalkan. */
export function InvoiceDetail({ invoice, onEdit, onChanged }) {
  const allow = useCan();
  const [dialog, setDialog] = useState("");
  const send = useCallback((_, key) => postPurchaseInvoice(invoice.id, key), [invoice.id]);
  const posting = useTransaction(`purchase:${invoice.id}`, send);
  const isDraft = invoice.status === "DRAFT";
  const status = PURCHASE_STATUS[invoice.status];
  const locked = posting.pending || posting.uncertain;
  const canVoid = isDraft ? allow("purchases.create") : invoice.status === "POSTED" && allow("purchases.void");
  const canReadOrders = allow("purchase_orders.read");
  const canLink = canReadOrders && allow("purchases.post") && invoice.supplier_id && invoice.status !== "VOIDED";

  async function post() {
    const result = await posting.submit();
    if (!result.ok) return;
    notify(`${invoice.invoice_no} diposting. Stok sudah bertambah.`);
    onChanged();
  }

  return (
    <div className="space-y-4">
      <FormError error={posting.error} />
      {isDraft && !posting.error && (
        <Notice tone="warning">Draf ini belum menambah stok. Cocokkan dengan faktur fisik, lalu posting.</Notice>
      )}
      {invoice.status === "VOIDED" && (
        <Notice tone="danger" title="Faktur dibatalkan">
          {invoice.void_reason} ({formatTimestampWIB(invoice.voided_at)})
        </Notice>
      )}

      <Card className="p-5 lg:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <Facts
            items={[
              ["Supplier", invoice.supplier_name ?? "-"],
              ["No. faktur supplier", invoice.supplier_invoice_no ?? "-"],
              ["Tanggal faktur", formatDateWIB(invoice.purchase_date)],
              ...(invoice.posted_at ? [["Masuk stok", formatTimestampWIB(invoice.posted_at)]] : []),
              ...(invoice.notes ? [["Catatan", invoice.notes]] : []),
            ]}
          />
          <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
        </div>

        <ul className="divide-y divide-[#EFEFEF] border-y border-[#EFEFEF]">
          {invoice.items.map((item) => (
            <li key={item.id} className="py-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
              <div className="min-w-0">
                <div className="text-[14px] font-medium">{item.medicine_name}</div>
                <div className={`${numeral} text-[#5C5C60]`}>
                  {formatQty(item.qty, item.unit)} x {formatNumber(item.unit_cost)}
                  {item.line_discount > 0 && `, diskon ${formatNumber(item.line_discount)}`}
                </div>
                <div className="text-[12.5px] text-[#5C5C60]">
                  Batch {item.batch_no || "tanpa nomor"}, kedaluwarsa {item.expiry_date ? formatDateWIB(item.expiry_date) : "tidak diisi"}
                </div>
                {item.purchase_order_no && canReadOrders && (
                  <button
                    type="button"
                    className="tap-clean min-h-11 md:min-h-0 text-left text-[12.5px] underline underline-offset-4 cursor-pointer break-all"
                    onClick={() => navigate(`pembelian/surat/${item.purchase_order_id}`)}
                  >
                    Surat pesanan {item.purchase_order_no}
                  </button>
                )}
              </div>
              <span className={`${numeral} font-semibold ml-auto`}>{formatRupiah(item.line_total)}</span>
            </li>
          ))}
        </ul>

        <dl className={`${numeral} ml-auto max-w-xs grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-right`}>
          <dt className="font-sans text-[#5C5C60]">Subtotal</dt>
          <dd>{formatRupiah(invoice.subtotal_cost)}</dd>
          {invoice.discount_amount > 0 && (
            <>
              <dt className="font-sans text-[#5C5C60]">Diskon faktur</dt>
              <dd>-{formatRupiah(invoice.discount_amount)}</dd>
            </>
          )}
          <dt className="font-sans font-medium">Total faktur</dt>
          <dd className="text-[17px] font-semibold">{formatRupiah(invoice.grand_total_cost)}</dd>
        </dl>
      </Card>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {canVoid && (
          <Button variant="danger" write disabled={locked} onClick={() => setDialog("void")}>
            {isDraft ? "Batalkan draf" : "Batalkan faktur"}
          </Button>
        )}
        {canLink && (
          <Button variant="secondary" write disabled={locked} onClick={() => setDialog("link")}>
            <Link2 className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
            Tautkan surat pesanan
          </Button>
        )}
        {isDraft && allow("purchases.create") && (
          <Button variant="secondary" write disabled={locked} onClick={onEdit}>
            <Pencil className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
            Ubah
          </Button>
        )}
        {isDraft && allow("purchases.post") && (
          <Button write loading={posting.pending} onClick={post}>
            <PackageCheck className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
            {posting.uncertain ? "Coba lagi" : "Posting ke stok"}
          </Button>
        )}
      </div>

      {dialog === "link" && <LinkOrdersModal invoice={invoice} onClose={() => setDialog("")} onSaved={onChanged} />}
      <ConfirmDialog
        open={dialog === "void"}
        onClose={() => setDialog("")}
        title={isDraft ? "Batalkan draf faktur" : "Batalkan faktur"}
        confirmLabel="Batalkan faktur"
        danger
        reasonLabel="Alasan pembatalan"
        action={(reason) => voidPurchaseInvoice(invoice.id, reason)}
        onDone={() => {
          notify(`${invoice.invoice_no} dibatalkan.`, "info");
          onChanged();
        }}
      >
        {isDraft
          ? "Stok tidak berubah. Draf tetap tersimpan dengan status dibatalkan."
          : "Stok dari faktur ini ditarik kembali. Bila sebagian sudah terjual atau diserahkan, pembatalan ditolak dan koreksinya lewat penyesuaian stok."}
      </ConfirmDialog>
    </div>
  );
}
