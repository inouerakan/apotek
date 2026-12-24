import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  Search,
  ChevronDown,
  ChevronUp,
  Stethoscope,
  Pill,
  RefreshCw,
  ReceiptText,
  X,
} from "lucide-react";
import {
  Button,
  Card,
  CopyTag,
  DatePickerField,
  KpiBadge,
  PillInput,
  SegmentedControl,
  TactileListCard,
} from "../components/ui";
import { getRedemptions } from "../services";
import {
  formatDateShort,
  formatRupiah,
  formatTime,
  toISODate,
  cn,
} from "../utils/format";

const PAYMENT_COLORS = {
  CASH: "#A85010",
  TRF: "#E07028",
  QRIS: "#F8A870",
};

function escapeCsvCell(value) {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function History({ onNotify }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("ALL"); // "ALL" | "CASH" | "TRF" | "QRIS" | "SPLIT"
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [expandedId, setExpandedId] = useState(null);

  const showToast = useCallback(
    (msg, tone = "success") => {
      onNotify?.(msg, tone);
    },
    [onNotify]
  );

  const fetchRows = useCallback(async () => {
    setLoading(true);
    const res = await getRedemptions({
      search,
      startDate,
      endDate,
      paymentMethod,
    });
    if (res.ok) setRows(res.data);
    else showToast(res.error || "Gagal memuat histori transaksi.", "error");
    setLoading(false);
  }, [search, startDate, endDate, paymentMethod, showToast]);

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  const summary = useMemo(() => {
    let totalRevenue = 0;
    const breakdown = { CASH: 0, TRF: 0, QRIS: 0 };
    let splitCount = 0;
    let consultOnlyCount = 0;

    for (const r of rows) {
      totalRevenue += Number(r.total_payment) || 0;
      if ((r.payments?.length || 0) > 1) splitCount++;
      if (r.is_consult_only) consultOnlyCount++;
      for (const p of r.payments || []) {
        if (breakdown[p.method] !== undefined) {
          breakdown[p.method] += Number(p.amount) || 0;
        }
      }
    }

    return {
      totalRevenue,
      txCount: rows.length,
      breakdown,
      splitCount,
      consultOnlyCount,
    };
  }, [rows]);

  const breakdownTotal =
    summary.breakdown.CASH + summary.breakdown.TRF + summary.breakdown.QRIS;

  const hasFilters = Boolean(search || startDate || endDate || paymentMethod !== "ALL");

  function clearFilters() {
    setSearch("");
    setStartDate("");
    setEndDate("");
    setPaymentMethod("ALL");
  }

  function handleExportCsv() {
    if (rows.length === 0) {
      showToast("Tidak ada data untuk diekspor.", "error");
      return;
    }

    const headers = [
      "Tanggal",
      "Waktu",
      "Kode Kunjungan",
      "Sesi",
      "Kode Pasien",
      "Nama Pasien",
      "Tipe",
      "Obat Ditebus",
      "Biaya Konsul (Rp)",
      "Metode Pembayaran",
      "Split Payment",
      "Total Pembayaran (Rp)",
    ];

    const lines = [headers.map(escapeCsvCell).join(",")];

    for (const r of rows) {
      const datePart = String(r.redeemed_at).slice(0, 10);
      const timePart = formatTime(r.redeemed_at);
      const medSummary = r.is_consult_only
        ? "Hanya Konsul"
        : (r.items || [])
            .map(
              (it) =>
                `${it.dispensed_medicine_name} x${it.dispensed_qty} (potong ${it.quota_deducted}, sisa ${it.remaining_after})`
            )
            .join("; ");
      const paySummary = (r.payments || [])
        .map((p) => `${p.method}: ${p.amount}`)
        .join(" + ");
      const isSplit = (r.payments?.length || 0) > 1 ? "Ya" : "Tidak";

      const cells = [
        datePart,
        timePart,
        r.visit_label,
        r.session_note || "",
        r.patient_code,
        r.patient_name,
        r.is_consult_only ? "Hanya Konsul" : "Penebusan Obat",
        medSummary,
        r.consultation_fee || 0,
        paySummary,
        isSplit,
        r.total_payment || 0,
      ];
      lines.push(cells.map(escapeCsvCell).join(","));
    }

    // Add UTF-8 BOM so Excel / Calc recognizes encoding cleanly
    const csvContent = "\uFEFF" + lines.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const rangeTag =
      startDate || endDate
        ? `${startDate || "awal"}_${endDate || "akhir"}`
        : toISODate(new Date());
    link.href = url;
    link.download = `histori-apotek-${rangeTag}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showToast(`${rows.length} transaksi diekspor ke CSV.`);
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[28px] md:text-[30px] font-medium tracking-[-0.025em] text-[#141416] leading-tight">
            Histori &amp; Keuangan
          </h1>
          <span className="text-[12.5px] font-mono text-[#8E8E93] tabular-nums">
            {summary.txCount} transaksi
          </span>
        </div>

        <Button
          variant="primary"
          onClick={handleExportCsv}
          disabled={rows.length === 0}
        >
          <Download className="w-4 h-4" strokeWidth={1.8} />
          Export CSV
        </Button>
      </div>

      {/* Summary Strip directly on warm canvas */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-5 xl:gap-6 px-0.5">
        <div className="flex flex-col gap-1.5 min-w-0">
          <span className="text-[13px] text-[#5C5C60]">
            Total Pendapatan (Filter)
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[22px] xl:text-[26px] 2xl:text-[28px] font-medium font-mono text-[#141416] tabular-nums tracking-[-0.02em] leading-none whitespace-nowrap">
              {formatRupiah(summary.totalRevenue)}
            </span>
            <KpiBadge icon={ReceiptText}>{summary.txCount} Tx</KpiBadge>
          </div>
        </div>

        <div className="flex flex-col gap-1.5 min-w-0">
          <span className="text-[13px] text-[#5C5C60] inline-flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: PAYMENT_COLORS.CASH }}
            />
            CASH
          </span>
          <div className="font-mono text-[20px] xl:text-[24px] font-medium text-[#141416] tabular-nums leading-none whitespace-nowrap">
            {formatRupiah(summary.breakdown.CASH)}
          </div>
        </div>

        <div className="flex flex-col gap-1.5 min-w-0">
          <span className="text-[13px] text-[#5C5C60] inline-flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: PAYMENT_COLORS.TRF }}
            />
            TRF (Transfer)
          </span>
          <div className="font-mono text-[20px] xl:text-[24px] font-medium text-[#141416] tabular-nums leading-none whitespace-nowrap">
            {formatRupiah(summary.breakdown.TRF)}
          </div>
        </div>

        <div className="flex flex-col gap-1.5 min-w-0">
          <span className="text-[13px] text-[#5C5C60] inline-flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: PAYMENT_COLORS.QRIS }}
            />
            QRIS
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[20px] xl:text-[24px] font-medium text-[#141416] tabular-nums leading-none whitespace-nowrap">
              {formatRupiah(summary.breakdown.QRIS)}
            </span>
            {summary.splitCount > 0 && (
              <KpiBadge tone="warning">{summary.splitCount} Split</KpiBadge>
            )}
          </div>
        </div>
      </section>

      {/* Main White Card Container */}
      <Card className="p-5 md:p-6 space-y-5">
        {/* Mini hatched proportion bar reflecting active filter */}
        {breakdownTotal > 0 && (
          <div className="flex items-stretch gap-1 h-2.5 rounded-full overflow-hidden">
            {["CASH", "TRF", "QRIS"].map((key) => {
              const amount = summary.breakdown[key];
              if (amount <= 0) return null;
              return (
                <div
                  key={key}
                  style={{
                    flexGrow: amount,
                    flexBasis: 0,
                    backgroundColor: PAYMENT_COLORS[key],
                  }}
                  title={`${key}: ${formatRupiah(amount)} (${Math.round(
                    (amount / breakdownTotal) * 100
                  )}%)`}
                  className="bg-hatch-accent rounded-full transition-all duration-300"
                />
              );
            })}
          </div>
        )}

        {/* Filters Row */}
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-[172px]">
              <DatePickerField
                label="Dari Tanggal"
                value={startDate}
                onChange={setStartDate}
              />
            </div>
            <div className="w-[172px]">
              <DatePickerField
                label="Sampai Tanggal"
                value={endDate}
                onChange={setEndDate}
              />
            </div>
            <div className="w-full sm:w-[270px]">
              <PillInput
                label="Pencarian"
                leftIcon={Search}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Nama, L001, C1-L001, obat..."
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <SegmentedControl
              value={paymentMethod}
              onChange={setPaymentMethod}
              options={[
                { value: "ALL", label: "Semua" },
                { value: "CASH", label: "CASH" },
                { value: "TRF", label: "TRF" },
                { value: "QRIS", label: "QRIS" },
                { value: "SPLIT", label: "Split" },
              ]}
            />
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <X className="w-3.5 h-3.5" />
                Reset
              </Button>
            )}
          </div>
        </div>

        {/* Chronological Table */}
        <div className="overflow-x-auto -mx-2 px-2">
          <table className="w-full border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-[#EFEFEF]">
                <th className="text-left text-[12px] font-medium text-[#8E8E93] pb-3 pl-3 pr-2 w-[160px]">
                  Tanggal &amp; Kode
                </th>
                <th className="text-left text-[12px] font-medium text-[#8E8E93] pb-3 px-2.5 w-[150px]">
                  Pasien
                </th>
                <th className="text-left text-[12px] font-medium text-[#8E8E93] pb-3 px-2.5">
                  Ringkasan Obat Ditebus
                </th>
                <th className="text-right text-[12px] font-medium text-[#8E8E93] pb-3 px-2.5 w-[108px]">
                  Konsul
                </th>
                <th className="text-left text-[12px] font-medium text-[#8E8E93] pb-3 px-2.5 w-[132px]">
                  Metode
                </th>
                <th className="text-right text-[12px] font-medium text-[#8E8E93] pb-3 px-2.5 w-[124px]">
                  Total
                </th>
                <th className="w-8 pb-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEFEF]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-[#8E8E93]">
                    Memuat histori transaksi...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 text-center">
                    <div className="flex flex-col items-center gap-2.5">
                      <div className="w-11 h-11 rounded-full bg-[#F1F1F1] text-[#8E8E93] flex items-center justify-center">
                        <ReceiptText className="w-5 h-5" strokeWidth={1.6} />
                      </div>
                      <div className="text-sm font-medium text-[#141416]">
                        Tidak ada transaksi yang cocok
                      </div>
                      <p className="text-xs text-[#8E8E93]">
                        Coba sesuaikan rentang tanggal, kata kunci, atau filter metode bayar.
                      </p>
                      {hasFilters && (
                        <Button
                          variant="soft"
                          size="sm"
                          className="mt-1"
                          onClick={clearFilters}
                        >
                          Reset Filter
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const isExpanded = expandedId === r.id;
                  const isSplit = (r.payments?.length || 0) > 1;
                  const firstItem = r.items?.[0];
                  const extraCount = (r.items?.length || 0) - 1;
                  const hasSub = (r.items || []).some(
                    (it) =>
                      it.dispensed_qty !== it.quota_deducted ||
                      !it.dispensed_medicine_name
                        .toLowerCase()
                        .startsWith(it.prescribed_name.split(" ")[0].toLowerCase())
                  );

                  return (
                    <React.Fragment key={r.id}>
                      <tr
                        onClick={() =>
                          setExpandedId((prev) => (prev === r.id ? null : r.id))
                        }
                        className={cn(
                          "cursor-pointer transition-colors hover:bg-[#F9F9F9]",
                          isExpanded && "bg-[#F9F9F9]"
                        )}
                      >
                        {/* Tanggal & Kode */}
                        <td className="py-3.5 pl-3 pr-3 align-top">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <CopyTag label={r.visit_label} />
                            {r.session_note &&
                              r.session_note !== r.visit_label &&
                              r.session_note !== "Konsul" && (
                                <span className="text-[11px] text-[#8E8E93] bg-[#F1F1F1] px-2 py-0.5 rounded-full">
                                  {r.session_note}
                                </span>
                              )}
                          </div>
                          <div className="font-mono text-[11.5px] text-[#8E8E93] tabular-nums mt-1">
                            {formatDateShort(r.redeemed_at)} 2026 ·{" "}
                            {formatTime(r.redeemed_at)}
                          </div>
                        </td>

                        {/* Pasien */}
                        <td className="py-3.5 px-3 align-top">
                          <div className="text-[13.5px] font-medium text-[#141416]">
                            {r.patient_name}
                          </div>
                          <div className="font-mono text-[11.5px] text-[#8E8E93] mt-0.5">
                            {r.patient_code}
                          </div>
                        </td>

                        {/* Ringkasan Obat */}
                        <td className="py-3.5 px-3 align-top">
                          {r.is_consult_only ? (
                            <span className="inline-flex items-center gap-1.5 text-[13px] text-[#5C5C60]">
                              <Stethoscope className="w-3.5 h-3.5 text-[#8E8E93]" />
                              Hanya konsultasi dokter
                            </span>
                          ) : firstItem ? (
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap text-[13.5px] text-[#141416]">
                                <Pill className="w-3.5 h-3.5 text-[#E07028] shrink-0" />
                                <span className="font-medium">
                                  {firstItem.dispensed_medicine_name}
                                </span>
                                <span className="font-mono text-[12px] text-[#5C5C60]">
                                  ×{firstItem.dispensed_qty}
                                </span>
                                {extraCount > 0 && (
                                  <span className="text-[11px] font-mono bg-[#F1F1F1] text-[#5C5C60] px-1.5 py-0.5 rounded-full">
                                    +{extraCount} obat
                                  </span>
                                )}
                                {hasSub && (
                                  <span className="inline-flex items-center gap-0.5 text-[10.5px] font-medium px-1.5 py-0.5 rounded-full bg-[#FFF3EB] text-[#A85010]">
                                    <RefreshCw className="w-2.5 h-2.5" />
                                    Sub
                                  </span>
                                )}
                              </div>
                              <div className="text-[11.5px] text-[#8E8E93] mt-0.5 font-mono">
                                Potong kuota {firstItem.quota_deducted} · sisa{" "}
                                {firstItem.remaining_after}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[13px] text-[#8E8E93]">-</span>
                          )}
                        </td>

                        {/* Biaya Konsul */}
                        <td className="py-3.5 px-3 align-top text-right font-mono text-[13px] tabular-nums text-[#5C5C60]">
                          {r.consultation_fee > 0
                            ? formatRupiah(r.consultation_fee)
                            : "—"}
                        </td>

                        {/* Metode Bayar */}
                        <td className="py-3.5 px-3 align-top">
                          <div className="flex flex-wrap items-center gap-1">
                            {isSplit && (
                              <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-[#FFF3EB] text-[#A85010]">
                                Split
                              </span>
                            )}
                            {(r.payments || []).map((p, idx) => (
                              <span
                                key={`${p.method}-${idx}`}
                                className="inline-flex items-center gap-1 font-mono text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#F1F1F1] text-[#141416]"
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full"
                                  style={{
                                    backgroundColor:
                                      PAYMENT_COLORS[p.method] || "#5C5C60",
                                  }}
                                />
                                {p.method}
                              </span>
                            ))}
                          </div>
                        </td>

                        {/* Total */}
                        <td className="py-3.5 px-3 align-top text-right">
                          <span className="font-mono text-[14px] font-semibold text-[#141416] tabular-nums">
                            {formatRupiah(r.total_payment)}
                          </span>
                        </td>

                        {/* Expand chevron */}
                        <td className="py-3.5 pr-3 align-top text-right text-[#8E8E93]">
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4 inline" />
                          ) : (
                            <ChevronDown className="w-4 h-4 inline" />
                          )}
                        </td>
                      </tr>

                      {/* Expanded Transaction Detail Row */}
                      {isExpanded && (
                        <tr className="bg-[#F9F9F9]">
                          <td colSpan={7} className="px-4 pb-5 pt-2">
                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                              {/* Item breakdown */}
                              <div className="lg:col-span-8 space-y-2">
                                <div className="text-[11.5px] font-medium text-[#8E8E93] uppercase tracking-wider px-1">
                                  Rincian Item Transaksi
                                </div>
                                <TactileListCard className="rounded-[18px]">
                                  {r.consultation_fee > 0 && (
                                    <div className="px-4 py-3 flex items-center justify-between text-[13px]">
                                      <span className="inline-flex items-center gap-2 text-[#141416]">
                                        <Stethoscope className="w-4 h-4 text-[#5C5C60]" />
                                        Biaya Konsultasi Dokter
                                      </span>
                                      <span className="font-mono font-medium text-[#141416] tabular-nums">
                                        {formatRupiah(r.consultation_fee)}
                                      </span>
                                    </div>
                                  )}
                                  {r.is_consult_only && r.items?.length === 0 ? null : (
                                    (r.items || []).map((it, idx) => {
                                      const isSub =
                                        it.dispensed_qty !== it.quota_deducted ||
                                        !it.dispensed_medicine_name
                                          .toLowerCase()
                                          .startsWith(
                                            it.prescribed_name
                                              .split(" ")[0]
                                              .toLowerCase()
                                          );
                                      return (
                                        <div
                                          key={`${it.prescription_item_id}-${idx}`}
                                          className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]"
                                        >
                                          <div className="min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                              <span className="font-medium text-[#141416]">
                                                {it.dispensed_medicine_name}
                                              </span>
                                              {isSub && (
                                                <span className="inline-flex items-center gap-1 text-[10.5px] font-medium px-2 py-0.5 rounded-full bg-[#FFF3EB] text-[#A85010]">
                                                  <RefreshCw className="w-2.5 h-2.5" />
                                                  Substitusi dari {it.prescribed_name}
                                                </span>
                                              )}
                                            </div>
                                            <div className="font-mono text-[11.5px] text-[#8E8E93] mt-0.5 tabular-nums">
                                              Qty fisik:{" "}
                                              <strong className="text-[#5C5C60]">
                                                {it.dispensed_qty}
                                              </strong>{" "}
                                              · Potong kuota:{" "}
                                              <strong className="text-[#5C5C60]">
                                                {it.quota_deducted}
                                              </strong>{" "}
                                              · Sisa sesudah:{" "}
                                              <strong className="text-[#A85010]">
                                                {it.remaining_after}
                                              </strong>
                                            </div>
                                          </div>

                                          <span className="font-mono font-medium text-[#141416] tabular-nums">
                                            {formatRupiah(it.subtotal)}
                                          </span>
                                        </div>
                                      );
                                    })
                                  )}
                                </TactileListCard>
                              </div>

                              {/* Payment split breakdown */}
                              <div className="lg:col-span-4 space-y-2">
                                <div className="text-[11.5px] font-medium text-[#8E8E93] uppercase tracking-wider px-1">
                                  Pecahan Pembayaran
                                </div>
                                <TactileListCard className="rounded-[18px]">
                                  {(r.payments || []).map((p, idx) => (
                                    <div
                                      key={`${p.method}-${idx}`}
                                      className="px-4 py-3 flex items-center justify-between text-[13px]"
                                    >
                                      <span className="inline-flex items-center gap-2 font-mono font-medium text-[#141416]">
                                        <span
                                          className="w-2.5 h-2.5 rounded-full"
                                          style={{
                                            backgroundColor:
                                              PAYMENT_COLORS[p.method] || "#5C5C60",
                                          }}
                                        />
                                        {p.method}
                                      </span>
                                      <span className="font-mono font-medium text-[#141416] tabular-nums">
                                        {formatRupiah(p.amount)}
                                      </span>
                                    </div>
                                  ))}
                                  <div className="px-4 py-3 bg-[#F7F7F7] flex items-center justify-between text-[13px]">
                                    <span className="font-medium text-[#5C5C60]">
                                      Total Diterima
                                    </span>
                                    <span className="font-mono font-semibold text-[#141416] tabular-nums">
                                      {formatRupiah(r.total_payment)}
                                    </span>
                                  </div>
                                </TactileListCard>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
