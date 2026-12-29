import React, { useCallback, useState } from "react";
import { Archive, ArchiveRestore, ClipboardPlus, Pencil, Plus, Users } from "lucide-react";
import { ConfirmDialog, DataList, EmptyState, Facts, PageHeader, QueryView, Skeleton } from "../components/common";
import { PatientFormModal } from "../components/patients/PatientFormModal";
import { Button, Drawer, PrescriptionStatusBadge, SearchInput, SegmentedControl, StatusBadge } from "../components/ui";
import { useCan, useDebounced, useQuery } from "../hooks/useApp";
import { archivePatient, getPatient, listPatientPrescriptions, listPatients, restorePatient } from "../services";
import { formatDateWIB } from "../utils/dates";
import { formatNumber } from "../utils/format";
import { notify, notifyResult } from "../utils/notify";
import { navigate } from "../utils/router";

const GENDER = { MALE: "Laki-laki", FEMALE: "Perempuan" };

export function Patients() {
  const allow = useCan();
  const [search, setSearch] = useState("");
  const [archived, setArchived] = useState("false");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [creating, setCreating] = useState(false);
  const term = useDebounced(search.trim());
  const load = useCallback(() => listPatients({ search: term, archived, page }), [term, archived, page]);
  const patients = useQuery(load);

  const columns = [
    {
      key: "name",
      header: "Nama pasien",
      mobile: "title",
      render: (patient) => (
        <span className="block">
          <span className="block text-[14.5px] font-semibold text-[#141416]">{patient.name}</span>
          <span className="block font-mono text-[12px] text-[#5C5C60] tabular-nums">{patient.medical_record_no}</span>
        </span>
      ),
    },
    { key: "birth", header: "Tanggal lahir", render: (patient) => <span className="font-mono text-[12.5px]">{formatDateWIB(patient.birth_date)}</span> },
    { key: "phone", header: "No. HP", render: (patient) => <span className="font-mono text-[12.5px]">{patient.phone || "-"}</span> },
    ...(allow(["prescriptions.read.all", "prescriptions.read.own"])
      ? [
          {
            key: "count",
            header: "Resep",
            align: "right",
            mobile: "side",
            render: ({ prescription_count: count }) => (
              <StatusBadge tone={count > 0 ? "neutral" : "muted"}>
                {formatNumber(count)} {allow("prescriptions.read.all") ? "resep" : "resep Anda"}
              </StatusBadge>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-5">
      <PageHeader title="Pasien" count={patients.meta && `${formatNumber(patients.meta.total)} pasien`}>
        {allow("patients.create") && (
          <Button write onClick={() => setCreating(true)}>
            <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
            Pasien baru
          </Button>
        )}
      </PageHeader>

      <div className="flex flex-wrap items-center gap-3">
        <SearchInput
          data-page-search
          aria-label="Cari pasien"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          placeholder="Cari No. RM, nama, atau HP"
          className="w-full md:w-[380px]"
          inputClassName="bg-white"
        />
        {allow("patients.archive") && (
          <SegmentedControl
            label="Status pasien"
            value={archived}
            onChange={(value) => {
              setArchived(value);
              setPage(1);
            }}
            options={[
              { value: "false", label: "Aktif" },
              { value: "true", label: "Arsip" },
            ]}
            onCanvas
          />
        )}
      </div>

      <DataList
        query={patients}
        columns={columns}
        onRowClick={(patient) => setSelectedId(patient.id)}
        onPage={setPage}
        empty={
          <EmptyState icon={Users} title={term ? "Pasien tidak ditemukan" : "Belum ada pasien"}>
            {term ? "Periksa ejaan nama atau No. RM." : "Pasien yang didaftarkan akan tampil di sini."}
          </EmptyState>
        }
      />

      {creating && <PatientFormModal initialName={term} onClose={() => setCreating(false)} onSaved={(patient) => { patients.reload(); setSelectedId(patient.id); }} />}
      <PatientDrawer id={selectedId} onClose={() => setSelectedId(null)} onChanged={patients.reload} />
    </div>
  );
}

function PatientDrawer({ id, onClose, onChanged }) {
  const allow = useCan();
  const [editing, setEditing] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const loadPatient = useCallback(() => getPatient(id), [id]);
  const loadHistory = useCallback(() => listPatientPrescriptions(id, { pageSize: 50 }), [id]);
  const patient = useQuery(id ? loadPatient : null, { keepPrevious: false });
  const canSeePrescriptions = allow(["prescriptions.read.all", "prescriptions.read.own", "dispensing.create"]);
  const history = useQuery(id && canSeePrescriptions ? loadHistory : null, { keepPrevious: false });
  const data = patient.data;

  const refresh = () => {
    patient.reload();
    onChanged();
  };

  return (
    <>
      <Drawer
        open={Boolean(id)}
        onClose={onClose}
        title={data?.name ?? "Pasien"}
        subtitle={data?.medical_record_no}
        footer={
          data && (
            <>
              {allow("patients.archive") &&
                (data.is_archived ? (
                  <Button
                    variant="soft"
                    write
                    onClick={async () => notifyResult(await restorePatient(id), `${data.name} kembali ke daftar aktif.`) && refresh()}
                  >
                    <ArchiveRestore className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                    Pulihkan
                  </Button>
                ) : (
                  <Button variant="soft" write onClick={() => setArchiving(true)}>
                    <Archive className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                    Arsipkan
                  </Button>
                ))}
              {allow("patients.update") && (
                <Button variant="secondary" write onClick={() => setEditing(true)}>
                  <Pencil className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                  Ubah
                </Button>
              )}
              {allow("prescriptions.create") && !data.is_archived && (
                <Button write onClick={() => navigate(`resep/baru/${id}`)}>
                  <ClipboardPlus className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                  Buat resep
                </Button>
              )}
            </>
          )
        }
      >
        <QueryView query={patient}>
          {(detail) => (
            <div className="space-y-6">
              <Facts
                items={[
                  ["Tanggal lahir", formatDateWIB(detail.birth_date)],
                  ["Jenis kelamin", GENDER[detail.gender] ?? "-"],
                  ["No. HP", detail.phone || "-"],
                  ["NIK", ("nik" in detail ? detail.nik : detail.nik_masked) || "Tidak dicatat"],
                  ["Alamat", detail.address || "-"],
                  ["Catatan", detail.notes || "-"],
                ]}
              />
              {canSeePrescriptions && (
                <section className="space-y-2.5">
                  <h3 className="text-[14px] font-semibold text-[#141416]">Riwayat resep</h3>
                  <QueryView
                    query={history}
                    skeleton={<Skeleton rows={2} />}
                    isEmpty={history.data?.length === 0}
                    empty={<p className="text-[13px] text-[#5C5C60]">Belum ada resep untuk pasien ini.</p>}
                  >
                    {(rows) => (
                      <ul className="rounded-[18px] border border-[#EFEFEF] divide-y divide-[#EFEFEF] overflow-hidden">
                        {rows.map((prescription) => (
                          <li key={prescription.id}>
                            <button
                              type="button"
                              onClick={() => navigate(`resep/${prescription.id}`)}
                              className="tap-clean w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#FAFAFA]"
                            >
                              <span className="min-w-0">
                                <span className="block text-[13.5px] font-medium">
                                  {formatDateWIB(prescription.prescription_date)} · {prescription.doctor_name}
                                </span>
                                <span className="block font-mono text-[12px] text-[#5C5C60]">{prescription.prescription_no}</span>
                              </span>
                              <PrescriptionStatusBadge status={prescription.status} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </QueryView>
                </section>
              )}
            </div>
          )}
        </QueryView>
      </Drawer>

      {editing && data && <PatientFormModal patient={data} overlayClassName="z-[55]" onClose={() => setEditing(false)} onSaved={refresh} />}
      <ConfirmDialog
        open={archiving}
        onClose={() => setArchiving(false)}
        title="Arsipkan pasien"
        confirmLabel="Arsipkan"
        action={() => archivePatient(id)}
        onDone={() => {
          notify(`${data.name} dipindahkan ke arsip.`, "info");
          refresh();
        }}
      >
        {data?.name} tidak akan muncul lagi saat mencari pasien. Resep dan transaksi lamanya tetap tersimpan, dan pasien
        bisa dipulihkan kapan saja.
      </ConfirmDialog>
    </>
  );
}
