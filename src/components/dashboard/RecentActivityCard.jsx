import React from "react";
import { Stethoscope, Pill } from "lucide-react";
import { Card, CardActionCircle, CopyTag } from "../ui";
import { formatDateShort, formatRupiah, formatTime } from "../../utils/format";

/**
 * Recent redemptions list card using stacked hairline rows (inspired by 03-components-tactile.png)
 */
export function RecentActivityCard({ items = [], onNavigateHistory }) {
  return (
    <Card className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="text-[17px] font-medium text-[#141416] tracking-[-0.01em]">
            Aktivitas Terbaru
          </h3>
          <p className="text-[12px] text-[#8E8E93] mt-0.5">Penebusan &amp; konsultasi terakhir</p>
        </div>
        <CardActionCircle onClick={onNavigateHistory} title="Lihat Semua Histori" />
      </div>

      {items.length === 0 ? (
        <div className="flex-1 flex items-center justify-center py-8 text-sm text-[#8E8E93]">
          Belum ada aktivitas penebusan
        </div>
      ) : (
        <div className="divide-y divide-[#EFEFEF] flex-1">
          {items.slice(0, 5).map((r) => {
            const firstItem = r.items?.[0];
            const extraCount = (r.items?.length || 0) - 1;
            const summary = r.is_consult_only
              ? "Hanya konsultasi dokter"
              : firstItem
              ? `${firstItem.dispensed_medicine_name} · ${firstItem.dispensed_qty} tab${
                  extraCount > 0 ? ` +${extraCount} obat` : ""
                }`
              : "Transaksi";

            return (
              <div
                key={r.id}
                className="flex items-center gap-3 py-3 first:pt-2 last:pb-1"
              >
                <div className="w-9 h-9 rounded-full bg-[#F5F5F5] text-[#141416] flex items-center justify-center shrink-0">
                  {r.is_consult_only ? (
                    <Stethoscope className="w-4 h-4 text-[#5C5C60]" strokeWidth={1.75} />
                  ) : (
                    <Pill className="w-4 h-4 text-[#E07028]" strokeWidth={1.75} />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[13.5px] font-medium text-[#141416] truncate">
                      {r.patient_name}
                    </span>
                    <CopyTag label={r.visit_label} className="text-[10px] px-2 py-0" />
                  </div>
                  <div className="text-[11.5px] text-[#8E8E93] truncate mt-0.5">{summary}</div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-[13px] font-mono font-medium text-[#141416] tabular-nums">
                    {formatRupiah(r.total_payment)}
                  </div>
                  <div className="text-[11px] font-mono text-[#8E8E93] tabular-nums mt-0.5">
                    {formatDateShort(r.redeemed_at)} · {formatTime(r.redeemed_at)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
