import React from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Card, CardActionCircle, StatusBadge } from "../ui";

/**
 * Low-stock alerts card with subtle hatched progress indicators.
 */
export function LowStockCard({ items = [], onNavigateMedicines }) {
  return (
    <Card className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="text-[17px] font-medium text-[#141416] tracking-[-0.01em]">
            Peringatan Stok
          </h3>
          <p className="text-[12px] text-[#8E8E93] mt-0.5">
            {items.length > 0
              ? `${items.length} obat perlu pemesanan ulang`
              : "Seluruh stok berada di atas batas aman"}
          </p>
        </div>
        <CardActionCircle onClick={onNavigateMedicines} title="Kelola Obat & Stok" />
      </div>

      {items.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center py-8 gap-2 text-[#166534]">
          <CheckCircle2 className="w-7 h-7" strokeWidth={1.5} />
          <span className="text-sm font-medium">Semua stok obat aman</span>
        </div>
      ) : (
        <div className="divide-y divide-[#EFEFEF] flex-1">
          {items.slice(0, 5).map((med) => {
            const isEmpty = med.stock <= 0;
            const isCritical = !isEmpty && med.stock <= Math.max(15, med.min_stock * 0.35);
            const pct = med.min_stock > 0 ? Math.min(100, (med.stock / med.min_stock) * 100) : 0;

            return (
              <div key={med.id} className="py-3 first:pt-2 last:pb-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex items-center gap-2.5">
                    <div
                      className={
                        isEmpty || isCritical
                          ? "w-8 h-8 rounded-full bg-[#FEECEC] text-[#B91C1C] flex items-center justify-center shrink-0"
                          : "w-8 h-8 rounded-full bg-[#FFF3EB] text-[#A85010] flex items-center justify-center shrink-0"
                      }
                    >
                      <AlertTriangle className="w-3.5 h-3.5" strokeWidth={1.8} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-medium text-[#141416] truncate">
                        {med.name} {med.strength}
                      </div>
                      <div className="text-[11px] text-[#8E8E93] truncate">
                        <span className="font-mono">{med.code}</span> · {med.generic_group}
                      </div>
                    </div>
                  </div>

                  <StatusBadge tone={isEmpty || isCritical ? "danger" : "warning"}>
                    {isEmpty ? "Habis" : isCritical ? "Kritis" : "Menipis"}
                  </StatusBadge>
                </div>

                {/* Tactile hatched stock vs minimum threshold bar */}
                <div className="mt-2.5 flex items-center gap-3 pl-[42px]">
                  <div className="flex-1 h-2 rounded-full bg-hatch-muted overflow-hidden">
                    <div
                      style={{ width: `${Math.max(isEmpty ? 0 : 6, pct)}%` }}
                      className={
                        isEmpty || isCritical
                          ? "h-full rounded-full bg-[#B91C1C] bg-hatch-accent"
                          : "h-full rounded-full bg-[#E07028] bg-hatch-accent"
                      }
                    />
                  </div>
                  <span className="text-[11.5px] font-mono text-[#5C5C60] tabular-nums whitespace-nowrap">
                    <strong className="text-[#141416] font-medium">{med.stock}</strong>/
                    {med.min_stock} {med.unit}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
