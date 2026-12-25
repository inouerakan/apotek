import React from "react";
import { ChevronRight, Pill, RotateCcw } from "lucide-react";
import {
  Card,
  CardActionCircle,
  TactileListCard,
  TransactionStatusBadge,
} from "../ui";
import { formatTimestampWIB } from "../../utils/platform";
import { cn } from "../../utils/format";

/**
 * RecentDispensingCard — Latest dispensing logs; clicking any row opens that prescription in Resep.
 */
export function RecentDispensingCard({
  logs = [],
  onOpenPrescription,
  onNavigateHistory,
}) {
  return (
    <Card className="p-5 md:p-6 flex flex-col gap-4 h-full">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[18px] font-medium tracking-[-0.015em] text-[#141416]">
          Aktivitas Pengambilan Terbaru
        </h2>
        <CardActionCircle
          title="Lihat Semua Histori"
          onClick={onNavigateHistory}
        />
      </div>

      {logs.length === 0 ? (
        <div className="flex-1 flex items-center justify-center py-10 text-sm text-[#8E8E93]">
          Belum ada aktivitas pengambilan tercatat.
        </div>
      ) : (
        <TactileListCard>
          {logs.map((log) => {
            const isVoided = log.status === "VOIDED";
            const itemsSummary = (log.items || [])
              .map((it) => `${it.medicine_name} ×${it.qty_taken}`)
              .join(", ");

            return (
              <button
                key={log.id}
                type="button"
                onClick={() => onOpenPrescription?.(log.prescription_id)}
                className="tap-clean w-full px-4 py-3.5 text-left hover:bg-[#F9F9F9] transition-colors flex items-center gap-3 cursor-pointer"
              >
                <div
                  className={cn(
                    "w-9 h-9 rounded-full flex items-center justify-center shrink-0",
                    isVoided
                      ? "bg-[#FEECEC] text-[#B91C1C]"
                      : "bg-[#FFF3EB] text-[#E07028]"
                  )}
                >
                  {isVoided ? (
                    <RotateCcw className="w-4 h-4" strokeWidth={1.85} />
                  ) : (
                    <Pill className="w-4 h-4" strokeWidth={1.85} />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={cn(
                        "text-[13.5px] font-semibold truncate",
                        isVoided
                          ? "text-[#8E8E93] line-through"
                          : "text-[#141416]"
                      )}
                    >
                      {log.patient_name}
                    </span>
                    {log.patient_identifier && (
                      <span className="font-mono text-[10.5px] text-[#5C5C60] bg-[#F1F1F1] px-1.5 py-0.5 rounded-full">
                        {log.patient_identifier}
                      </span>
                    )}
                    <TransactionStatusBadge status={log.status} />
                  </div>
                  <div className="text-[12px] text-[#5C5C60] truncate">
                    {itemsSummary || "-"}
                  </div>
                  <div className="font-mono text-[11px] text-[#8E8E93] tabular-nums">
                    {formatTimestampWIB(log.dispensed_at)} · {log.operator_name}
                  </div>
                </div>

                <ChevronRight
                  className="w-4 h-4 text-[#8E8E93] shrink-0"
                  strokeWidth={1.75}
                />
              </button>
            );
          })}
        </TactileListCard>
      )}
    </Card>
  );
}
