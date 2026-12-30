import React, { useCallback, useEffect, useRef, useState } from "react";
import { ScanBarcode, ShoppingCart, Trash2 } from "lucide-react";
import { EmptyState, FormError, MedicinePicker, PageHeader, PatientPicker, medicineLabel } from "../components/common";
import { DocumentDialog } from "../components/documents/DocumentDialog";
import { PaymentDialog } from "../components/sales/PaymentDialog";
import { ChangeBanner, QuoteTotals, UnsettledNotice } from "../components/sales/TransactionParts";
import { useQuote } from "../components/sales/useQuote";
import { Button, Card, Stepper } from "../components/ui";
import { useCan, useSession, useTransaction } from "../hooks/useApp";
import { createSale, quoteSale } from "../services";
import { cn, formatNumber, formatRupiah } from "../utils/format";
import { multiplyQty } from "../utils/money";
import { notify } from "../utils/notify";

const EMPTY_CART = { lines: [], patient: null, discount: null };

/** Keranjang bertahan saat pindah halaman, tetapi tidak pernah terbawa ke pengguna lain. */
let saved = { owner: null, cart: EMPTY_CART };

function useCart() {
  const { user } = useSession();
  const [cart, setCart] = useState(() => (saved.owner === user.id ? saved.cart : EMPTY_CART));
  useEffect(() => {
    saved = { owner: user.id, cart };
  }, [cart, user.id]);
  return [cart, setCart];
}

export function Pos() {
  const allow = useCan();
  const [cart, setCart] = useCart();
  const [paying, setPaying] = useState(false);
  const [finished, setFinished] = useState(null);
  const searchRef = useRef(null);
  const transaction = useTransaction("sale", createSale);
  const { lines, patient, discount } = cart;
  const locked = transaction.uncertain;

  const items = lines.filter((line) => line.quantity > 0).map((line) => ({ medicineId: line.medicine.id, quantity: line.quantity }));
  const quote = useQuote(quoteSale, items.length > 0 ? { items, discountAmount: discount ?? 0 } : null);

  const setLine = (id, quantity) =>
    setCart((current) => ({ ...current, lines: current.lines.map((line) => (line.medicine.id === id ? { ...line, quantity } : line)) }));

  const add = useCallback(
    (medicine) => {
      if (!medicine) return;
      const label = medicineLabel(medicine);
      if (medicine.selling_price === null) return notify(`Harga jual ${label} belum diatur.`, "error");
      if (medicine.stock_qty <= 0) return notify(`Stok ${label} habis.`, "error");
      setCart((current) => {
        const existing = current.lines.find((line) => line.medicine.id === medicine.id);
        return {
          ...current,
          lines: existing
            ? current.lines.map((line) => (line === existing ? { ...line, quantity: line.quantity + 1 } : line))
            : [...current.lines, { medicine, quantity: 1 }],
        };
      });
    },
    [setCart]
  );

  function clear() {
    setCart(EMPTY_CART);
    searchRef.current?.focus();
  }

  async function pay(payments) {
    const result = await transaction.submit({
      patientId: patient?.id ?? null,
      items,
      discountAmount: discount ?? 0,
      payments,
      expectedTotal: quote.data?.grand_total,
    });
    if (result.ok) {
      setPaying(false);
      setCart(EMPTY_CART);
      setFinished(result.data);
    } else if (!result.uncertain) {
      quote.reload();
    }
  }

  const payButton = (className) => (
    <Button write size="lg" className={className} disabled={!quote.isCurrent || !quote.data.can_checkout || locked} onClick={() => setPaying(true)}>
      {lines.length === 0 ? "Keranjang kosong" : "Bayar"}
    </Button>
  );

  return (
    <div className="space-y-5">
      <PageHeader title="Kasir" count={lines.length > 0 && `${formatNumber(lines.length)} obat`} />
      <UnsettledNotice transaction={transaction} onRetry={() => pay()} />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
        <div className="space-y-4 min-w-0">
          <MedicinePicker
            data-page-search
            icon={ScanBarcode}
            inputRef={searchRef}
            autoFocus
            clearOnEnter
            disabled={locked}
            placeholder="Pindai barcode atau cari obat"
            onSelect={add}
            inputClassName="bg-white h-12"
          />
          {lines.length === 0 ? (
            <Card>
              <EmptyState icon={ShoppingCart} title="Keranjang masih kosong">
                Pindai barcode, atau ketik nama obat lalu pilih dari daftar.
              </EmptyState>
            </Card>
          ) : (
            <ul className="space-y-3" aria-label="Isi keranjang">
              {lines.map(({ medicine, quantity }) => {
                const line = quote.data?.items.find((item) => item.medicine_id === medicine.id);
                const isFresh = line?.qty === quantity;
                const price = line?.unit_selling_price ?? medicine.selling_price;
                const message = isFresh ? line.message : null;
                return (
                  <li key={medicine.id}>
                    <Card className="p-4 flex flex-wrap items-center gap-x-4 gap-y-3">
                      <div className="min-w-0 flex-1 basis-[180px] max-md:basis-[calc(100%-60px)]">
                        <div className="text-[14.5px] font-semibold leading-snug">{medicineLabel(medicine)}</div>
                        <div className="font-mono text-[12.5px] text-[#5C5C60] tabular-nums">
                          {formatRupiah(price)} / {medicine.unit}
                        </div>
                        {message && (
                          <p role="alert" className="text-[12.5px] text-[#B91C1C] mt-0.5">
                            {message}
                          </p>
                        )}
                      </div>
                      <Stepper
                        value={quantity}
                        onChange={(next) => setLine(medicine.id, next)}
                        precision={medicine.unit_precision}
                        unit={medicine.unit}
                        disabled={locked}
                        lockedLabel="Terkunci"
                        label={`Jumlah ${medicineLabel(medicine)}`}
                        className="max-md:order-2"
                      />
                      <output className="max-md:order-2 font-mono text-[15px] font-semibold tabular-nums text-right min-w-[104px] ml-auto">
                        {formatRupiah(isFresh ? line.line_total : multiplyQty(quantity, price))}
                      </output>
                      <Button
                        variant="icon-soft"
                        className="max-md:order-1"
                        aria-label={`Hapus ${medicineLabel(medicine)} dari keranjang`}
                        disabled={locked}
                        onClick={() => setCart((current) => ({ ...current, lines: current.lines.filter((item) => item.medicine.id !== medicine.id) }))}
                      >
                        <Trash2 className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                      </Button>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <Card className="p-5 space-y-5 lg:sticky lg:top-[84px]">
          {allow("patients.read") && (
            <PatientPicker
              label="Pasien (boleh kosong)"
              disabled={locked}
              value={patient}
              onSelect={(value) => setCart((current) => ({ ...current, patient: value }))}
            />
          )}
          <FormError error={quote.error ?? (paying || locked ? null : transaction.error)} />
          <QuoteTotals
            quote={quote.data}
            discount={discount}
            onDiscount={
              allow("sales.discount.apply") && lines.length > 0 && !locked
                ? (value) => setCart((current) => ({ ...current, discount: value }))
                : undefined
            }
          />
          <div className="flex gap-2">
            {lines.length > 0 && (
              <Button variant="soft" size="lg" disabled={locked} onClick={clear}>
                Kosongkan
              </Button>
            )}
            {payButton(cn("flex-1", lines.length > 0 && "max-lg:hidden"))}
          </div>
        </Card>
      </div>

      {/* Di layar sempit rincian tagihan ada di bawah daftar, jadi total dan tombol bayar menempel di bawah layar. */}
      {lines.length > 0 && (
        <div className="lg:hidden sticky bottom-[calc(80px+env(safe-area-inset-bottom,0px))] typing:bottom-3 typing-steady md:bottom-5 z-20 rounded-full bg-white border border-[#E3E3E3] shadow-[0_8px_24px_rgba(0,0,0,0.09)] pl-6 pr-1.5 py-1.5 flex items-center justify-between gap-3">
          <span className="font-mono text-[20px] font-semibold tabular-nums">{formatRupiah(quote.data?.grand_total ?? 0)}</span>
          {payButton("min-w-[132px]")}
        </div>
      )}

      {paying && quote.data && (
        <PaymentDialog
          total={quote.data.grand_total}
          subtitle={`${formatNumber(items.length)} obat${patient ? `, ${patient.name}` : ""}`}
          transaction={transaction}
          onPay={pay}
          onClose={() => setPaying(false)}
        />
      )}
      {finished && (
        <DocumentDialog
          title="Transaksi selesai"
          subtitle={finished.receipt_no}
          documents={[{ type: "RECEIPT", id: finished.id }]}
          banner={<ChangeBanner sale={finished} />}
          closeLabel="Transaksi baru"
          onClose={() => {
            setFinished(null);
            searchRef.current?.focus();
          }}
        />
      )}
    </div>
  );
}
