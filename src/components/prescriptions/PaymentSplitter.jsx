import React from "react";
import { Plus, Trash2, CheckCircle2, AlertCircle } from "lucide-react";
import { SegmentedControl, PillInput, SelectInput } from "../ui";
import { formatRupiah, cn } from "../../utils/format";

const ALL_METHODS = ["CASH", "TRF", "QRIS"];

/**
 * Reusable Single & Split Payment builder.
 * Supports picking a single method OR clicking "+ Tambah Metode (Split)"
 * to combine CASH + TRF + QRIS with live balance validation.
 */
export function PaymentSplitter({
  totalBill = 0,
  payments = [],
  onChange,
  label = "Pembayaran",
}) {
  const isSplit = payments.length > 1;
  const totalEntered = payments.reduce(
    (sum, p) => sum + (parseInt(p.amount || "0", 10) || 0),
    0
  );
  const diff = totalBill - totalEntered;
  const isBalanced = diff === 0 && totalEntered === totalBill;

  function setSingleMethod(method) {
    onChange([{ method, amount: String(totalBill) }]);
  }

  function addSplitRow() {
    const used = new Set(payments.map((p) => p.method));
    const nextMethod = ALL_METHODS.find((m) => !used.has(m)) || "QRIS";
    const remainder = Math.max(0, totalBill - totalEntered);
    onChange([...payments, { method: nextMethod, amount: String(remainder) }]);
  }

  function updateRow(idx, patch) {
    onChange(payments.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  }

  function removeRow(idx) {
    const next = payments.filter((_, i) => i !== idx);
    if (next.length === 1) {
      onChange([{ ...next[0], amount: String(totalBill) }]);
    } else {
      onChange(next);
    }
  }

  function fillRemainder(idx) {
    const othersSum = payments.reduce(
      (sum, p, i) => (i === idx ? sum : sum + (parseInt(p.amount || "0", 10) || 0)),
      0
    );
    const rem = Math.max(0, totalBill - othersSum);
    updateRow(idx, { amount: String(rem) });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-[#141416] px-0.5">{label}</span>
        <div className="flex items-center gap-2">
          {!isSplit && (
            <SegmentedControl
              size="sm"
              value={payments[0]?.method || "CASH"}
              onChange={setSingleMethod}
              options={ALL_METHODS}
            />
          )}
          {payments.length < 3 && (
            <button
              type="button"
              onClick={addSplitRow}
              className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-[#FFF3EB] hover:bg-[#FFE6D5] text-[#A85010] text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2} />
              {isSplit ? "Tambah Metode" : "Split"}
            </button>
          )}
        </div>
      </div>

      {isSplit ? (
        <div className="rounded-[20px] bg-[#F7F7F7] p-4 space-y-2.5">
          {payments.map((row, idx) => (
            <div key={idx} className="flex items-center gap-2.5">
              <div className="w-[116px] shrink-0">
                <SelectInput
                  value={row.method}
                  onChange={(e) => updateRow(idx, { method: e.target.value })}
                  options={ALL_METHODS.map((m) => ({ value: m, label: m }))}
                  selectClassName="bg-white h-10 text-[13px] font-mono font-medium"
                />
              </div>
              <div className="flex-1 min-w-0">
                <PillInput
                  type="number"
                  min={0}
                  step={5000}
                  value={row.amount}
                  onChange={(e) => updateRow(idx, { amount: e.target.value })}
                  placeholder="Nominal (Rp)"
                  inputClassName="bg-white h-10 font-mono tabular-nums"
                  rightSlot={
                    <button
                      type="button"
                      onClick={() => fillRemainder(idx)}
                      className="text-[10.5px] font-medium text-[#A85010] hover:underline whitespace-nowrap cursor-pointer"
                      title="Isi sisa tagihan otomatis"
                    >
                      Sisa
                    </button>
                  }
                />
              </div>
              <button
                type="button"
                onClick={() => removeRow(idx)}
                className="w-9 h-9 rounded-full bg-white text-[#8E8E93] hover:text-[#B91C1C] hover:bg-[#FEECEC] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                aria-label="Hapus metode pembayaran"
              >
                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>
          ))}

          {/* Live balance validation footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#E8E8E8] text-[12px] px-1">
            <span className="text-[#5C5C60]">
              Total input:{" "}
              <strong className="font-mono text-[#141416] tabular-nums">
                {formatRupiah(totalEntered)}
              </strong>{" "}
              <span className="text-[#8E8E93]">
                / {formatRupiah(totalBill)}
              </span>
            </span>

            <span
              className={cn(
                "inline-flex items-center gap-1 font-mono font-medium tabular-nums",
                isBalanced ? "text-[#166534]" : "text-[#B91C1C]"
              )}
            >
              {isBalanced ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={2} />
                  Seimbang
                </>
              ) : (
                <>
                  <AlertCircle className="w-3.5 h-3.5" strokeWidth={2} />
                  {diff > 0
                    ? `Kurang ${formatRupiah(diff)}`
                    : `Lebih ${formatRupiah(Math.abs(diff))}`}
                </>
              )}
            </span>
          </div>
        </div>
      ) : (
        <div className="rounded-[16px] bg-[#F7F7F7] px-4 py-2.5 flex items-center justify-between text-[12.5px]">
          <span className="text-[#5C5C60]">
            Dibayar penuh via{" "}
            <strong className="font-mono text-[#141416]">
              {payments[0]?.method || "CASH"}
            </strong>
          </span>
          <span className="font-mono font-semibold text-[#141416] tabular-nums">
            {formatRupiah(totalBill)}
          </span>
        </div>
      )}
    </div>
  );
}
