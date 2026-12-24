import React, { useEffect, useState } from "react";
import { ArrowRight, History, AlertTriangle } from "lucide-react";
import {
  Modal,
  Button,
  SegmentedControl,
  Stepper,
  Textarea,
  StatusBadge,
  TactileListCard,
} from "../ui";
import { getStockAdjustments } from "../../services";
import { formatDateShort, formatTime, cn } from "../../utils/format";

const QUICK_REASONS_ADD = ["Restock PBF", "Retur pasien", "Koreksi opname (+)"];
const QUICK_REASONS_SUB = ["Koreksi opname (−)", "Rusak / kedaluwarsa", "Sampel / internal"];

const PRESET_DELTAS = [10, 30, 50, 100];

function getStockStatus(stock, minStock) {
  if (stock <= 0) return { label: "Habis", tone: "danger" };
  if (stock <= Math.max(15, minStock * 0.35)) return { label: "Kritis", tone: "danger" };
  if (stock <= minStock) return { label: "Menipis", tone: "warning" };
  return { label: "Aman", tone: "success" };
}

/**
 * Tactile Quick Stock Adjustment modal using Stepper variant="card" from 03-components-tactile.png
 */
export function StockAdjustModal({ open, onClose, medicine, onConfirm }) {
  const [mode, setMode] = useState("ADD"); // "ADD" | "SUB"
  const [amount, setAmount] = useState(10);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [logs, setLogs] = useState([]);

  useEffect(() => {
    if (!open || !medicine) return;
    setMode("ADD");
    setAmount(medicine.stock <= medicine.min_stock ? 50 : 10);
    setReason("");
    setError("");
    let cancelled = false;
    getStockAdjustments(medicine.id).then((res) => {
      if (!cancelled && res.ok) setLogs(res.data.slice(0, 3));
    });
    return () => {
      cancelled = true;
    };
  }, [open, medicine]);

  if (!medicine) return null;

  const currentStock = Number(medicine.stock) || 0;
  const delta = mode === "ADD" ? Number(amount) || 0 : -(Number(amount) || 0);
  const projectedStock = currentStock + delta;
  const isNegative = projectedStock < 0;
  const currentStatus = getStockStatus(currentStock, medicine.min_stock);
  const nextStatus = getStockStatus(Math.max(0, projectedStock), medicine.min_stock);
  const quickReasons = mode === "ADD" ? QUICK_REASONS_ADD : QUICK_REASONS_SUB;

  async function handleSave(e) {
    e.preventDefault();
    if ((Number(amount) || 0) <= 0) {
      setError("Jumlah penyesuaian harus lebih dari 0.");
      return;
    }
    if (isNegative) {
      setError(`Stok tidak mencukupi (tersedia ${currentStock} ${medicine.unit}).`);
      return;
    }
    if (!reason.trim()) {
      setError("Masukkan catatan alasan penyesuaian stok.");
      return;
    }

    setSubmitting(true);
    const res = await onConfirm(medicine.id, delta, reason.trim());
    setSubmitting(false);

    if (res && !res.ok) {
      setError(res.error || "Gagal memperbarui stok.");
    } else {
      onClose?.();
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Penyesuaian Stok Cepat"
      subtitle={`${medicine.code} · ${medicine.name} ${medicine.strength}`}
      maxWidth="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Batal
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="stock-adjust-form"
            disabled={submitting || isNegative || (Number(amount) || 0) <= 0}
          >
            {submitting
              ? "Menyimpan..."
              : `Simpan (${delta > 0 ? `+${delta}` : delta} ${medicine.unit})`}
          </Button>
        </>
      }
    >
      <form id="stock-adjust-form" onSubmit={handleSave} className="space-y-5">
        {/* Mode Switcher */}
        <div className="flex justify-center">
          <SegmentedControl
            value={mode}
            onChange={(next) => {
              setMode(next);
              setReason("");
              setError("");
            }}
            options={[
              { value: "ADD", label: "Tambah (+)" },
              { value: "SUB", label: "Kurangi (−)" },
            ]}
          />
        </div>

        {/* Tactile Stepper Card (from 03-components-tactile.png) + Live Stock Preview */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-stretch">
          <Stepper
            variant="card"
            label={mode === "ADD" ? "Jumlah Masuk" : "Jumlah Keluar"}
            unit={medicine.unit}
            value={amount}
            onChange={(val) => {
              setAmount(val);
              if (error) setError("");
            }}
            min={0}
            max={mode === "SUB" ? Math.max(currentStock, 0) : 9999}
            step={1}
          />

          <div className="bg-[#F9F9F9] border border-[#EFEFEF] rounded-[20px] p-4 flex flex-col justify-between gap-3">
            <div className="text-[11px] font-medium text-[#8E8E93] tracking-wide uppercase">
              Ringkasan Stok
            </div>

            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] text-[#8E8E93]">Saat ini</div>
                <div className="font-mono text-xl font-medium text-[#5C5C60] tabular-nums">
                  {currentStock}
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#8E8E93] shrink-0" strokeWidth={1.75} />
              <div className="text-right">
                <div className="text-[11px] text-[#8E8E93]">Sesudah</div>
                <div
                  className={cn(
                    "font-mono text-2xl font-semibold tabular-nums",
                    isNegative
                      ? "text-[#B91C1C]"
                      : nextStatus.tone === "success"
                      ? "text-[#166534]"
                      : nextStatus.tone === "warning"
                      ? "text-[#A85010]"
                      : "text-[#B91C1C]"
                  )}
                >
                  {projectedStock}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EFEFEF]">
              <span className="text-[11px] text-[#8E8E93] font-mono">
                Min. {medicine.min_stock}
              </span>
              <div className="flex items-center gap-1.5">
                {currentStatus.label !== nextStatus.label && (
                  <>
                    <StatusBadge tone={currentStatus.tone} className="text-[10.5px] px-2 py-0">
                      {currentStatus.label}
                    </StatusBadge>
                    <span className="text-[10px] text-[#8E8E93]">→</span>
                  </>
                )}
                <StatusBadge tone={nextStatus.tone} className="text-[10.5px] px-2 py-0">
                  {nextStatus.label}
                </StatusBadge>
              </div>
            </div>
          </div>
        </div>

        {/* Quick Preset Amount Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11.5px] text-[#8E8E93] mr-1">Cepat:</span>
          {PRESET_DELTAS.map((val) => {
            const disabled = mode === "SUB" && val > currentStock;
            return (
              <button
                key={val}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setAmount(val);
                  if (error) setError("");
                }}
                className={cn(
                  "px-3 py-1 rounded-full font-mono text-xs font-medium transition-colors cursor-pointer",
                  amount === val
                    ? "bg-[#18181A] text-white"
                    : "bg-[#F1F1F1] text-[#141416] hover:bg-[#E5E5E5]",
                  "disabled:opacity-35 disabled:pointer-events-none"
                )}
              >
                {mode === "ADD" ? `+${val}` : `−${val}`}
              </button>
            );
          })}
        </div>

        {/* Reason Note + Quick Reason Chips */}
        <div className="space-y-2">
          <Textarea
            label="Catatan Alasan Penyesuaian *"
            placeholder={
              mode === "ADD"
                ? "Contoh: Penerimaan stok baru dari PBF Kimia Farma"
                : "Contoh: Selisih hasil stok opname mingguan"
            }
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (error) setError("");
            }}
            textareaClassName="min-h-[80px]"
          />
          <div className="flex flex-wrap gap-1.5">
            {quickReasons.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setReason(preset);
                  if (error) setError("");
                }}
                className={cn(
                  "px-2.5 py-1 rounded-full text-[11.5px] font-medium transition-colors cursor-pointer",
                  reason === preset
                    ? "bg-[#FFF3EB] text-[#A85010]"
                    : "bg-[#F5F5F5] text-[#5C5C60] hover:bg-[#EAEAEA] hover:text-[#141416]"
                )}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-[14px] bg-[#FEECEC] text-[#B91C1C] text-[12.5px] px-3.5 py-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>{error}</span>
          </div>
        )}

        {/* Recent Adjustment History for this Medicine */}
        {logs.length > 0 && (
          <div className="pt-1">
            <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#8E8E93] mb-2 px-0.5">
              <History className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Penyesuaian Terakhir</span>
            </div>
            <TactileListCard className="rounded-[16px]">
              {logs.map((entry) => (
                <div
                  key={entry.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12px]"
                >
                  <div className="min-w-0">
                    <div className="text-[#141416] truncate">{entry.reason}</div>
                    <div className="text-[11px] font-mono text-[#8E8E93] tabular-nums">
                      {formatDateShort(entry.adjusted_at)} · {formatTime(entry.adjusted_at)} ·{" "}
                      {entry.previous_stock} → {entry.new_stock}
                    </div>
                  </div>
                  <span
                    className={cn(
                      "font-mono font-semibold text-xs tabular-nums px-2 py-0.5 rounded-full shrink-0",
                      entry.delta > 0
                        ? "bg-[#EAF7EE] text-[#166534]"
                        : "bg-[#FEECEC] text-[#B91C1C]"
                    )}
                  >
                    {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                  </span>
                </div>
              ))}
            </TactileListCard>
          </div>
        )}
      </form>
    </Modal>
  );
}
