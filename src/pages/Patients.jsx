import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  Search,
  Users,
  CheckCircle2,
  Clock,
  Pencil,
  ArrowUpRight,
  Phone,
} from "lucide-react";
import {
  Button,
  Card,
  KpiBadge,
  PillInput,
  SegmentedControl,
  StatusBadge,
} from "../components/ui";
import { PatientFormModal } from "../components/patients/PatientFormModal";
import { PatientDetailDrawer } from "../components/patients/PatientDetailDrawer";
import { ConsultationModal } from "../components/prescriptions/ConsultationModal";
import { RedemptionModal } from "../components/prescriptions/RedemptionModal";
import {
  getPatients,
  getPatientDetail,
  createPatient,
  updatePatient,
} from "../services";
import { formatDateMedium, cn } from "../utils/format";

export function Patients({ onDataChange, onNotify }) {
  const [allPatients, setAllPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL"); // "ALL" | "ACTIVE" | "COMPLETED"

  // Form modal (add / edit)
  const [formOpen, setFormOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState(null);

  // Detail drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedPatientId, setSelectedPatientId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Quick actions inside patient detail
  const [consultModalPatient, setConsultModalPatient] = useState(null);
  const [redeemModalState, setRedeemModalState] = useState(null);

  const showToast = useCallback(
    (msg, tone = "success") => {
      onNotify?.(msg, tone);
    },
    [onNotify]
  );

  const fetchPatients = useCallback(async () => {
    setLoading(true);
    const res = await getPatients({ search: "" });
    if (res.ok) setAllPatients(res.data);
    else showToast(res.error || "Gagal memuat data pasien.", "error");
    setLoading(false);
  }, [showToast]);

  useEffect(() => {
    fetchPatients();
  }, [fetchPatients]);

  const loadPatientDetail = useCallback(async (id) => {
    setDetailLoading(true);
    const res = await getPatientDetail(id);
    if (res.ok) setDetail(res.data);
    setDetailLoading(false);
  }, []);

  function openDetail(patientId) {
    setSelectedPatientId(patientId);
    setDrawerOpen(true);
    loadPatientDetail(patientId);
  }

  const counts = useMemo(() => {
    let active = 0;
    let done = 0;
    let totalVisits = 0;
    for (const p of allPatients) {
      totalVisits += p.total_visits || 0;
      if (p.has_remaining_quota) active++;
      else done++;
    }
    return {
      ALL: allPatients.length,
      ACTIVE: active,
      COMPLETED: done,
      totalVisits,
    };
  }, [allPatients]);

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allPatients.filter((p) => {
      if (statusFilter === "ACTIVE" && !p.has_remaining_quota) return false;
      if (statusFilter === "COMPLETED" && p.has_remaining_quota) return false;
      if (q) {
        const hay = `${p.patient_code} ${p.name} ${p.phone} ${p.address || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allPatients, search, statusFilter]);

  async function handleFormSubmit(payload) {
    const res = editingPatient
      ? await updatePatient(editingPatient.id, payload)
      : await createPatient(payload);

    if (res.ok) {
      await fetchPatients();
      if (selectedPatientId && selectedPatientId === res.data.id) {
        await loadPatientDetail(res.data.id);
      }
      onDataChange?.();
      showToast(
        editingPatient
          ? `Data ${res.data.name} berhasil diperbarui.`
          : `Pasien ${res.data.patient_code} · ${res.data.name} ditambahkan.`
      );
    }
    return res;
  }

  async function handleQuickActionSuccess(msg) {
    await fetchPatients();
    if (selectedPatientId) {
      await loadPatientDetail(selectedPatientId);
    }
    onDataChange?.();
    showToast(msg);
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[28px] md:text-[30px] font-medium tracking-[-0.025em] text-[#141416] leading-tight">
            Pasien &amp; Rekam Medis
          </h1>
          <span className="text-[12.5px] font-mono text-[#8E8E93] tabular-nums">
            {counts.ALL} pasien
          </span>
        </div>

        <Button
          variant="primary"
          onClick={() => {
            setEditingPatient(null);
            setFormOpen(true);
          }}
        >
          <Plus className="w-4 h-4" strokeWidth={2} />
          Tambah Pasien
        </Button>
      </div>

      {/* KPI Strip directly on warm canvas */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-5 lg:gap-6 px-0.5">
        <button
          type="button"
          onClick={() => setStatusFilter("ALL")}
          className="flex flex-col gap-1.5 text-left cursor-pointer group focus:outline-none"
        >
          <span className="text-[13px] text-[#5C5C60] group-hover:text-[#141416] transition-colors">
            Total Pasien
          </span>
          <div className="flex items-center gap-2.5">
            <span className="text-[26px] md:text-[28px] font-medium font-mono text-[#141416] tabular-nums leading-none">
              {counts.ALL}
            </span>
            <KpiBadge icon={Users}>Terdaftar</KpiBadge>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("ACTIVE")}
          className="flex flex-col gap-1.5 text-left cursor-pointer group focus:outline-none"
        >
          <span className="text-[13px] text-[#5C5C60] group-hover:text-[#141416] transition-colors">
            Punya Sisa Resep
          </span>
          <div className="flex items-center gap-2.5">
            <span className="text-[26px] md:text-[28px] font-medium font-mono text-[#141416] tabular-nums leading-none">
              {counts.ACTIVE}
            </span>
            <KpiBadge icon={Clock} tone={counts.ACTIVE > 0 ? "warning" : "white"}>
              Kuota Aktif
            </KpiBadge>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("COMPLETED")}
          className="flex flex-col gap-1.5 text-left cursor-pointer group focus:outline-none"
        >
          <span className="text-[13px] text-[#5C5C60] group-hover:text-[#141416] transition-colors">
            Selesai
          </span>
          <div className="flex items-center gap-2.5">
            <span className="text-[26px] md:text-[28px] font-medium font-mono text-[#141416] tabular-nums leading-none">
              {counts.COMPLETED}
            </span>
            <KpiBadge icon={CheckCircle2} tone="success">
              Lunas Kuota
            </KpiBadge>
          </div>
        </button>

        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] text-[#5C5C60]">Akumulasi Kunjungan</span>
          <div className="flex items-center gap-2.5">
            <span className="text-[26px] md:text-[28px] font-medium font-mono text-[#141416] tabular-nums leading-none">
              {counts.totalVisits}
            </span>
            <KpiBadge>Konsul &amp; Copy</KpiBadge>
          </div>
        </div>
      </section>

      {/* Main White Card: Filter Bar + DataTable */}
      <Card className="p-5 md:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5 pb-5">
          <SegmentedControl
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: "ALL", label: "Semua", count: counts.ALL },
              { value: "ACTIVE", label: "Punya Sisa Resep", count: counts.ACTIVE },
              { value: "COMPLETED", label: "Selesai", count: counts.COMPLETED },
            ]}
            className="self-start overflow-x-auto max-w-full"
          />

          <div className="w-full md:w-[320px]">
            <PillInput
              leftIcon={Search}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode (L001), nama, atau no. HP..."
            />
          </div>
        </div>

        <div className="overflow-x-auto -mx-2 px-2">
          <table className="w-full border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-[#EFEFEF]">
                <th className="text-left text-[12px] font-medium text-[#8E8E93] pb-3 pl-3 pr-3 w-[96px]">
                  Kode
                </th>
                <th className="text-left text-[12px] font-medium text-[#8E8E93] pb-3 px-3">
                  Nama Pasien
                </th>
                <th className="text-left text-[12px] font-medium text-[#8E8E93] pb-3 px-3 w-[180px]">
                  No. HP
                </th>
                <th className="text-left text-[12px] font-medium text-[#8E8E93] pb-3 px-3 w-[150px]">
                  Kunjungan Terakhir
                </th>
                <th className="text-center text-[12px] font-medium text-[#8E8E93] pb-3 px-3 w-[150px]">
                  Status Resep
                </th>
                <th className="text-right text-[12px] font-medium text-[#8E8E93] pb-3 px-3 w-[110px]">
                  Kunjungan
                </th>
                <th className="text-right text-[12px] font-medium text-[#8E8E93] pb-3 pl-3 pr-3 w-[130px]">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEFEF]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-[#8E8E93]">
                    Memuat data pasien...
                  </td>
                </tr>
              ) : filteredPatients.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 text-center">
                    <div className="flex flex-col items-center gap-2.5">
                      <div className="w-11 h-11 rounded-full bg-[#F1F1F1] text-[#8E8E93] flex items-center justify-center">
                        <Users className="w-5 h-5" strokeWidth={1.6} />
                      </div>
                      <div className="text-sm font-medium text-[#141416]">
                        Tidak ada pasien yang cocok
                      </div>
                      <p className="text-xs text-[#8E8E93]">
                        Coba ubah kata kunci pencarian atau reset filter status resep.
                      </p>
                      {(search || statusFilter !== "ALL") && (
                        <Button
                          variant="soft"
                          size="sm"
                          className="mt-1"
                          onClick={() => {
                            setSearch("");
                            setStatusFilter("ALL");
                          }}
                        >
                          Reset Filter
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredPatients.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => openDetail(p.id)}
                    className={cn(
                      "min-h-[60px] hover:bg-[#F9F9F9] transition-colors cursor-pointer group",
                      drawerOpen && selectedPatientId === p.id && "bg-[#F9F9F9]"
                    )}
                  >
                    <td className="py-3.5 pl-3 pr-3">
                      <span className="inline-flex items-center font-mono text-[12px] font-semibold px-2.5 py-1 rounded-full bg-[#F1F1F1] text-[#141416]">
                        {p.patient_code}
                      </span>
                    </td>

                    <td className="py-3.5 px-3">
                      <div className="text-[14px] font-medium text-[#141416]">
                        {p.name}
                      </div>
                      <div className="text-[11.5px] text-[#8E8E93] truncate max-w-[260px]">
                        {p.address || p.medical_notes || "-"}
                      </div>
                    </td>

                    <td className="py-3.5 px-3">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[12.5px] text-[#5C5C60] tabular-nums">
                        <Phone className="w-3 h-3 text-[#8E8E93]" />
                        {p.phone}
                      </span>
                    </td>

                    <td className="py-3.5 px-3 font-mono text-[12.5px] text-[#5C5C60] tabular-nums">
                      {formatDateMedium(p.last_visit_at)}
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      <StatusBadge tone={p.has_remaining_quota ? "warning" : "success"}>
                        {p.has_remaining_quota
                          ? `Sisa (${p.active_prescriptions})`
                          : "Selesai"}
                      </StatusBadge>
                    </td>

                    <td className="py-3.5 px-3 text-right font-mono text-[13.5px] font-medium text-[#141416] tabular-nums">
                      {p.total_visits}×
                    </td>

                    <td
                      className="py-3.5 pl-3 pr-3"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          variant="icon-sm"
                          onClick={() => {
                            setEditingPatient(p);
                            setFormOpen(true);
                          }}
                          title={`Edit ${p.name}`}
                          aria-label={`Edit ${p.name}`}
                        >
                          <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </Button>
                        <Button
                          variant="soft"
                          size="sm"
                          onClick={() => openDetail(p.id)}
                        >
                          Profil
                          <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Modals & Drawers */}
      <PatientFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingPatient(null);
        }}
        patient={editingPatient}
        onSubmit={handleFormSubmit}
      />

      <PatientDetailDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        detail={detail}
        loading={detailLoading}
        onEditPatient={(p) => {
          setEditingPatient(p);
          setFormOpen(true);
        }}
        onNewConsultation={(p) => setConsultModalPatient(p)}
        onNewRedemption={(p, activeRx) =>
          setRedeemModalState({ patient: p, activePrescriptions: activeRx })
        }
      />

      <ConsultationModal
        open={Boolean(consultModalPatient)}
        onClose={() => setConsultModalPatient(null)}
        preselectedPatient={consultModalPatient}
        onSuccess={handleQuickActionSuccess}
      />

      <RedemptionModal
        open={Boolean(redeemModalState)}
        onClose={() => setRedeemModalState(null)}
        availablePrescriptions={redeemModalState?.activePrescriptions || []}
        onSuccess={handleQuickActionSuccess}
      />
    </div>
  );
}
