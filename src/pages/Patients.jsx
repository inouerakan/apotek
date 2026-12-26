import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ClipboardPlus,
  Pencil,
  Phone,
  Plus,
  SearchX,
  Users,
} from "lucide-react";
import {
  Button,
  Card,
  KpiBadge,
  SearchInput,
  StatusBadge,
} from "../components/ui";
import { PatientFormModal } from "../components/patients/PatientFormModal";
import { getPatients, getPrescriptions } from "../services";
import { formatDateWIB } from "../utils/platform";

export function Patients({
  refreshSignal = 0,
  onCreatePrescriptionForPatient,
  onDataChange,
  onNotify,
}) {
  const [patients, setPatients] = useState([]);
  const [prescriptions, setPrescriptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState(null);

  const loadData = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      const [patRes, rxRes] = await Promise.all([
        getPatients({ search }),
        getPrescriptions({ status: "ALL" }),
      ]);
      if (patRes.ok) setPatients(patRes.data);
      else onNotify?.(patRes.error || "Gagal memuat indeks pasien.", "error");

      if (rxRes.ok) setPrescriptions(rxRes.data);
      setLoading(false);
    },
    [search, onNotify]
  );

  useEffect(() => {
    loadData();
  }, [loadData, refreshSignal]);

  const rxStatsByPatient = useMemo(() => {
    const map = new Map();
    for (const rx of prescriptions) {
      const key = rx.patient_id || (rx.patient_nik ? `nik:${rx.patient_nik}` : null);
      if (!key) continue;
      if (!map.has(key)) map.set(key, { active: 0, total: 0 });
      const entry = map.get(key);
      entry.total += 1;
      if (rx.status === "ACTIVE") entry.active += 1;
    }
    return map;
  }, [prescriptions]);

  const totalActiveWithRx = useMemo(() => {
    let count = 0;
    for (const p of patients) {
      const s =
        rxStatsByPatient.get(p.id) ||
        rxStatsByPatient.get(`nik:${p.nik}`) || { active: 0 };
      if (s.active > 0) count += 1;
    }
    return count;
  }, [patients, rxStatsByPatient]);

  function getStats(patient) {
    return (
      rxStatsByPatient.get(patient.id) ||
      rxStatsByPatient.get(`nik:${patient.nik}`) || { active: 0, total: 0 }
    );
  }

  async function handleFormSuccess(savedPatient, isEdit) {
    await loadData({ silent: true });
    onDataChange?.();
    onNotify?.(
      isEdit
        ? `Data pasien ${savedPatient.name} diperbarui.`
        : `Pasien ${savedPatient.name} berhasil didaftarkan.`,
      "success"
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[26px] md:text-[30px] font-medium tracking-[-0.025em] text-[#141416] leading-tight">
            Indeks Pasien
          </h1>
          <span className="text-[12.5px] font-mono text-[#8E8E93] tabular-nums">
            {patients.length} pasien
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
          Pasien Baru
        </Button>
      </div>

      {/* KPI Strip directly on warm canvas */}
      <section className="grid grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-6 px-0.5">
        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] text-[#5C5C60]">Total Pasien</span>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[24px] md:text-[28px] font-mono font-medium text-[#141416] tabular-nums leading-none">
              {patients.length}
            </span>
            <KpiBadge icon={Users}>Terindeks NIK</KpiBadge>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] text-[#5C5C60]">Punya Resep Aktif</span>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[24px] md:text-[28px] font-mono font-medium text-[#141416] tabular-nums leading-none">
              {totalActiveWithRx}
            </span>
            <KpiBadge tone="success">Aktif</KpiBadge>
          </div>
        </div>

        <div className="flex flex-col gap-1.5 col-span-2 lg:col-span-1">
          <span className="text-[12.5px] text-[#5C5C60]">Total Resep Terkait</span>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[24px] md:text-[28px] font-mono font-medium text-[#141416] tabular-nums leading-none">
              {prescriptions.length}
            </span>
            <KpiBadge>Riwayat Resep</KpiBadge>
          </div>
        </div>
      </section>

      {/* Search Bar */}
      <div className="w-full md:max-w-[400px]">
        <SearchInput
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari NIK atau nama pasien..."
          shortcutHint=""
          inputClassName="bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
        />
      </div>

      {/* Responsive Table (Desktop) / Tactile Cards (Mobile) */}
      {loading ? (
        <Card className="p-5 space-y-3 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-14 rounded-[18px] bg-[#F5F5F5]" />
          ))}
        </Card>
      ) : patients.length === 0 ? (
        <Card className="py-14 px-6 flex flex-col items-center justify-center text-center gap-2.5">
          <div className="w-12 h-12 rounded-full bg-[#F1F1F1] text-[#8E8E93] flex items-center justify-center">
            {search.trim() ? (
              <SearchX className="w-5 h-5" strokeWidth={1.6} />
            ) : (
              <Users className="w-5 h-5" strokeWidth={1.6} />
            )}
          </div>
          <div className="text-[15px] font-medium text-[#141416]">
            {search.trim() ? "Pasien tidak ditemukan" : "Belum ada indeks pasien"}
          </div>
          <p className="text-[12.5px] text-[#8E8E93] max-w-sm leading-relaxed">
            {search.trim()
              ? "Periksa ejaan nama atau NIK, atau daftarkan sebagai pasien baru."
              : "Tambahkan pasien pertama agar mudah ditautkan ke resep."}
          </p>
          <div className="flex items-center gap-2 mt-1">
            {search.trim() && (
              <Button variant="soft" size="sm" onClick={() => setSearch("")}>
                Reset
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setEditingPatient(null);
                setFormOpen(true);
              }}
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2} />
              Pasien Baru
            </Button>
          </div>
        </Card>
      ) : (
        <>
          {/* Desktop / Tablet Table (md:+) */}
          <Card className="hidden md:block p-5 lg:p-6 overflow-hidden">
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full border-collapse min-w-[680px]">
                <thead>
                  <tr className="border-b border-[#EFEFEF]">
                    <th className="text-left text-[11.5px] font-medium text-[#8E8E93] pb-3 pr-3">
                      Nama Pasien
                    </th>
                    <th className="text-left text-[11.5px] font-medium text-[#8E8E93] pb-3 px-2.5 w-[180px]">
                      NIK
                    </th>
                    <th className="text-left text-[11.5px] font-medium text-[#8E8E93] pb-3 px-2.5 w-[190px]">
                      Tgl Lahir / No. HP
                    </th>
                    <th className="text-left text-[11.5px] font-medium text-[#8E8E93] pb-3 px-2.5 w-[130px]">
                      Resep Aktif
                    </th>
                    <th className="text-right text-[11.5px] font-medium text-[#8E8E93] pb-3 pl-2.5 w-[210px]">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEFEF]">
                  {patients.map((pat) => {
                    const st = getStats(pat);
                    return (
                      <tr
                        key={pat.id}
                        className="transition-colors hover:bg-[#FAFAFA]"
                      >
                        <td className="py-3.5 pr-3 align-middle">
                          <div className="text-[14px] font-semibold text-[#141416]">
                            {pat.name}
                          </div>
                          {pat.address && (
                            <div className="text-[12px] text-[#8E8E93] truncate max-w-[260px]">
                              {pat.address}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-2.5 align-middle">
                          <span className="font-mono text-[12px] font-medium bg-[#F1F1F1] text-[#141416] px-2.5 py-1 rounded-full tabular-nums">
                            {pat.nik}
                          </span>
                        </td>
                        <td className="py-3.5 px-2.5 align-middle text-[12.5px] text-[#5C5C60] font-mono tabular-nums space-y-0.5">
                          <div>{pat.birth_date ? formatDateWIB(pat.birth_date) : "-"}</div>
                          {pat.phone && (
                            <div className="text-[11.5px] text-[#8E8E93] inline-flex items-center gap-1">
                              <Phone className="w-3 h-3" />
                              {pat.phone}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-2.5 align-middle">
                          <StatusBadge tone={st.active > 0 ? "success" : "muted"}>
                            {st.active} aktif · {st.total} total
                          </StatusBadge>
                        </td>
                        <td className="py-3.5 pl-2.5 align-middle">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="soft"
                              size="sm"
                              onClick={() => {
                                setEditingPatient(pat);
                                setFormOpen(true);
                              }}
                            >
                              <Pencil className="w-3.5 h-3.5" strokeWidth={1.85} />
                              Edit
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => onCreatePrescriptionForPatient?.(pat)}
                            >
                              <ClipboardPlus className="w-3.5 h-3.5" strokeWidth={1.85} />
                              Buat Resep
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Tactile Cards (< 768px) */}
          <div className="md:hidden space-y-3">
            {patients.map((pat) => {
              const st = getStats(pat);
              return (
                <div
                  key={pat.id}
                  className="bg-white rounded-[22px] border border-[#EFEFEF] p-4 space-y-3 shadow-[0_1px_2px_rgba(0,0,0,0.025)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[15px] font-semibold text-[#141416] truncate">
                        {pat.name}
                      </div>
                      <div className="mt-1 inline-flex font-mono text-[11.5px] font-medium bg-[#F1F1F1] text-[#141416] px-2.5 py-0.5 rounded-full tabular-nums">
                        {pat.nik}
                      </div>
                    </div>
                    <StatusBadge tone={st.active > 0 ? "success" : "muted"}>
                      {st.active} aktif
                    </StatusBadge>
                  </div>

                  <div className="text-[12px] text-[#5C5C60] font-mono tabular-nums space-y-0.5">
                    <div>
                      Lahir: {pat.birth_date ? formatDateWIB(pat.birth_date) : "-"}
                      {pat.phone ? ` · ${pat.phone}` : ""}
                    </div>
                    {pat.address && (
                      <div className="font-sans text-[#8E8E93]">{pat.address}</div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <Button
                      variant="soft"
                      className="flex-1"
                      onClick={() => {
                        setEditingPatient(pat);
                        setFormOpen(true);
                      }}
                    >
                      <Pencil className="w-4 h-4" strokeWidth={1.85} />
                      Edit
                    </Button>
                    <Button
                      variant="primary"
                      className="flex-1"
                      onClick={() => onCreatePrescriptionForPatient?.(pat)}
                    >
                      <ClipboardPlus className="w-4 h-4" strokeWidth={1.85} />
                      Buat Resep
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <PatientFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        patient={editingPatient}
        initialQuery={!editingPatient ? search : ""}
        onSuccess={handleFormSuccess}
      />
    </div>
  );
}
