import React, { useState } from "react";
import { ChevronRight, ClipboardList, RotateCcw, ShoppingCart } from "lucide-react";
import { formatTimestampWIB } from "../../utils/dates";
import { cn, formatRupiah } from "../../utils/format";
import { navigate } from "../../utils/router";
import { DocumentDialog } from "../documents/DocumentDialog";
import { Card, CardActionCircle, TactileListCard } from "../ui";

export function RecentSalesCard({ sales }) {
  const [opened, setOpened] = useState(null);
  return (
    <Card className="p-5 md:p-6 flex flex-col gap-4 h-full">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[18px] font-medium tracking-[-0.015em]">Transaksi terakhir</h2>
        <CardActionCircle title="Buka histori transaksi" onClick={() => navigate("histori")} />
      </div>
      {sales.length === 0 ? (
        <p className="flex-1 flex items-center justify-center py-10 text-[13.5px] text-[#5C5C60]">Belum ada transaksi.</p>
      ) : (
        <TactileListCard>
          {sales.map((sale) => {
            const isVoided = sale.status === "VOIDED";
            const Icon = isVoided ? RotateCcw : sale.sale_type === "PRESCRIPTION" ? ClipboardList : ShoppingCart;
            return (
              <button
                key={sale.id}
                type="button"
                onClick={() => setOpened(sale)}
                className="tap-clean w-full px-4 py-3 text-left hover:bg-[#F9F9F9] transition-colors flex items-center gap-3"
              >
                <span
                  className={cn(
                    "w-9 h-9 rounded-full flex items-center justify-center shrink-0",
                    isVoided ? "bg-[#FEECEC] text-[#B91C1C]" : "bg-[#F1F1F1] text-[#5C5C60]"
                  )}
                >
                  <Icon className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-semibold truncate">{sale.patient_name ?? "Penjualan tanpa data pasien"}</span>
                  <span className="block font-mono text-[12px] text-[#5C5C60]">
                    {sale.receipt_no} · {formatTimestampWIB(sale.sold_at)}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className={cn("block font-mono text-[13px] font-medium tabular-nums", isVoided && "line-through text-[#5C5C60]")}>
                    {formatRupiah(sale.grand_total)}
                  </span>
                  {isVoided && <span className="block text-[12px] text-[#B91C1C]">Dibatalkan</span>}
                </span>
                <ChevronRight className="w-4 h-4 text-[#5C5C60] shrink-0" strokeWidth={1.75} aria-hidden="true" />
              </button>
            );
          })}
        </TactileListCard>
      )}
      {opened && <DocumentDialog title={opened.receipt_no} documents={[{ type: "RECEIPT", id: opened.id }]} onClose={() => setOpened(null)} />}
    </Card>
  );
}
