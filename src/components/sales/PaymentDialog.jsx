import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { cn, formatRupiah } from "../../utils/format";
import { PAYMENT_METHODS } from "../../utils/labels";
import { FormModal, Notice } from "../common";
import { Button, MoneyInput, PillInput, SegmentedControl, SelectInput } from "../ui";

const METHODS = Object.entries(PAYMENT_METHODS).map(([value, label]) => ({ value, label }));
const MAX_PAYMENTS = 5;

/** Pecahan yang lazim diserahkan untuk membayar `total`, dari yang terkecil. */
export function cashSuggestions(total) {
  const rounded = [5_000, 10_000, 20_000, 50_000, 100_000].map((note) => Math.ceil(total / note) * note);
  return [...new Set([total, ...rounded])].slice(0, 5);
}

/** Uang tunai boleh lebih dan menghasilkan kembalian; nontunai harus pas. Server memeriksa ulang aturan yang sama. */
export function settle(rows, total) {
  const sum = (list) => list.reduce((amount, row) => amount + (row.amount ?? 0), 0);
  const paid = sum(rows);
  const nonCash = sum(rows.filter((row) => row.method !== "CASH"));
  const isComplete = paid >= total && nonCash <= total && rows.every((row) => row.amount > 0);
  return { paid, missing: Math.max(0, total - paid), excess: Math.max(0, nonCash - total), change: Math.max(0, paid - total), isComplete };
}

let nextKey = 0;
const emptyRow = (method, amount = null) => ({ key: ++nextKey, method, amount, referenceNo: "" });

/**
 * Pembayaran untuk kasir dan penyerahan resep. Tagihannya dari server; dialog ini hanya mencatat uang yang diterima.
 * `transaction` berasal dari useTransaction: selama hasilnya belum pasti, isinya terkunci dan hanya bisa dikirim ulang.
 */
export function PaymentDialog({ total, title = "Pembayaran", subtitle, transaction, onPay, onClose }) {
  const [rows, setRows] = useState(() => [emptyRow("CASH")]);
  const { pending, uncertain, error } = transaction;
  const isFree = total === 0;
  const isSplit = rows.length > 1;
  const [first] = rows;
  // Satu pembayaran nontunai selalu sebesar tagihan, jadi nominalnya tidak perlu diketik.
  const payments = !isSplit && first.method !== "CASH" ? [{ ...first, amount: total }] : rows;
  const { missing, excess, change, isComplete } = settle(payments, total);
  const setRow = (key, patch) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const submit = () =>
    onPay(isFree ? [] : payments.map(({ method, amount, referenceNo }) => ({ method, amount, referenceNo })));

  return (
    <FormModal
      open
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      submitLabel={uncertain ? "Coba lagi" : "Selesaikan"}
      cancelLabel={uncertain ? "Tutup" : "Batal"}
      onSubmit={submit}
      pending={pending}
      error={error}
      disabled={!uncertain && !isFree && !isComplete}
      maxWidth="max-w-md"
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13.5px] text-[#5C5C60]">Total tagihan</span>
        <output className="font-mono text-[28px] font-semibold tracking-tight tabular-nums">{formatRupiah(total)}</output>
      </div>

      {isFree ? (
        <Notice>Tidak ada yang perlu dibayar. Transaksi tetap dicatat dan stok tetap berkurang.</Notice>
      ) : (
        <fieldset disabled={pending || uncertain} className="space-y-4 disabled:opacity-60">
          {isSplit ? (
            <ul className="space-y-3">
              {rows.map((row, index) => (
                <li key={row.key} className="rounded-[18px] border border-[#EFEFEF] p-3.5 space-y-3">
                  <div className="flex items-end gap-2">
                    <SelectInput
                      label={`Cara bayar ${index + 1}`}
                      value={row.method}
                      onChange={(event) => setRow(row.key, { method: event.target.value })}
                      options={METHODS}
                      className="flex-1 min-w-0"
                    />
                    <MoneyInput
                      label="Nominal"
                      value={row.amount}
                      onChange={(amount) => setRow(row.key, { amount })}
                      className="flex-1 min-w-0"
                    />
                    <Button
                      variant="icon-soft"
                      className="md:w-11 md:h-11"
                      aria-label={`Hapus cara bayar ${index + 1}`}
                      onClick={() => setRows(rows.filter((item) => item !== row))}
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                    </Button>
                  </div>
                  {row.method !== "CASH" && <ReferenceInput row={row} onChange={setRow} />}
                </li>
              ))}
            </ul>
          ) : (
            <>
              <SegmentedControl label="Metode pembayaran" fullWidth value={first.method} onChange={(method) => setRow(first.key, { method, amount: null })} options={METHODS} />
              {first.method === "CASH" ? (
                <div className="space-y-2.5">
                  <MoneyInput
                    key={first.key}
                    label="Uang diterima"
                    autoFocus
                    value={first.amount}
                    onChange={(amount) => setRow(first.key, { amount })}
                    inputClassName="text-[18px] md:text-[18px] font-semibold"
                  />
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Pilihan cepat uang diterima">
                    {cashSuggestions(total).map((amount, index) => (
                      <Button key={amount} variant="soft" size="sm" onClick={() => setRow(first.key, { amount })}>
                        {index === 0 ? "Uang pas" : formatRupiah(amount)}
                      </Button>
                    ))}
                  </div>
                </div>
              ) : (
                <ReferenceInput row={first} onChange={setRow} />
              )}
            </>
          )}
          {rows.length < MAX_PAYMENTS && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setRows([...(isSplit ? rows : payments.map((row) => (row.method === "CASH" ? row : { ...row, amount: null }))), emptyRow("QRIS")])}
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              {isSplit ? "Tambah cara bayar" : "Bagi pembayaran"}
            </Button>
          )}
          <div
            className={cn(
              "rounded-[18px] px-4 py-3.5 flex items-baseline justify-between gap-3",
              isComplete ? "bg-[#EAF7EE] text-[#166534]" : "bg-[#F1F1F1] text-[#5C5C60]"
            )}
          >
            <span className="text-[13.5px] font-medium">{excess ? "Nontunai kelebihan" : isComplete ? "Kembalian" : "Masih kurang"}</span>
            <output aria-live="polite" className="font-mono text-[22px] font-semibold tabular-nums">
              {formatRupiah(excess || (isComplete ? change : missing))}
            </output>
          </div>
        </fieldset>
      )}
    </FormModal>
  );
}

const ReferenceInput = ({ row, onChange }) => (
  <PillInput
    label="Nomor referensi (boleh kosong)"
    maxLength={80}
    autoComplete="off"
    inputClassName="font-mono"
    value={row.referenceNo}
    onChange={(event) => onChange(row.key, { referenceNo: event.target.value })}
  />
);
