import React, { useCallback, useState } from "react";
import { HandCoins } from "lucide-react";
import { useCan, useQuery, useTransaction } from "../../hooks/useApp";
import { dispensePrescription, quoteDispense } from "../../services";
import { formatRupiah } from "../../utils/format";
import { FormError } from "../common";
import { PaymentDialog } from "../sales/PaymentDialog";
import { QuoteTotals, UnsettledNotice } from "../sales/TransactionParts";
import { useQuote } from "../sales/useQuote";
import { Button, Card, PillInput } from "../ui";
import { QuotaItemCard } from "./QuotaItemCard";

/** Memilih jumlah yang diserahkan, menghitung tagihannya di server, lalu menerima pembayaran sebagai satu transaksi. */
export function DispenseCard({ prescription, onLink, onDispensed, onRejected }) {
  const { id, items } = prescription;
  const allow = useCan();
  const [quantities, setQuantities] = useState({});
  const [discount, setDiscount] = useState(null);
  const [notes, setNotes] = useState("");
  const [paying, setPaying] = useState(false);

  const loadOffer = useCallback(() => quoteDispense(id), [id]);
  const offer = useQuery(loadOffer, { keepPrevious: false });
  const sendQuote = useCallback((body) => quoteDispense(id, body), [id]);
  const send = useCallback((payload, key) => dispensePrescription(id, payload, key), [id]);
  const transaction = useTransaction(`dispense:${id}`, send);

  const selected = items
    .filter((item) => quantities[item.id] > 0)
    .map((item) => ({ prescriptionItemId: item.id, quantity: quantities[item.id] }));
  const quote = useQuote(sendQuote, selected.length > 0 ? { items: selected, discountAmount: discount ?? 0 } : null);
  const lineOf = (list, itemId) => list?.find((line) => line.prescription_item_id === itemId);
  const isEmpty = selected.length === 0;

  function offerOf(item) {
    if (!offer.data || !item.medicine_id) return undefined;
    const line = lineOf(quote.data?.items, item.id) ?? lineOf(offer.data.items, item.id);
    return line ? { price: line.unit_selling_price, stock: line.stock_qty } : { price: null, stock: 0 };
  }

  async function pay(payments) {
    const result = await transaction.submit({
      expectedVersion: prescription.version,
      items: selected,
      discountAmount: discount ?? 0,
      payments,
      expectedTotal: quote.data?.grand_total,
      notes,
    });
    if (result.ok) {
      setPaying(false);
      setQuantities({});
      setDiscount(null);
      setNotes("");
      if (result.data.prescription.status !== "COMPLETED") offer.reload();
      onDispensed(result.data);
    } else if (!result.uncertain) {
      quote.reload();
      onRejected(result);
    }
  }

  return (
    <Card className="p-5 md:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[16px] font-semibold">Sisa obat dan penyerahan</h3>
          <p className="text-[12.5px] text-[#5C5C60]">Atur jumlah yang diserahkan sekarang. Boleh sebagian.</p>
        </div>
        {offer.data?.items.length > 0 && !transaction.uncertain && (
          <Button
            variant="soft"
            size="sm"
            onClick={() => setQuantities(Object.fromEntries(offer.data.items.map((line) => [line.prescription_item_id, line.qty])))}
          >
            Isi semua sisa
          </Button>
        )}
      </div>

      <UnsettledNotice transaction={transaction} onRetry={() => pay()} />
      {!paying && <FormError error={transaction.uncertain ? null : transaction.error} />}

      <ul className="space-y-3">
        {items.map((item) => (
          <QuotaItemCard
            key={item.id}
            item={item}
            qty={quantities[item.id] ?? 0}
            onQtyChange={(qty) => setQuantities((current) => ({ ...current, [item.id]: qty }))}
            offer={offerOf(item)}
            problem={quantities[item.id] > 0 ? lineOf(quote.data?.items, item.id)?.message : undefined}
            locked={transaction.uncertain}
            onLink={onLink && (() => onLink(item))}
          />
        ))}
      </ul>

      <div className="pt-4 border-t border-[#EFEFEF] grid grid-cols-1 lg:grid-cols-2 gap-5 lg:gap-8 items-start">
        <PillInput
          label="Catatan penyerahan (boleh kosong)"
          maxLength={500}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Misalnya diambil keluarga pasien"
        />
        <div className="space-y-4">
          <FormError error={quote.error} />
          <QuoteTotals
            quote={quote.data}
            showFee
            discount={discount}
            onDiscount={allow("sales.discount.apply") && !isEmpty ? setDiscount : undefined}
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            {!isEmpty && (
              <Button variant="soft" disabled={transaction.uncertain} onClick={() => setQuantities({})}>
                Kosongkan
              </Button>
            )}
            <Button
              write
              size="lg"
              className="flex-1 sm:flex-none"
              disabled={!quote.isCurrent || !quote.data.can_checkout || transaction.uncertain}
              onClick={() => setPaying(true)}
            >
              <HandCoins className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
              {isEmpty ? "Pilih obat dulu" : `Bayar dan serahkan ${formatRupiah(quote.data?.grand_total ?? 0)}`}
            </Button>
          </div>
        </div>
      </div>

      {paying && quote.data && (
        <PaymentDialog
          total={quote.data.grand_total}
          title="Pembayaran resep"
          subtitle={`${prescription.patient_name}, ${prescription.prescription_no}`}
          transaction={transaction}
          onPay={pay}
          onClose={() => setPaying(false)}
        />
      )}
    </Card>
  );
}
