import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  Search,
  ClipboardList,
  ClipboardPlus,
  CheckCircle2,
  Clock,
  Pill,
  FileText,
} from "lucide-react";
import {
  Button,
  Card,
  CopyTag,
  KpiBadge,
  PillInput,
  QuotaBadge,
  SegmentedControl,
  StatusBadge,
} from "../components/ui";
import { ConsultationModal } from "../components/prescriptions/ConsultationModal";
import { RedemptionModal } from "../components/prescriptions/RedemptionModal";
import { getPrescriptions } from "../services";
import { formatDateMedium, formatRupiah, cn } from "../utils/format";

export function Prescriptions({ onDataChange, onNotify }) {
  const [allPrescriptions, setAllPrescriptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("ACTIVE"); // "ACTIVE" | "COMPLETED"
  const [search, setSearch] = useState("");

  // Modals
  const [consultOpen, setConsultOpen] = useState(false);
  const [redeemTarget, setRedeemTarget] = useState(null);

  const showToast = useCallback(
    (msg, tone = "success") => {
      onNotify?.(msg, tone);
    },
    [onNotify]
  );

  const fetchPrescriptions = useCallback(async () => {
    setLoading(true);
    const res = await getPrescriptions({ status: "ALL", search: "" });
    if (res.ok) setAllPrescriptions(res.data);
    else showToast(res.error || "Gagal memuat data resep.", "error");
    setLoading(false);
  }, [showToast]);

  useEffect(() => {
    fetchPrescriptions();
  }, [fetchPrescriptions]);

  const stats = useMemo(() => {
    let active = 0;
    let completed = 0;
    let remainingTabs = 0;
    let totalCopies = 0;

    for (const rx of allPrescriptions) {
      totalCopies += rx.redemption_count || 0;
      if (rx.status === "ACTIVE") {
        active++;
        remainingTabs += rx.items.reduce(
          (sum, it) => sum + (Number(it.remaining_qty) || 0),
          0
        );
      } else {
        completed++;
      }
    }

    return { active, completed, remainingTabs, totalCopies };
  }, [allPrescriptions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allPrescriptions.filter((rx) => {
      if (rx.status !== tab) return false;
      if (q) {
        const itemsText = rx.items
          .map((i) => `${i.prescribed_name} ${i.generic_group}`)
          .join(" ");
        const hay = `${rx.patient_code} ${rx.patient_name} ${itemsText} ${
          rx.doctor_notes || ""
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allPrescriptions, tab, search]);

  async function handleSuccess(msg) {
    await fetchPrescriptions();
    onDataChange?.();
    showToast(msg);
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[28px] md:text-[30px] font-medium tracking-[-0.025em] text-[#141416] leading-tight">
            Resep &amp; Penebusan
          </h1>
          <span className="text-[12.5px] font-mono text-[#8E8E93] tabular-nums">
            {stats.active} aktif · {stats.completed} selesai
          </span>
        </div>

        <Button variant="primary" onClick={() => setConsultOpen(true)}>
          <Plus className="w-4 h-4" strokeWidth={2} />
          Konsultasi &amp; Resep Baru
        </Button>
      </div>

      {/* KPI Strip directly on warm canvas */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-5 lg:gap-6 px-0.5">
        <button
          type="button"
          onClick={() => setTab("ACTIVE")}
          className="flex flex-col gap-1.5 text-left cursor-pointer group focus:outline-none"
        >
          <span className="text-[13px] text-[#5C5C60] group-hover:text-[#141416] transition-colors">
            Resep Aktif
          </span>
          <div className="flex items-center gap-2.5">
            <span className="text-[26px] md:text-[28px] font-medium font-mono text-[#141416] tabular-nums leading-none">
              {stats.active}
            </span>
            <KpiBadge icon={Clock} tone={stats.active > 0 ? "warning" : "white"}>
              Ada Sisa
            </KpiBadge>
          </div>
        </button>

        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] text-[#5C5C60]">Total Sisa Kuota</span>
          <div className="flex items-center gap-2.5">
            <span className="text-[26px] md:text-[28px] font-medium font-mono text-[#141416] tabular-nums leading-none">
              {stats.remainingTabs}
            </span>
            <KpiBadge icon={Pill}>Tablet</KpiBadge>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] text-[#5C5C60]">Copy Resep Tercatat</span>
          <div className="flex items-center gap-2.5">
            <span className="text-[26px] md:text-[28px] font-medium font-mono text-[#141416] tabular-nums leading-none">
              {stats.totalCopies}
            </span>
            <KpiBadge>C1+</KpiBadge>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setTab("COMPLETED")}
          className="flex flex-col gap-1.5 text-left cursor-pointer group focus:outline-none"
        >
          <span className="text-[13px] text-[#5C5C60] group-hover:text-[#141416] transition-colors">
            Resep Selesai
          </span>
          <div className="flex items-center gap-2.5">
            <span className="text-[26px] md:text-[28px] font-medium font-mono text-[#141416] tabular-nums leading-none">
              {stats.completed}
            </span>
            <KpiBadge icon={CheckCircle2} tone="success">
              Kuota 0
            </KpiBadge>
          </div>
        </button>
      </section>

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5">
        <SegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { value: "ACTIVE", label: "Resep Aktif", count: stats.active },
            { value: "COMPLETED", label: "Selesai", count: stats.completed },
          ]}
          className="bg-white p-1.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] self-start"
        />

        <div className="w-full md:w-[340px]">
          <PillInput
            leftIcon={Search}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari pasien (L001), nama, atau obat..."
            inputClassName="bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
          />
        </div>
      </div>

      {/* Prescriptions Grid */}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-56 rounded-[24px] bg-white/70" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="py-14 flex flex-col items-center justify-center text-center">
          <div className="w-12 h-12 rounded-full bg-[#F1F1F1] text-[#8E8E93] flex items-center justify-center mb-3">
            <ClipboardList className="w-5 h-5" strokeWidth={1.6} />
          </div>
          <div className="text-[15px] font-medium text-[#141416]">
            {tab === "ACTIVE"
              ? "Tidak ada resep aktif yang cocok"
              : "Belum ada arsip resep selesai"}
          </div>
          <p className="text-xs text-[#8E8E93] mt-1 max-w-sm">
            {search
              ? "Coba ubah kata kunci pencarian pasien atau obat."
              : "Tambahkan konsultasi & resep baru untuk mulai mencatat kuota penebusan."}
          </p>
          {search && (
            <Button
              variant="soft"
              size="sm"
              className="mt-4"
              onClick={() => setSearch("")}
            >
              Reset Pencarian
            </Button>
          )}
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          {filtered.map((rx) => {
            const totalRemaining = rx.items.reduce(
              (sum, it) => sum + (Number(it.remaining_qty) || 0),
              0
            );
            const nextLabel = `C${(rx.redemption_count || 0) + 1}`;
            const isCompleted = rx.status === "COMPLETED";

            return (
              <Card key={rx.id} className="flex flex-col justify-between gap-4 p-5 md:p-6">
                <div className="space-y-4">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[#18181A] text-white">
                          {rx.patient_code}
                        </span>
                        <h3 className="text-[16px] font-semibold text-[#141416] truncate">
                          {rx.patient_name}
                        </h3>
                      </div>
                      <div className="text-[12px] text-[#8E8E93] mt-1 font-mono tabular-nums">
                        Konsul {formatDateMedium(rx.consultation_date)}
                        {rx.consultation_fee > 0
                          ? ` · ${formatRupiah(rx.consultation_fee)}`
                          : ""}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <CopyTag
                        label={
                          rx.redemption_count > 0
                            ? `C${rx.redemption_count}`
                            : "Baru"
                        }
                        className="bg-[#F1F1F1] text-[#5C5C60]"
                      />
                      <StatusBadge tone={isCompleted ? "success" : "warning"}>
                        {isCompleted ? "Selesai" : "Aktif"}
                      </StatusBadge>
                    </div>
                  </div>

                  {/* Medicine Quota Items (tactile hairline list) */}
                  <div className="rounded-[18px] border border-[#EFEFEF] divide-y divide-[#EFEFEF] overflow-hidden">
                    {rx.items.map((item) => {
                      const pctRedeemed =
                        item.prescribed_qty > 0
                          ? Math.min(
                              100,
                              Math.round((item.redeemed_qty / item.prescribed_qty) * 100)
                            )
                          : 0;
                      const done = item.remaining_qty <= 0;

                      return (
                        <div key={item.id} className="px-4 py-3 space-y-2 bg-white">
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-[13.5px] font-medium text-[#141416] truncate">
                                {item.prescribed_name}
                              </div>
                              <div className="text-[11px] text-[#8E8E93]">
                                Grup {item.generic_group || "Umum"} · Tertebus{" "}
                                <span className="font-mono">{item.redeemed_qty}</span>
                              </div>
                            </div>

                            <QuotaBadge
                              className={cn(
                                done
                                  ? "bg-[#EAF7EE] text-[#166534]"
                                  : "bg-[#FFF3EB] text-[#A85010]"
                              )}
                            >
                              {item.remaining_qty}/{item.prescribed_qty} sisa
                            </QuotaBadge>
                          </div>

                          <div className="h-1.5 w-full rounded-full bg-hatch-muted overflow-hidden">
                            <div
                              style={{
                                width: `${pctRedeemed === 0 ? 0 : Math.max(6, pctRedeemed)}%`,
                              }}
                              className={cn(
                                "h-full rounded-full bg-hatch-accent transition-all duration-300",
                                done ? "bg-[#166534]" : "bg-[#E07028]"
                              )}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Doctor Notes */}
                  {rx.doctor_notes && (
                    <div className="flex items-start gap-2 text-[12px] text-[#5C5C60] px-1">
                      <FileText
                        className="w-3.5 h-3.5 text-[#8E8E93] mt-0.5 shrink-0"
                        strokeWidth={1.75}
                      />
                      <span className="line-clamp-2 leading-relaxed">
                        {rx.doctor_notes}
                      </span>
                    </div>
                  )}
                </div>

                {/* Card Footer Actions */}
                <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#EFEFEF]">
                  <div className="text-[12.5px] text-[#5C5C60]">
                    {isCompleted ? (
                      <span className="inline-flex items-center gap-1.5 text-[#166534] font-medium">
                        <CheckCircle2 className="w-4 h-4" strokeWidth={1.8} />
                        Seluruh kuota telah ditebus
                      </span>
                    ) : (
                      <>
                        Total sisa:{" "}
                        <strong className="font-mono font-semibold text-[#141416] tabular-nums">
                          {totalRemaining} tab
                        </strong>
                      </>
                    )}
                  </div>

                  {!isCompleted && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setRedeemTarget(rx)}
                    >
                      <ClipboardPlus className="w-3.5 h-3.5" strokeWidth={1.8} />
                      Tebus Obat ({nextLabel})
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modals */}
      <ConsultationModal
        open={consultOpen}
        onClose={() => setConsultOpen(false)}
        onSuccess={handleSuccess}
      />

      <RedemptionModal
        open={Boolean(redeemTarget)}
        onClose={() => setRedeemTarget(null)}
        prescription={redeemTarget}
        onSuccess={handleSuccess}
      />
    </div>
  );
}
