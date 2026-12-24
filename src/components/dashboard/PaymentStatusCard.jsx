import React from "react";
import { Card, CardActionCircle } from "../ui";
import { formatRupiah } from "../../utils/format";

const SEGMENTS = [
  { key: "CASH", label: "CASH", color: "#A85010" },
  { key: "TRF", label: "TRF", color: "#E07028" },
  { key: "QRIS", label: "QRIS", color: "#F8A870" },
];

/**
 * Payment breakdown card matching "Order Status" in 01-layout-fullpage.png:
 * Soft summary pill bar + 3 hatched terracotta rounded blocks + legend amounts.
 */
export function PaymentStatusCard({
  breakdown = { CASH: 0, TRF: 0, QRIS: 0 },
  txCount = 0,
  splitCount = 0,
  onNavigateHistory,
}) {
  const total = SEGMENTS.reduce((sum, s) => sum + (Number(breakdown[s.key]) || 0), 0);

  return (
    <Card className="flex flex-col h-full justify-between">
      <div>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[17px] font-medium text-[#141416] tracking-[-0.01em]">
            Metode Pembayaran
          </h3>
          {splitCount > 0 && (
            <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[#FFF3EB] text-[#A85010] whitespace-nowrap">
              {splitCount} Split
            </span>
          )}
        </div>

        {/* Soft summary pill bar with circular arrow action */}
        <div className="mt-4 bg-[#F7F7F7] rounded-full pl-5 pr-1.5 py-1.5 flex items-center justify-between gap-3">
          <div className="text-[13.5px] text-[#5C5C60]">
            Total Transaksi:{" "}
            <span className="font-mono font-semibold text-[#141416] tabular-nums ml-1">
              {txCount}
            </span>
          </div>
          <CardActionCircle
            onClick={onNavigateHistory}
            title="Lihat Histori Pembayaran"
            variant="white"
          />
        </div>

        {/* Segmented terracotta diagonal-hatch blocks */}
        <div className="mt-5 flex items-stretch gap-1.5 h-[108px]">
          {total === 0 ? (
            <div className="w-full h-full rounded-[16px] bg-hatch-muted flex items-center justify-center text-xs text-[#8E8E93]">
              Belum ada pembayaran pada periode ini
            </div>
          ) : (
            SEGMENTS.map((seg) => {
              const amount = Number(breakdown[seg.key]) || 0;
              const pct = (amount / total) * 100;
              if (amount <= 0) return null;
              return (
                <div
                  key={seg.key}
                  style={{
                    flexGrow: Math.max(pct, 16),
                    flexBasis: 0,
                    backgroundColor: seg.color,
                  }}
                  title={`${seg.label}: ${formatRupiah(amount)} (${Math.round(pct)}%)`}
                  className="bg-hatch-accent rounded-[16px] h-full p-2.5 flex flex-col justify-end transition-all duration-300 relative group overflow-hidden min-w-[44px]"
                >
                  <span className="text-[11px] font-mono font-semibold text-white/95 drop-shadow-[0_1px_1px_rgba(0,0,0,0.12)] leading-none">
                    {Math.round(pct)}%
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Bottom 3-column legend matching 01-layout-fullpage.png */}
      <div className="grid grid-cols-3 gap-2 pt-5">
        {SEGMENTS.map((seg) => {
          const amount = Number(breakdown[seg.key]) || 0;
          return (
            <div key={seg.key} className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="text-[11.5px] xl:text-[12px] text-[#5C5C60] truncate">
                  {seg.label}
                </span>
              </div>
              <div className="text-[12px] xl:text-[13px] font-mono font-medium text-[#141416] tabular-nums mt-1 whitespace-nowrap">
                {formatRupiah(amount)}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
