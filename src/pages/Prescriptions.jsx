import React, { useCallback, useEffect, useState } from "react";
import { ClipboardList, Plus, SearchX } from "lucide-react";
import { EmptyState, PageHeader, Pagination, QueryView, Skeleton } from "../components/common";
import { PrescriptionDetail } from "../components/prescriptions/PrescriptionDetail";
import { PrescriptionFormModal } from "../components/prescriptions/PrescriptionFormModal";
import { PrescriptionIndexList } from "../components/prescriptions/PrescriptionIndexList";
import { Button, Card, SearchInput, SegmentedControl } from "../components/ui";
import { useCan, useDebounced, useQuery } from "../hooks/useApp";
import { getContinuation, listPrescriptions } from "../services";
import { refreshBus } from "../services/refreshBus";
import { getWibTodayISO, shiftISODate } from "../utils/dates";
import { cn, formatNumber } from "../utils/format";
import { notifyResult } from "../utils/notify";
import { navigate } from "../utils/router";

const FILTERS = {
  OPEN: { label: "Aktif", query: () => ({ status: "OPEN" }) },
  ALL: { label: "Semua", query: () => ({}) },
  /** Sama dengan pengingat di Ringkasan: periodenya berakhir dalam 7 hari ke depan atau ke belakang. */
  CONTINUE: {
    label: "Perlu dilanjutkan",
    query: () => ({
      needsContinuation: "true",
      periodEndFrom: shiftISODate(getWibTodayISO(), -7),
      periodEndTo: shiftISODate(getWibTodayISO(), 7),
    }),
  },
  COMPLETED: { label: "Selesai", query: () => ({ status: "COMPLETED" }) },
  EXPIRED: { label: "Kedaluwarsa", query: () => ({ status: "EXPIRED" }) },
  DRAFT: { label: "Draf", query: () => ({ status: "DRAFT" }) },
  ARCHIVED: { label: "Arsip", query: () => ({ status: "ARCHIVED" }) },
  CANCELLED: { label: "Dibatalkan", query: () => ({ status: "CANCELLED" }) },
};

const isWideScreen = () => window.matchMedia("(min-width: 768px)").matches;

/** #/resep, /resep/<id>, dan /resep/baru[/<patientId>] yang membuka formulir. */
export function Prescriptions({ params }) {
  const allow = useCan();
  const [first, patientId] = params;
  const wantsNew = first === "baru";
  const selectedId = wantsNew ? null : (first ?? null);
  const canReadFull = allow(["prescriptions.read.all", "prescriptions.read.own"]);
  const canCreate = allow("prescriptions.create");

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("OPEN");
  const [page, setPage] = useState(1);
  /** { patientId }, { prescription }, atau { continuation } */
  const [form, setForm] = useState(null);
  const term = useDebounced(search.trim());
  const load = useCallback(() => listPrescriptions({ search: term, page, ...FILTERS[filter].query() }), [term, page, filter]);
  const list = useQuery(load);
  const firstId = list.data?.[0]?.id;

  useEffect(() => {
    if (!wantsNew) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- alamat ini perintah sekali pakai: dibuka lalu dihapus dari riwayat
    if (canCreate) setForm({ patientId });
    navigate("resep", { replace: true, from: params });
  }, [wantsNew, canCreate, patientId, params]);

  // Di layar lebar panel kanan tidak pernah kosong. Pilihannya masuk alamat, jadi tidak ikut berubah saat mencari.
  useEffect(() => {
    if (!selectedId && !wantsNew && firstId && isWideScreen()) navigate(`resep/${firstId}`, { replace: true, from: params });
  }, [selectedId, wantsNew, firstId, params]);

  async function startContinuation(id) {
    const result = await getContinuation(id);
    if (!result.ok) return notifyResult(result);
    setForm({ continuation: result.data.next });
  }

  const isFiltered = term !== "" || (canReadFull && filter !== "ALL");
  return (
    <div className="space-y-5 md:space-y-0 md:flex md:flex-col md:gap-4 md:flex-1 md:min-h-0">
      <div className={cn("shrink-0", selectedId && "hidden md:block")}>
        <PageHeader title="Resep" count={list.meta && `${formatNumber(list.meta.total)} resep`}>
          {canCreate && (
            <Button write className="max-md:hidden" onClick={() => setForm({})}>
              <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              Resep baru
            </Button>
          )}
        </PageHeader>
      </div>

      <div className="flex flex-col md:flex-row items-stretch gap-5 md:flex-1 md:min-h-0">
        <section
          aria-label="Daftar resep"
          className={cn(
            "w-full md:w-[300px] lg:w-[356px] xl:w-[380px] shrink-0 flex flex-col gap-3 md:h-full md:min-h-0",
            selectedId && "hidden md:flex"
          )}
        >
          <div className="shrink-0 space-y-3">
            <SearchInput
              data-page-search
              aria-label="Cari resep"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Cari pasien, RM, dokter, obat"
              inputClassName="bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
            />
            {canReadFull && (
              <SegmentedControl
                size="sm"
                label="Saringan resep"
                value={filter}
                onChange={(value) => {
                  setFilter(value);
                  setPage(1);
                }}
                options={Object.entries(FILTERS)
                  .filter(([value]) => value !== "CONTINUE" || canCreate)
                  .map(([value, { label }]) => ({ value, label }))}
                onCanvas
                className="w-full md:flex-wrap md:rounded-[20px]"
              />
            )}
          </div>

          <div className="md:flex-1 md:min-h-0 md:overflow-y-auto overscroll-contain p-0.5 md:pr-1.5 pb-2 space-y-3">
            <QueryView
              query={list}
              skeleton={<Skeleton rows={4} className="h-[88px] bg-white/75" />}
              isEmpty={list.data?.length === 0}
              empty={
                <Card>
                  <EmptyState
                    icon={isFiltered ? SearchX : ClipboardList}
                    title={isFiltered ? "Tidak ada resep yang cocok" : "Belum ada resep"}
                    action={
                      isFiltered &&
                      canReadFull && (
                        <Button
                          variant="soft"
                          size="sm"
                          onClick={() => {
                            setSearch("");
                            setFilter("ALL");
                            setPage(1);
                          }}
                        >
                          Tampilkan semua
                        </Button>
                      )
                    }
                  >
                    {isFiltered ? "Periksa kata pencarian atau pilih status lain." : "Resep yang dicatat akan tampil di sini."}
                  </EmptyState>
                </Card>
              }
            >
              {(rows) => <PrescriptionIndexList prescriptions={rows} selectedId={selectedId} onSelect={(id) => navigate(`resep/${id}`)} />}
            </QueryView>
            <Pagination meta={list.meta} onPage={setPage} />
          </div>
        </section>

        <section
          aria-label="Detail resep"
          className={cn(
            "w-full flex-1 min-w-0 md:h-full md:min-h-0 md:overflow-y-auto overscroll-contain md:pr-1.5 md:pb-3",
            !selectedId && "hidden md:block"
          )}
        >
          {selectedId ? (
            <PrescriptionDetail
              key={selectedId}
              id={selectedId}
              onEdit={(prescription) => setForm({ prescription })}
              onContinue={startContinuation}
              onChanged={list.reload}
            />
          ) : (
            <Card>
              <EmptyState icon={ClipboardList} title="Pilih resep di sebelah kiri">
                Sisa obat, penyerahan, dan histori resep akan tampil di sini.
              </EmptyState>
            </Card>
          )}
        </section>
      </div>

      {form && (
        <PrescriptionFormModal
          {...form}
          onClose={() => setForm(null)}
          onSaved={(prescription) => {
            list.reload();
            if (prescription.id === selectedId) refreshBus.emit();
            else navigate(`resep/${prescription.id}`);
          }}
        />
      )}
    </div>
  );
}
