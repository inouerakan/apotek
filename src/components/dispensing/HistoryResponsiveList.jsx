import React from "react";
import { ArrowUpRight, Eye, ReceiptText, SearchX } from "lucide-react";
import { Button, Card, TransactionStatusBadge } from "../ui";
import { formatTimestampWIB } from "../../utils/platform";
import { cn } from "../../utils/format";

/**
 * HistoryResponsiveList (v2.1 — Preview-first audit flow):
 * - Desktop (`md:`): Clean audit table; clicking a row or `Preview` opens CopyPrescriptionDocument modal.
 * - Mobile (`< 768px`): Tactile Stacked Cards; tapping card or `Preview` opens bottom sheet preview.
 *   Direct `Void / Koreksi` buttons are intentionally moved inside DispensingPreviewModal.
 */
export function HistoryResponsiveList({
  logs = [],
  loading = false,
  hasActiveFilter = false,
  onResetFilter,
  onPreview,
  onOpenPrescription,
}) {
  if (loading) {
    return (
      <Card className="p-5 md:p-6 space-y-3 animate-pulse">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-16 rounded-[18px] bg-[#F5F5F5]" />
        ))}
      </Card>
    );
  }

  if (logs.length === 0) {
    return (
      <Card className="py-14 px-6 flex flex-col items-center justify-center text-center gap-2.5">
        <div className="w-12 h-12 rounded-full bg-[#F1F1F1] text-[#8E8E93] flex items-center justify-center">
          {hasActiveFilter ? (
            <SearchX className="w-5 h-5" strokeWidth={1.6} />
          ) : (
            <ReceiptText className="w-5 h-5" strokeWidth={1.6} />
          )}
        </div>
        <div className="text-[15px] font-medium text-[#141416]">
          {hasActiveFilter
            ? "Tidak ada histori yang cocok"
            : "Belum ada transaksi pengambilan"}
        </div>
        <p className="text-[12.5px] text-[#8E8E93] max-w-sm leading-relaxed">
          {hasActiveFilter
            ? "Coba ubah kata kunci pencarian, rentang tanggal, atau filter status."
            : "Setiap pengambilan obat di halaman Resep akan otomatis tercatat di sini lengkap dengan waktu WIB."}
        </p>
        {hasActiveFilter && (
          <Button variant="soft" size="sm" className="mt-1" onClick={onResetFilter}>
            Reset Filter
          </Button>
        )}
      </Card>
    );
  }

  return (
    <>
      {/* Desktop / Tablet Table (md:+) */}
      <Card className="hidden md:block p-4 lg:p-6 overflow-hidden">
        <div className="overflow-x-auto -mx-1 px-1">
          <table className="w-full border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-[#EFEFEF]">
                <th className="text-left text-[11.5px] font-medium text-[#8E8E93] pb-3 pr-3 w-[178px]">
                  Tanggal &amp; Jam (WIB)
                </th>
                <th className="text-left text-[11.5px] font-medium text-[#8E8E93] pb-3 px-2.5 w-[175px]">
                  Pasien
                </th>
                <th className="text-left text-[11.5px] font-medium text-[#8E8E93] pb-3 px-2.5">
                  Obat &amp; Qty Diambil
                </th>
                <th className="text-left text-[11.5px] font-medium text-[#8E8E93] pb-3 px-2.5 w-[140px]">
                  Sisa Setelah Ambil
                </th>
                <th className="text-left text-[11.5px] font-medium text-[#8E8E93] pb-3 px-2.5 w-[115px]">
                  Petugas
                </th>
                <th className="text-left text-[11.5px] font-medium text-[#8E8E93] pb-3 px-2.5 w-[86px]">
                  Status
                </th>
                <th className="text-right text-[11.5px] font-medium text-[#8E8E93] pb-3 pl-2.5 w-[148px]">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEFEF]">
              {logs.map((log) => {
                const isVoided = log.status === "VOIDED";
                const items = log.items || [];

                return (
                  <React.Fragment key={log.id}>
                    <tr
                      onClick={() => onPreview?.(log)}
                      className={cn(
                        "transition-colors hover:bg-[#FAFAFA] cursor-pointer",
                        isVoided && "bg-[#FDF8F8]/60 hover:bg-[#FDF2F2]/70"
                      )}
                    >
                      {/* Timestamp WIB */}
                      <td className="py-3.5 pr-3 align-top">
                        <div
                          className={cn(
                            "font-mono text-[12px] font-medium tabular-nums whitespace-nowrap",
                            isVoided ? "text-[#8E8E93] line-through" : "text-[#141416]"
                          )}
                        >
                          {formatTimestampWIB(log.dispensed_at)}
                        </div>
                        <div className="font-mono text-[11px] text-[#8E8E93] mt-0.5">
                          {log.prescription_no || "-"}
                        </div>
                      </td>

                      {/* Pasien */}
                      <td className="py-3.5 px-2.5 align-top">
                        <div
                          className={cn(
                            "text-[13.5px] font-semibold leading-snug",
                            isVoided ? "text-[#8E8E93] line-through" : "text-[#141416]"
                          )}
                        >
                          {log.patient_name}
                        </div>
                        {log.patient_identifier && (
                          <div className="font-mono text-[11px] text-[#5C5C60] mt-0.5">
                            {log.patient_identifier}
                          </div>
                        )}
                      </td>

                      {/* Obat & Qty */}
                      <td className="py-3.5 px-2.5 align-top">
                        <div className="space-y-1">
                          {items.map((it) => (
                            <div
                              key={it.id}
                              className={cn(
                                "text-[13px] flex items-baseline gap-1.5 flex-wrap",
                                isVoided ? "text-[#8E8E93] line-through" : "text-[#141416]"
                              )}
                            >
                              <span className="font-medium">{it.medicine_name}</span>
                              <span className="font-mono text-[12px] font-semibold tabular-nums text-[#5C5C60]">
                                −{it.qty_taken} {it.unit}
                              </span>
                            </div>
                          ))}
                          {log.notes && (
                            <div className="text-[11.5px] text-[#8E8E93] leading-snug pt-0.5">
                              {log.notes}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Sisa Setelah Ambil */}
                      <td className="py-3.5 px-2.5 align-top">
                        <div className="space-y-1">
                          {items.map((it) => (
                            <div
                              key={it.id}
                              className={cn(
                                "font-mono text-[12px] tabular-nums",
                                isVoided
                                  ? "text-[#8E8E93] line-through"
                                  : it.remaining_after === 0
                                  ? "text-[#A85010] font-semibold"
                                  : "text-[#5C5C60]"
                              )}
                            >
                              {it.remaining_after} {it.unit}
                            </div>
                          ))}
                        </div>
                      </td>

                      {/* Petugas */}
                      <td className="py-3.5 px-2.5 align-top text-[12.5px] text-[#5C5C60]">
                        {log.operator_name || "-"}
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-2.5 align-top">
                        <TransactionStatusBadge status={log.status} />
                      </td>

                      {/* Aksi */}
                      <td
                        className="py-3.5 pl-2.5 align-top"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenPrescription?.(log.prescription_id)}
                            title="Buka Resep"
                            aria-label="Buka Resep"
                            className="tap-clean w-8 h-8 rounded-full bg-[#F1F1F1] hover:bg-[#E5E5E5] text-[#141416] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          >
                            <ArrowUpRight className="w-4 h-4" strokeWidth={1.85} />
                          </button>

                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => onPreview?.(log)}
                            className="px-3"
                          >
                            <Eye className="w-3.5 h-3.5" strokeWidth={1.85} />
                            Preview
                          </Button>
                        </div>
                      </td>
                    </tr>

                    {isVoided && log.void_reason && (
                      <tr
                        onClick={() => onPreview?.(log)}
                        className="bg-[#FEECEC]/45 hover:bg-[#FEECEC]/65 cursor-pointer transition-colors"
                      >
                        <td colSpan={7} className="py-2.5 px-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#B91C1C]">
                            <span>
                              <strong>Alasan Void:</strong> {log.void_reason}
                            </span>
                            <span className="font-mono text-[11px] opacity-85 tabular-nums">
                              Oleh {log.voided_by || "-"} ·{" "}
                              {formatTimestampWIB(log.voided_at)}
                            </span>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Mobile Tactile Stacked Cards (< 768px) — zero horizontal overflow */}
      <div className="md:hidden space-y-3">
        {logs.map((log) => {
          const isVoided = log.status === "VOIDED";
          const items = log.items || [];

          return (
            <div
              key={log.id}
              role="button"
              tabIndex={0}
              onClick={() => onPreview?.(log)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onPreview?.(log);
                }
              }}
              className={cn(
                "tap-clean rounded-[22px] p-4 space-y-3 border shadow-[0_1px_2px_rgba(0,0,0,0.025)] cursor-pointer transition-colors",
                isVoided
                  ? "bg-[#FDF8F8] border-[#B91C1C]/15 active:bg-[#FCEEEE]"
                  : "bg-white border-[#EFEFEF] active:bg-[#F9F9F9]"
              )}
            >
              {/* Header: Timestamp + Status */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div
                    className={cn(
                      "font-mono text-[11.5px] font-medium tabular-nums",
                      isVoided ? "text-[#8E8E93] line-through" : "text-[#8E8E93]"
                    )}
                  >
                    {formatTimestampWIB(log.dispensed_at)}
                  </div>
                  <div
                    className={cn(
                      "text-[15px] font-semibold leading-snug mt-0.5 truncate",
                      isVoided ? "text-[#8E8E93] line-through" : "text-[#141416]"
                    )}
                  >
                    {log.patient_name}
                  </div>
                </div>
                <TransactionStatusBadge status={log.status} />
              </div>

              {/* Identifier & Rx No */}
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                {log.patient_identifier && (
                  <span className="px-2 py-0.5 rounded-full bg-[#F1F1F1] text-[#5C5C60]">
                    {log.patient_identifier}
                  </span>
                )}
                {log.prescription_no && (
                  <span className="text-[#8E8E93]">{log.prescription_no}</span>
                )}
                <span className="text-[#8E8E93]">· {log.operator_name}</span>
              </div>

              {/* Medicine items */}
              <div className="rounded-[16px] bg-[#F9F9F9] border border-[#EFEFEF] divide-y divide-[#EFEFEF] overflow-hidden">
                {items.map((it) => (
                  <div
                    key={it.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-[13px]"
                  >
                    <div className="min-w-0">
                      <div
                        className={cn(
                          "font-medium truncate",
                          isVoided ? "text-[#8E8E93] line-through" : "text-[#141416]"
                        )}
                      >
                        {it.medicine_name}
                      </div>
                      <div
                        className={cn(
                          "font-mono text-[11px] tabular-nums",
                          isVoided ? "text-[#8E8E93] line-through" : "text-[#8E8E93]"
                        )}
                      >
                        Sisa setelah ambil: {it.remaining_after} {it.unit}
                      </div>
                    </div>
                    <span
                      className={cn(
                        "font-mono font-semibold tabular-nums whitespace-nowrap",
                        isVoided ? "text-[#8E8E93] line-through" : "text-[#141416]"
                      )}
                    >
                      −{it.qty_taken} {it.unit}
                    </span>
                  </div>
                ))}
              </div>

              {log.notes && (
                <p className="text-[12px] text-[#5C5C60] leading-snug px-0.5">
                  Catatan: {log.notes}
                </p>
              )}

              {isVoided && log.void_reason && (
                <div className="rounded-[14px] bg-[#FEECEC] px-3 py-2.5 text-[12px] text-[#B91C1C] leading-snug space-y-0.5">
                  <div>
                    <strong>Alasan Void:</strong> {log.void_reason}
                  </div>
                  <div className="font-mono text-[11px] opacity-85 tabular-nums">
                    {log.voided_by || "-"} · {formatTimestampWIB(log.voided_at)}
                  </div>
                </div>
              )}

              {/* Touch-friendly Actions Row */}
              <div
                className="flex items-center gap-2 pt-1"
                onClick={(e) => e.stopPropagation()}
              >
                <Button
                  variant="soft"
                  className="flex-1"
                  onClick={() => onOpenPrescription?.(log.prescription_id)}
                >
                  <ArrowUpRight className="w-4 h-4" strokeWidth={1.85} />
                  Buka Resep
                </Button>
                <Button
                  variant="secondary"
                  className="flex-1"
                  onClick={() => onPreview?.(log)}
                >
                  <Eye className="w-4 h-4" strokeWidth={1.85} />
                  Preview
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
