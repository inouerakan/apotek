import React, { useCallback } from "react";
import { useCan, useDebounced, useForm, useQuery } from "../../hooks/useApp";
import { previewPrice, updatePricing } from "../../services";
import { formatPercent, formatRupiah } from "../../utils/format";
import { notify } from "../../utils/notify";
import { FormModal, medicineLabel } from "../common";
import { Button, MoneyInput, PillInput, SegmentedControl } from "../ui";

/** "12,5" menjadi "12.5"; null bila bukan persen dengan paling banyak 4 desimal. */
export function parsePercent(text) {
  const normalized = String(text).trim().replace(",", ".");
  return /^\d+(\.\d{1,4})?$/.test(normalized) ? normalized : null;
}

/**
 * Mengatur harga jual dari harga beli dan markup. Angka jual, laba, dan margin dihitung server supaya sama persis
 * dengan yang akan disimpan. Harga lama tetap ada di riwayat, dan transaksi lama tidak berubah.
 */
export function PricingModal({ medicine, pricing, onClose, onSaved }) {
  const canSeeProfit = useCan()("pricing.profit.read");
  const { current, last_purchase: lastPurchase } = pricing;
  const form = useForm({
    purchaseCost: current?.purchase_cost ?? lastPurchase?.unit_cost ?? null,
    markupMode: current?.markup_mode ?? "PERCENT",
    percent: current?.markup_mode === "PERCENT" ? String(current.markup_value).replace(".", ",") : "",
    nominal: current?.markup_mode === "NOMINAL" ? current.markup_value : null,
  });
  const { purchaseCost, markupMode, percent, nominal } = form.values;
  const markupValue = markupMode === "PERCENT" ? parsePercent(percent) : nominal;
  const isComplete = purchaseCost !== null && markupValue !== null;
  const fieldErrors = form.error?.details?.fields ?? {};

  const request = useDebounced(isComplete ? JSON.stringify({ purchaseCost, markupMode, markupValue }) : "", 250);
  const load = useCallback(() => previewPrice(JSON.parse(request)), [request]);
  const preview = useQuery(canSeeProfit && request ? load : null);

  async function save() {
    const result = await form.submit(() => updatePricing(medicine.id, { purchaseCost, markupMode, markupValue }));
    if (!result?.ok) return;
    notify(`Harga jual ${medicineLabel(medicine)} menjadi ${formatRupiah(result.data.current.selling_price)}.`);
    onSaved();
    onClose();
  }

  return (
    <FormModal
      open
      onClose={onClose}
      title="Atur harga jual"
      subtitle={`${medicineLabel(medicine)}, per ${medicine.unit}`}
      submitLabel="Simpan harga"
      onSubmit={save}
      pending={form.pending}
      error={form.error}
      disabled={!isComplete}
      overlayClassName="z-[55]"
    >
      <MoneyInput
        label={`Harga beli per ${medicine.unit}`}
        value={purchaseCost}
        onChange={(value) => form.set("purchaseCost", value)}
        error={fieldErrors.purchaseCost}
        required
        autoFocus
      />
      {lastPurchase && lastPurchase.unit_cost !== purchaseCost && (
        <Button variant="soft" size="sm" onClick={() => form.set("purchaseCost", lastPurchase.unit_cost)}>
          Pakai harga beli terakhir, {formatRupiah(lastPurchase.unit_cost)}
        </Button>
      )}
      <div className="space-y-2">
        <div className="text-[13px] font-medium text-[#141416] px-0.5">Markup</div>
        <SegmentedControl
          label="Cara menghitung harga jual"
          value={markupMode}
          onChange={(value) => form.set("markupMode", value)}
          options={[
            { value: "PERCENT", label: "Persen" },
            { value: "NOMINAL", label: "Nominal" },
          ]}
        />
        {markupMode === "PERCENT" ? (
          <PillInput
            aria-label="Markup dalam persen"
            inputMode="decimal"
            autoComplete="off"
            value={percent}
            onChange={(event) => form.set("percent", event.target.value)}
            rightSlot={<span className="pr-2 text-sm">%</span>}
            inputClassName="font-mono"
            error={percent && markupValue === null ? "Isi angka persen, misalnya 25 atau 12,5." : fieldErrors.markupValue}
          />
        ) : (
          <MoneyInput
            aria-label="Markup dalam rupiah"
            value={nominal}
            onChange={(value) => form.set("nominal", value)}
            error={fieldErrors.markupValue}
          />
        )}
      </div>
      {canSeeProfit && (
        <dl aria-live="polite" className="rounded-[18px] bg-[#F9F9F9] border border-[#EFEFEF] p-4 grid grid-cols-3 gap-3">
          {[
            ["Harga jual", formatRupiah(preview.data?.selling_price)],
            [`Laba per ${medicine.unit}`, formatRupiah(preview.data?.profit_per_unit)],
            ["Margin", formatPercent(preview.data?.gross_margin_percent)],
          ].map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-[12px] text-[#5C5C60]">{label}</dt>
              <dd className="font-mono text-[15px] font-semibold tabular-nums break-words">{isComplete ? value : "-"}</dd>
            </div>
          ))}
        </dl>
      )}
    </FormModal>
  );
}
