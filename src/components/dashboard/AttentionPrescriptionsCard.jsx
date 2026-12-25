import React from "react";
import { AlertCircle, ChevronRight } from "lucide-react";
import { Card, CardActionCircle, QuotaBadge, TactileListCard } from "../ui";

/**
 * AttentionPrescriptionsCard — Active prescriptions with items at 0 or <= 25% remaining limit.
 */
export function AttentionPrescriptionsCard({
  prescriptions = [],
  onOpenPrescription,
  onNavigatePrescriptions,
}) {
  return (
    <Card className="p-5 md:p-6 flex flex-col gap-4 h-full">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[18px] font-medium tracking-[-0.015em] text-[#141416]">
          Limit Hampir Habis
        </h2>
        <CardActionCircle
          title="Lihat Semua Resep"
          onClick={onNavigatePrescriptions}
        />
      </div>

      {prescriptions.length === 0 ? (
        <div className="flex-1 flex items-center justify-center py-10 text-center text-sm text-[#8E8E93]">
          Seluruh resep aktif masih memiliki sisa limit aman.
        </div>
      ) : (
        <TactileListCard>
          {prescriptions.map((rx) => {
            const items = rx.items || [];
            const lowItem =
              [...items].sort((a, b) => {
                const ra = a.initial_limit > 0 ? a.remaining_limit / a.initial_limit : 1;
                const rb = b.initial_limit > 0 ? b.remaining_limit / b.initial_limit : 1;
                return ra - rb;
              })[0] || null;
            const hasZero = items.some((it) => it.remaining_limit === 0);

            return (
              <button
                key={rx.id}
                type="button"
                onClick={() => onOpenPrescription?.(rx.id)}
                className="tap-clean w-full px-4 py-3.5 text-left hover:bg-[#F9F9F9] transition-colors flex items-center gap-3 cursor-pointer"
              >
                <div className="w-9 h-9 rounded-full bg-[#FFF3EB] text-[#A85010] flex items-center justify-center shrink-0">
                  <AlertCircle className="w-4 h-4" strokeWidth={1.85} />
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[13.5px] font-semibold text-[#141416] truncate">
                      {rx.patient_name}
                    </span>
                    {hasZero && (
                      <span className="text-[10.5px] font-medium text-[#A85010] bg-[#FFF3EB] px-2 py-0.5 rounded-full">
                        Ada item 0
                      </span>
                    )}
                  </div>
                  {rx.patient_identifier && (
                    <div className="font-mono text-[11px] text-[#8E8E93]">
                      {rx.patient_identifier}
                    </div>
                  )}
                  {lowItem && (
                    <div className="text-[12px] text-[#5C5C60] truncate">
                      {lowItem.medicine_name}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {lowItem && (
                    <QuotaBadge
                      remaining={lowItem.remaining_limit}
                      initial={lowItem.initial_limit}
                    />
                  )}
                  <ChevronRight
                    className="w-4 h-4 text-[#8E8E93]"
                    strokeWidth={1.75}
                  />
                </div>
              </button>
            );
          })}
        </TactileListCard>
      )}
    </Card>
  );
}
