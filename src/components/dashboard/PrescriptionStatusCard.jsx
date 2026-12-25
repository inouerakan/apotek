import React from "react";
import { Card, CardActionCircle } from "../ui";

const SEGMENTS = [
  { key: "ACTIVE", label: "Aktif", color: "#A85010" },
  { key: "EXHAUSTED", label: "Habis", color: "#E07028" },
  { key: "EXPIRED", label: "Kedaluwarsa", color: "#F8A870" },
];

/**
 * PrescriptionStatusCard — Matches "Order Status" hatched segmented bar in 01-layout-fullpage.png.
 */
export function PrescriptionStatusCard({
  breakdown = { ACTIVE: 0, EXHAUSTED: 0, EXPIRED: 0, ARCHIVED: 0 },
  totalPrescriptions = 0,
  onNavigatePrescriptions,
}) {
  const activeCount = Number(breakdown.ACTIVE) || 0;
  const exhaustedCount = Number(breakdown.EXHAUSTED) || 0;
  const expiredCount = Number(breakdown.EXPIRED) || 0;
  const archivedCount = Number(breakdown.ARCHIVED) || 0;

  const mainTotal = activeCount + exhaustedCount + expiredCount;

  return (
    <Card className="p-5 md:p-6 flex flex-col justify-between gap-5 h-full">
      <div className="space-y-4">
        <h2 className="text-[18px] font-medium tracking-[-0.015em] text-[#141416]">
          Status Resep
        </h2>

        {/* Soft callout pill matching "New Orders: 120 ↗" */}
        <div className="rounded-full bg-[#F9F9F9] border border-[#EFEFEF] pl-5 pr-2 py-2 flex items-center justify-between gap-3">
          <div className="text-[14px] text-[#5C5C60]">
            Total Resep:{" "}
            <strong className="font-mono text-[16px] font-semibold text-[#141416] tabular-nums ml-1">
              {totalPrescriptions}
            </strong>
          </div>
          <CardActionCircle
            title="Buka Halaman Resep"
            variant="white"
            onClick={onNavigatePrescriptions}
          />
        </div>
      </div>

      {/* Hatched Segmented Bar (Terracotta scale) */}
      <div className="space-y-4">
        {mainTotal > 0 ? (
          <div className="flex items-stretch gap-1.5 h-[88px] md:h-[104px]">
            {SEGMENTS.map((seg) => {
              const count = Number(breakdown[seg.key]) || 0;
              if (count <= 0) return null;
              const pct = Math.round((count / mainTotal) * 100);
              return (
                <div
                  key={seg.key}
                  style={{
                    flexGrow: count,
                    flexBasis: 0,
                    backgroundColor: seg.color,
                  }}
                  title={`${seg.label}: ${count} resep (${pct}%)`}
                  className="bg-hatch-accent rounded-[18px] min-w-[24px] transition-all duration-300"
                />
              );
            })}
          </div>
        ) : (
          <div className="h-[88px] rounded-[18px] bg-hatch-muted flex items-center justify-center text-xs text-[#8E8E93]">
            Belum ada data resep aktif
          </div>
        )}

        {/* Legend Row */}
        <div className="grid grid-cols-3 gap-3 pt-1">
          {SEGMENTS.map((seg) => {
            const count = Number(breakdown[seg.key]) || 0;
            return (
              <div key={seg.key} className="space-y-1 min-w-0">
                <div className="flex items-center gap-1.5 text-[11.5px] text-[#5C5C60]">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span className="truncate">{seg.label}</span>
                </div>
                <div className="font-mono text-[20px] font-medium text-[#141416] tabular-nums leading-none">
                  {count}
                </div>
              </div>
            );
          })}
        </div>

        {archivedCount > 0 && (
          <div className="pt-2.5 border-t border-[#EFEFEF] flex items-center justify-between text-[12px] text-[#8E8E93]">
            <span>Diarsipkan (nonaktif)</span>
            <span className="font-mono font-medium text-[#5C5C60] tabular-nums">
              {archivedCount} resep
            </span>
          </div>
        )}
      </div>
    </Card>
  );
}
