import React, { useState } from "react";
import {
  Phone,
  Calendar,
  MapPin,
  AlertTriangle,
  FileText,
  Pencil,
  Plus,
  ClipboardPlus,
  Stethoscope,
  Pill,
  ChevronDown,
  ChevronUp,
  RefreshCw,
} from "lucide-react";
import {
  Drawer,
  Button,
  CopyTag,
  QuotaBadge,
  StatusBadge,
  TactileListCard,
} from "../ui";
import {
  formatDateMedium,
  formatDateShort,
  formatRupiah,
  formatTime,
  cn,
} from "../../utils/format";

function calculateAge(birthDate) {
  if (!birthDate) return null;
  const dob = new Date(`${birthDate}T00:00:00`);
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
  return age >= 0 ? age : null;
}

/**
 * Tactile Patient Profile & Medical Record Drawer matching 03-components-tactile.png
 */
export function PatientDetailDrawer({
  open,
  onClose,
  detail,
  loading,
  onEditPatient,
  onNewConsultation,
  onNewRedemption,
}) {
  const [showCompletedRx, setShowCompletedRx] = useState(false);

  const patient = detail?.patient || null;
  const prescriptions = detail?.prescriptions || [];
  const redemptions = detail?.redemptions || [];

  const activeRx = prescriptions.filter((rx) => rx.status === "ACTIVE");
  const completedRx = prescriptions.filter((rx) => rx.status === "COMPLETED");

  const age = calculateAge(patient?.birth_date);
  const hasRealAllergy =
    patient?.allergy_notes &&
    !patient.allergy_notes.toLowerCase().includes("tidak ada alergi");

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={
        patient ? (
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-[12px] font-semibold px-2.5 py-0.5 rounded-full bg-[#18181A] text-white">
              {patient.patient_code}
            </span>
            <span className="truncate">{patient.name}</span>
          </div>
        ) : (
          "Profil Pasien"
        )
      }
      subtitle={
        patient
          ? `Terdaftar ${formatDateMedium(patient.created_at)} · ${redemptions.length} kunjungan tercatat`
          : "Memuat data rekam medis..."
      }
      widthClass="max-w-[660px]"
      footer={
        patient && (
          <div className="w-full flex flex-wrap items-center justify-between gap-2.5">
            <Button variant="secondary" onClick={() => onEditPatient?.(patient)}>
              <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
              Edit Pasien
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="soft" onClick={() => onNewConsultation?.(patient)}>
                <Plus className="w-4 h-4" strokeWidth={2} />
                Konsultasi &amp; Resep
              </Button>
              <Button
                variant="primary"
                disabled={activeRx.length === 0}
                onClick={() => onNewRedemption?.(patient, activeRx)}
              >
                <ClipboardPlus className="w-4 h-4" strokeWidth={1.75} />
                Catat Penebusan
              </Button>
            </div>
          </div>
        )
      }
    >
      {loading || !patient ? (
        <div className="space-y-4 animate-pulse">
          <div className="h-32 rounded-[20px] bg-[#F1F1F1]" />
          <div className="h-44 rounded-[20px] bg-[#F1F1F1]" />
          <div className="h-44 rounded-[20px] bg-[#F1F1F1]" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* 1. Identity & Medical Record Tactile Card */}
          <section className="space-y-2.5">
            <h3 className="text-[12px] font-medium text-[#8E8E93] uppercase tracking-wider px-1">
              Identitas &amp; Catatan Medis
            </h3>

            <TactileListCard>
              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#EFEFEF]">
                <div className="px-4 py-3.5 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-[#F5F5F5] text-[#5C5C60] flex items-center justify-center shrink-0">
                    <Phone className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#8E8E93]">No. HP / WhatsApp</div>
                    <div className="text-[13.5px] font-mono font-medium text-[#141416] truncate">
                      {patient.phone}
                    </div>
                  </div>
                </div>

                <div className="px-4 py-3.5 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-[#F5F5F5] text-[#5C5C60] flex items-center justify-center shrink-0">
                    <Calendar className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#8E8E93]">
                      Tanggal Lahir · Gender
                    </div>
                    <div className="text-[13.5px] font-mono font-medium text-[#141416] truncate">
                      {patient.birth_date ? formatDateMedium(patient.birth_date) : "-"}
                      {age !== null ? ` (${age} th)` : ""} · {patient.gender}
                    </div>
                  </div>
                </div>
              </div>

              <div className="px-4 py-3.5 flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-[#F5F5F5] text-[#5C5C60] flex items-center justify-center shrink-0">
                  <MapPin className="w-3.5 h-3.5" strokeWidth={1.75} />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-[#8E8E93]">Alamat</div>
                  <div className="text-[13.5px] text-[#141416]">
                    {patient.address || "-"}
                  </div>
                </div>
              </div>

              <div
                className={cn(
                  "px-4 py-3.5 flex items-start gap-3",
                  hasRealAllergy ? "bg-[#FFF3EB]/65" : ""
                )}
              >
                <div
                  className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5",
                    hasRealAllergy
                      ? "bg-[#FFF3EB] text-[#A85010]"
                      : "bg-[#EAF7EE] text-[#166534]"
                  )}
                >
                  <AlertTriangle className="w-3.5 h-3.5" strokeWidth={1.8} />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-[#8E8E93]">Catatan Alergi</div>
                  <div
                    className={cn(
                      "text-[13.5px] font-medium",
                      hasRealAllergy ? "text-[#A85010]" : "text-[#166534]"
                    )}
                  >
                    {patient.allergy_notes || "Tidak ada alergi obat diketahui"}
                  </div>
                </div>
              </div>

              <div className="px-4 py-3.5 flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-[#F5F5F5] text-[#5C5C60] flex items-center justify-center shrink-0 mt-0.5">
                  <FileText className="w-3.5 h-3.5" strokeWidth={1.75} />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-[#8E8E93]">Catatan Rekam Medis</div>
                  <div className="text-[13.5px] text-[#141416] leading-relaxed">
                    {patient.medical_notes || "Belum ada catatan klinis khusus."}
                  </div>
                </div>
              </div>
            </TactileListCard>
          </section>

          {/* 2. Active Prescription Quotas */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-[12px] font-medium text-[#8E8E93] uppercase tracking-wider">
                Kuota Resep Aktif
              </h3>
              <span className="font-mono text-[11.5px] text-[#5C5C60]">
                {activeRx.length} resep aktif
              </span>
            </div>

            {activeRx.length === 0 ? (
              <div className="rounded-[20px] bg-[#F9F9F9] border border-[#EFEFEF] px-5 py-6 text-center">
                <div className="text-sm font-medium text-[#141416]">
                  Tidak ada sisa kuota resep aktif
                </div>
                <p className="text-xs text-[#8E8E93] mt-1">
                  Tambahkan konsultasi baru bila pasien mendapatkan resep lanjutan.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {activeRx.map((rx) => (
                  <TactileListCard key={rx.id}>
                    <div className="px-4 py-3 bg-[#F9F9F9] flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[13px] font-medium text-[#141416]">
                          Konsultasi {formatDateMedium(rx.consultation_date)}
                        </div>
                        {rx.doctor_notes && (
                          <div className="text-[11.5px] text-[#8E8E93] mt-0.5">
                            {rx.doctor_notes}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <CopyTag
                          label={
                            rx.redemption_count > 0
                              ? `${rx.redemption_count}× Copy (C${rx.redemption_count})`
                              : "Belum Copy"
                          }
                          className="bg-white border border-[#EFEFEF] text-[#5C5C60]"
                        />
                        <StatusBadge tone="warning">Aktif</StatusBadge>
                      </div>
                    </div>

                    {rx.items.map((item) => {
                      const pct =
                        item.prescribed_qty > 0
                          ? Math.min(
                              100,
                              Math.round((item.redeemed_qty / item.prescribed_qty) * 100)
                            )
                          : 0;
                      const done = item.remaining_qty <= 0;

                      return (
                        <div key={item.id} className="px-4 py-3.5 space-y-2">
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-[13.5px] font-medium text-[#141416]">
                                {item.prescribed_name}
                              </div>
                              <div className="text-[11.5px] text-[#8E8E93]">
                                Sisa{" "}
                                <strong
                                  className={cn(
                                    "font-mono font-semibold",
                                    done ? "text-[#166534]" : "text-[#A85010]"
                                  )}
                                >
                                  {item.remaining_qty} {item.unit.toLowerCase()}
                                </strong>
                                {done ? " · Lunas ditebus" : ` dari ${item.prescribed_qty}`}
                              </div>
                            </div>
                            <QuotaBadge>
                              {item.redeemed_qty}/{item.prescribed_qty}
                            </QuotaBadge>
                          </div>

                          <div className="h-2 w-full rounded-full bg-hatch-muted overflow-hidden">
                            <div
                              style={{ width: `${pct === 0 ? 0 : Math.max(6, pct)}%` }}
                              className={cn(
                                "h-full rounded-full bg-hatch-accent transition-all duration-300",
                                done ? "bg-[#166534]" : "bg-[#E07028]"
                              )}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </TactileListCard>
                ))}
              </div>
            )}

            {/* Collapsible Completed Prescriptions */}
            {completedRx.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowCompletedRx((v) => !v)}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-[14px] text-[12px] font-medium text-[#5C5C60] hover:bg-[#F5F5F5] transition-colors cursor-pointer"
                >
                  <span>Resep Selesai ({completedRx.length})</span>
                  {showCompletedRx ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>
                {showCompletedRx && (
                  <div className="mt-2 space-y-2.5">
                    {completedRx.map((rx) => (
                      <TactileListCard key={rx.id}>
                        <div className="px-4 py-2.5 bg-[#F9F9F9] flex items-center justify-between">
                          <span className="text-[12.5px] font-medium text-[#5C5C60]">
                            Konsultasi {formatDateMedium(rx.consultation_date)}
                          </span>
                          <StatusBadge tone="success">Selesai</StatusBadge>
                        </div>
                        {rx.items.map((item) => (
                          <div
                            key={item.id}
                            className="px-4 py-2.5 flex items-center justify-between text-[12.5px]"
                          >
                            <span className="text-[#5C5C60]">{item.prescribed_name}</span>
                            <QuotaBadge>
                              {item.redeemed_qty}/{item.prescribed_qty}
                            </QuotaBadge>
                          </div>
                        ))}
                      </TactileListCard>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 3. Redemption History Timeline */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-[12px] font-medium text-[#8E8E93] uppercase tracking-wider">
                Riwayat Penebusan
              </h3>
              <span className="font-mono text-[11.5px] text-[#5C5C60]">
                {redemptions.length} transaksi
              </span>
            </div>

            {redemptions.length === 0 ? (
              <div className="rounded-[20px] bg-[#F9F9F9] border border-[#EFEFEF] px-5 py-6 text-center text-sm text-[#8E8E93]">
                Belum ada riwayat penebusan untuk pasien ini.
              </div>
            ) : (
              <div className="relative pl-5 space-y-3 before:content-[''] before:absolute before:left-[7px] before:top-3 before:bottom-3 before:w-px before:bg-[#E3E3E3]">
                {redemptions.map((r) => {
                  const isSplit = (r.payments?.length || 0) > 1;
                  return (
                    <div key={r.id} className="relative">
                      {/* Timeline node dot */}
                      <span
                        className={cn(
                          "absolute -left-5 top-4 w-3.5 h-3.5 rounded-full border-2 border-white",
                          r.is_consult_only
                            ? "bg-[#8E8E93]"
                            : r.visit_label === "Awal"
                            ? "bg-[#166534]"
                            : "bg-[#E07028]"
                        )}
                      />

                      <div className="bg-white border border-[#EFEFEF] rounded-[18px] p-4 space-y-2.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <CopyTag label={r.visit_label} />
                            {r.session_note && (
                              <span className="text-[11px] font-medium text-[#5C5C60] bg-[#F5F5F5] px-2 py-0.5 rounded-full">
                                {r.session_note}
                              </span>
                            )}
                            <span className="text-[11.5px] font-mono text-[#8E8E93] tabular-nums">
                              {formatDateShort(r.redeemed_at)} · {formatTime(r.redeemed_at)}
                            </span>
                          </div>
                          <div className="font-mono text-[14px] font-semibold text-[#141416] tabular-nums">
                            {formatRupiah(r.total_payment)}
                          </div>
                        </div>

                        {r.is_consult_only ? (
                          <div className="flex items-center gap-2 text-[12.5px] text-[#5C5C60]">
                            <Stethoscope className="w-3.5 h-3.5 text-[#8E8E93]" />
                            <span>
                              Hanya konsultasi dokter (biaya{" "}
                              <span className="font-mono">
                                {formatRupiah(r.consultation_fee)}
                              </span>
                              )
                            </span>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {r.consultation_fee > 0 && (
                              <div className="flex items-center justify-between text-[12px] text-[#8E8E93]">
                                <span className="inline-flex items-center gap-1.5">
                                  <Stethoscope className="w-3 h-3" />
                                  Biaya Konsul
                                </span>
                                <span className="font-mono tabular-nums">
                                  {formatRupiah(r.consultation_fee)}
                                </span>
                              </div>
                            )}
                            {r.items.map((item, idx) => {
                              const isSub =
                                item.dispensed_qty !== item.quota_deducted ||
                                !item.dispensed_medicine_name
                                  .toLowerCase()
                                  .startsWith(
                                    item.prescribed_name.split(" ")[0].toLowerCase()
                                  );
                              return (
                                <div
                                  key={`${item.prescription_item_id}-${idx}`}
                                  className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]"
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <Pill className="w-3.5 h-3.5 text-[#E07028] shrink-0" />
                                    <span className="text-[#141416] font-medium">
                                      {item.dispensed_medicine_name}
                                    </span>
                                    <span className="font-mono text-[#5C5C60]">
                                      ×{item.dispensed_qty}
                                    </span>
                                    {isSub && (
                                      <span className="inline-flex items-center gap-0.5 text-[10.5px] px-1.5 py-0.5 rounded-full bg-[#FFF3EB] text-[#A85010] font-medium">
                                        <RefreshCw className="w-2.5 h-2.5" />
                                        potong {item.quota_deducted}
                                      </span>
                                    )}
                                  </div>
                                  <span className="font-mono text-[11.5px] text-[#8E8E93] tabular-nums">
                                    Sisa {item.remaining_after}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Payment method pills */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#F3F3F3]">
                          {isSplit && (
                            <span className="text-[10.5px] font-medium text-[#A85010] bg-[#FFF3EB] px-2 py-0.5 rounded-full">
                              Split
                            </span>
                          )}
                          {(r.payments || []).map((p, i) => (
                            <span
                              key={`${p.method}-${i}`}
                              className="inline-flex items-center gap-1 text-[11px] font-mono font-medium bg-[#F1F1F1] text-[#141416] px-2.5 py-0.5 rounded-full tabular-nums"
                            >
                              {p.method} · {formatRupiah(p.amount)}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </Drawer>
  );
}
