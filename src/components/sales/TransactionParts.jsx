import React from "react";
import { CircleAlert, RotateCw } from "lucide-react";
import { formatRupiah } from "../../utils/format";
import { PAYMENT_METHODS } from "../../utils/labels";
import { Notice } from "../common";
import { Button, MoneyInput } from "../ui";

/** Rincian tagihan dari server. Tanpa `onDiscount`, diskon tidak bisa diisi (tidak punya izin). */
export function QuoteTotals({ quote, discount, onDiscount, showFee = false }) {
  return (
    <dl className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2.5 text-[13.5px]">
      <dt className="text-[#5C5C60]">Subtotal</dt>
      <dd className="font-mono text-right tabular-nums">{formatRupiah(quote?.subtotal ?? 0)}</dd>
      {onDiscount && (
        <>
          <dt className="text-[#5C5C60]">Diskon</dt>
          <dd>
            <MoneyInput aria-label="Diskon transaksi" value={discount} onChange={onDiscount} className="w-[150px]" inputClassName="text-right" />
          </dd>
        </>
      )}
      {showFee && (
        <>
          <dt className="text-[#5C5C60]">Biaya konsultasi</dt>
          <dd className="font-mono text-right tabular-nums">{formatRupiah(quote?.consultation_fee ?? 0)}</dd>
        </>
      )}
      <div className="col-span-2 flex items-baseline justify-between gap-4 pt-2.5 border-t border-[#EFEFEF]">
        <dt className="text-[14.5px] font-medium">Total</dt>
        <dd className="font-mono text-[22px] font-semibold tabular-nums">{formatRupiah(quote?.grand_total ?? 0)}</dd>
      </div>
    </dl>
  );
}

/** Tampil di halaman selama hasil transaksi terakhir belum diketahui. */
export function UnsettledNotice({ transaction, onRetry }) {
  if (!transaction.uncertain) return null;
  return (
    <Notice tone="warning" icon={CircleAlert} title="Hasil transaksi terakhir belum diterima">
      <p>Jangan masukkan ulang. Tekan “Coba lagi”; transaksi yang sama tidak akan tercatat dua kali.</p>
      <Button size="sm" className="mt-2.5" loading={transaction.pending} onClick={onRetry}>
        <RotateCw className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
        Coba lagi
      </Button>
    </Notice>
  );
}

/** Uang diterima per cara bayar, setelah dikurangi kembalian. */
export const PaymentTotals = ({ payments }) =>
  payments.length > 0 && (
    <p className="px-0.5 text-[13px] text-[#5C5C60] flex flex-wrap gap-x-5 gap-y-1">
      {payments.map(({ method, amount }) => (
        <span key={method}>
          {PAYMENT_METHODS[method]} <span className="font-mono font-medium text-[#141416] tabular-nums">{formatRupiah(amount)}</span>
        </span>
      ))}
    </p>
  );

/** Kembalian dibaca dari jarak jauh, jadi angkanya paling besar di layar. */
export const ChangeBanner = ({ sale }) => (
  <div className="rounded-[20px] bg-[#18181A] text-white px-5 py-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
    <span className="text-[14px] text-white/80">Kembalian</span>
    <output className="font-mono text-[34px] font-semibold tracking-tight tabular-nums leading-none">{formatRupiah(sale.change_amount)}</output>
    <span className="w-full text-[12.5px] text-white/80 font-mono">
      Total {formatRupiah(sale.grand_total)}, diterima {formatRupiah(sale.amount_paid)}
    </span>
  </div>
);
