import React, { useCallback, useState } from "react";
import { Archive, ArchiveRestore, Ban, CalendarDays, CalendarPlus, CheckCircle2, Clock, FileText, Lock, Pencil, Printer, Repeat, Stethoscope } from "lucide-react";
import { useCan, useQuery, useSession } from "../../hooks/useApp";
import { archivePrescription, cancelPrescription, getContinuation, getPrescription, listDispensingEvents, restorePrescription } from "../../services";
import { formatDateWIB, formatTimestampWIB } from "../../utils/dates";
import { cn, formatNumber, formatQty, formatRupiah } from "../../utils/format";
import { notify, notifyResult } from "../../utils/notify";
import { navigate } from "../../utils/router";
import { ConfirmDialog, EmptyState, Notice, QueryView, Skeleton } from "../common";
import { DocumentDialog } from "../documents/DocumentDialog";
import { MobileDetailHeader } from "../layout/AppShell";
import { SaleRecordDialog, recordOfEvent } from "../sales/SaleRecordDialog";
import { ChangeBanner } from "../sales/TransactionParts";
import { Button, Card, PrescriptionStatusBadge, SegmentedControl, TransactionStatusBadge } from "../ui";
import { DispenseCard } from "./DispenseCard";
import { ConsultationFeeModal, LinkMedicineModal } from "./PrescriptionDialogs";
import { QuotaItemCard } from "./QuotaItemCard";

const LOCKED = {
  DRAFT: ["Masih draf", "Sahkan resep ini dulu lewat tombol Ubah. Obatnya belum bisa diserahkan."],
  COMPLETED: ["Semua obat sudah diserahkan", "Untuk pengambilan berikutnya, buat resep baru."],
  EXPIRED: ["Lewat masa berlaku", "Obat tidak bisa diserahkan. Masa berlaku hanya boleh diperpanjang atas keputusan dokter."],
  ARCHIVED: ["Diarsipkan", "Pulihkan resep ini bila obatnya masih akan diserahkan."],
  CANCELLED: ["Dibatalkan", ""],
};
const FEE_STATUS = { UNBILLED: "belum ditagih", BILLED: "sudah ditagih", REVERSED: "akan ditagih ulang", WAIVED: "dibebaskan" };
const EDITABLE = ["DRAFT", "ACTIVE", "PARTIALLY_DISPENSED", "EXPIRED"];

const Fact = ({ icon: Icon, children }) => (
  <span className="inline-flex items-center gap-1.5">
    <Icon className="w-3.5 h-3.5 text-[#5C5C60] shrink-0" strokeWidth={1.85} aria-hidden="true" />
    <span>{children}</span>
  </span>
);

export function PrescriptionDetail({ id, onEdit, onContinue, onChanged }) {
  const allow = useCan();
  const { user } = useSession();
  const [tab, setTab] = useState("obat");
  const [dialog, setDialog] = useState(null);
  const [finished, setFinished] = useState(null);
  const close = () => setDialog(null);
  const canReadFull = allow(["prescriptions.read.all", "prescriptions.read.own"]);

  const load = useCallback(() => getPrescription(id), [id]);
  const loadEvents = useCallback(() => listDispensingEvents({ prescriptionId: id, pageSize: 50 }), [id]);
  const query = useQuery(load, { keepPrevious: false });
  const events = useQuery(allow("dispensing.read") ? loadEvents : null, { keepPrevious: false });
  const data = query.data;

  const refresh = () => {
    query.reload();
    events.reload();
    onChanged();
  };

  function handleDispensed(result) {
    setDialog({ type: "receipt", result });
    // Kasir tidak lagi boleh membaca resep yang sudah selesai, jadi jangan dimuat ulang.
    if (canReadFull || result.prescription.status !== "COMPLETED") query.reload();
    events.reload();
    onChanged();
  }

  async function handleRejected(rejection) {
    const latest = await query.reload();
    const stillOpen = latest?.ok && ["ACTIVE", "PARTIALLY_DISPENSED"].includes(latest.data.status);
    if (!stillOpen) notify(rejection.error, "error");
    onChanged();
  }

  function closeReceipt() {
    // Layar tetap di pasien ini. Bila kembali ke daftar, layar lebar langsung membuka resep pasien lain.
    if (dialog.result.prescription.status === "COMPLETED" && !canReadFull) setFinished({ name: data.patient_name, no: data.prescription_no });
    close();
  }

  const mayChange = data && (allow("prescriptions.update.any") || (allow("prescriptions.update.own") && data.doctor_id === user.doctor_id));
  const isOpen = data && ["ACTIVE", "PARTIALLY_DISPENSED"].includes(data.status);
  const wasDispensed = data?.items.some((item) => item.quantity_dispensed > 0);
  const canContinue = data?.repeat_schedule === "MONTHLY" && !["DRAFT", "CANCELLED"].includes(data.status) && allow("prescriptions.create") && canReadFull;

  const actions = data && (
    <div className="flex flex-wrap items-center gap-2">
      {canContinue && (
        <Button size="sm" write onClick={() => onContinue(id)}>
          <CalendarPlus className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
          Buat resep bulan berikutnya
        </Button>
      )}
      {mayChange && EDITABLE.includes(data.status) && (
        <Button variant="secondary" size="sm" write onClick={() => onEdit(data)}>
          <Pencil className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
          Ubah
        </Button>
      )}
      {canReadFull && (
        <Button variant="secondary" size="sm" onClick={() => setDialog({ type: "letter" })}>
          <Printer className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
          Surat resep
        </Button>
      )}
      {mayChange && allow("prescriptions.archive") && data.status === "ARCHIVED" && (
        <Button
          variant="soft"
          size="sm"
          write
          onClick={async () => notifyResult(await restorePrescription(id), `Resep ${data.prescription_no} dipulihkan.`) && refresh()}
        >
          <ArchiveRestore className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
          Pulihkan
        </Button>
      )}
      {mayChange && allow("prescriptions.archive") && !["DRAFT", "CANCELLED", "ARCHIVED"].includes(data.status) && (
        <Button variant="soft" size="sm" write onClick={() => setDialog({ type: "archive" })}>
          <Archive className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
          Arsipkan
        </Button>
      )}
      {mayChange && allow("prescriptions.cancel") && !wasDispensed && EDITABLE.includes(data.status) && (
        <Button variant="danger" size="sm" write onClick={() => setDialog({ type: "cancel" })}>
          <Ban className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
          Batalkan
        </Button>
      )}
    </div>
  );

  if (finished) {
    return (
      <>
        <MobileDetailHeader title={finished.name} subtitle={finished.no} onBack={() => navigate("resep")} />
        <Card>
          <EmptyState icon={CheckCircle2} title={`Resep ${finished.name} selesai`}>
            Semua obatnya sudah diserahkan. Struk dan salinan resepnya ada di Histori.
          </EmptyState>
        </Card>
      </>
    );
  }

  return (
    <>
      <MobileDetailHeader title={data?.patient_name ?? "Resep"} subtitle={data?.prescription_no} onBack={() => navigate("resep")}>
        {data && <PrescriptionStatusBadge status={data.status} />}
      </MobileDetailHeader>

      <QueryView
        query={query}
        skeleton={
          <Card className="p-6">
            <Skeleton rows={3} className="h-24" />
          </Card>
        }
      >
        {(prescription) => (
          <div className="space-y-5">
            <Card className="p-5 md:p-6 space-y-4">
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-[20px] md:text-[22px] font-semibold tracking-[-0.02em] leading-tight">{prescription.patient_name}</h2>
                  <PrescriptionStatusBadge status={prescription.status} />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[12px] font-mono tabular-nums">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#18181A] text-white font-medium">{prescription.medical_record_no}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#F1F1F1] text-[#5C5C60]">{prescription.prescription_no}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px] text-[#141416]">
                  <Fact icon={Stethoscope}>{prescription.doctor_name}</Fact>
                  <Fact icon={CalendarDays}>Resep {formatDateWIB(prescription.prescription_date)}</Fact>
                  {prescription.repeat_schedule === "MONTHLY" && (
                    <Fact icon={Repeat}>
                      Bulanan, {formatDateWIB(prescription.period_start)} sampai {formatDateWIB(prescription.period_end)}
                    </Fact>
                  )}
                  <Fact icon={Lock}>{prescription.valid_until ? `Berlaku sampai ${formatDateWIB(prescription.valid_until)}` : "Tanpa batas berlaku"}</Fact>
                  <Fact icon={Clock}>
                    Dicatat {formatTimestampWIB(prescription.recorded_at)} oleh {prescription.created_by_name}
                  </Fact>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
                  <span className="text-[#5C5C60]">Biaya konsultasi</span>
                  <span className="font-mono tabular-nums">
                    {formatRupiah(prescription.consultation_fee)}, <span className="font-sans">{FEE_STATUS[prescription.consultation_fee_status]}</span>
                  </span>
                  {mayChange && allow("consultation_fee.waive") && prescription.consultation_fee_status !== "BILLED" && EDITABLE.includes(prescription.status) && (
                    <Button variant="ghost" size="sm" write onClick={() => setDialog({ type: "fee" })}>
                      Ubah biaya
                    </Button>
                  )}
                </div>
              </div>

              {actions}

              {prescription.notes && (
                <Notice icon={FileText}>
                  <span className="whitespace-pre-line">{prescription.notes}</span>
                </Notice>
              )}
              {LOCKED[prescription.status] && (
                <Notice tone={["EXPIRED", "CANCELLED"].includes(prescription.status) ? "danger" : "muted"} icon={Lock} title={LOCKED[prescription.status][0]}>
                  {prescription.cancel_reason || LOCKED[prescription.status][1]}
                </Notice>
              )}
              {canContinue && prescription.has_continuation && <Notice>Resep bulan berikutnya sudah dibuat.</Notice>}
            </Card>

            {allow("dispensing.read") && (
              <SegmentedControl
                fullWidth
                label="Bagian resep"
                value={tab}
                onChange={setTab}
                options={[
                  { value: "obat", label: isOpen ? "Sisa dan penyerahan" : "Obat" },
                  { value: "histori", label: "Histori", count: events.data?.length },
                ]}
                onCanvas
                className="md:hidden"
              />
            )}

            <div className={cn(tab !== "obat" && "hidden md:block")}>
              {isOpen && allow("dispensing.create") ? (
                <DispenseCard
                  prescription={prescription}
                  onLink={mayChange && allow("prescriptions.update.any") ? (item) => setDialog({ type: "link", item }) : undefined}
                  onDispensed={handleDispensed}
                  onRejected={handleRejected}
                />
              ) : (
                <Card className="p-5 md:p-6 space-y-4">
                  <h3 className="text-[16px] font-semibold">Obat pada resep ini</h3>
                  <ul className="space-y-3">
                    {prescription.items.map((item) => (
                      <QuotaItemCard
                        key={item.id}
                        item={item}
                        locked={!isOpen}
                        onLink={
                          mayChange && allow("prescriptions.update.any") && EDITABLE.includes(prescription.status)
                            ? () => setDialog({ type: "link", item })
                            : undefined
                        }
                      />
                    ))}
                  </ul>
                </Card>
              )}
            </div>

            {allow("dispensing.read") && (
              <div className={cn(tab !== "histori" && "hidden md:block")}>
                <EventHistory query={events} onOpen={(event) => setDialog({ type: "event", event })} />
              </div>
            )}

            {canReadFull && prescription.repeat_schedule === "MONTHLY" && <MonthlyHistory id={id} />}
          </div>
        )}
      </QueryView>

      {dialog?.type === "receipt" && (
        <DocumentDialog
          title="Obat diserahkan"
          documents={[
            { type: "RECEIPT", id: dialog.result.sale.id },
            { type: "APOGRAPH", id: dialog.result.dispensing_event_id },
          ]}
          banner={<ChangeBanner sale={dialog.result.sale} />}
          closeLabel="Selesai"
          onClose={closeReceipt}
        />
      )}
      {dialog?.type === "letter" && <DocumentDialog documents={[{ type: "PRESCRIPTION", id }]} onClose={close} />}
      {dialog?.type === "event" && <SaleRecordDialog {...recordOfEvent(dialog.event)} onClose={close} onVoided={refresh} />}
      {dialog?.type === "link" && <LinkMedicineModal prescription={data} item={dialog.item} onClose={close} onSaved={refresh} />}
      {dialog?.type === "fee" && <ConsultationFeeModal prescription={data} onClose={close} onSaved={refresh} />}
      <ConfirmDialog
        open={dialog?.type === "archive"}
        onClose={close}
        title="Arsipkan resep"
        confirmLabel="Arsipkan"
        action={() => archivePrescription(id)}
        onDone={() => {
          notify(`Resep ${data.prescription_no} diarsipkan.`, "info");
          refresh();
        }}
      >
        Sisa obat pada resep {data?.patient_name} tidak bisa diserahkan selama diarsipkan. Histori penyerahannya tetap tersimpan
        dan resep bisa dipulihkan.
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog?.type === "cancel"}
        onClose={close}
        title="Batalkan resep"
        confirmLabel="Batalkan resep"
        danger
        reasonLabel="Alasan pembatalan"
        reasonPlaceholder="Misalnya salah memilih pasien"
        action={(reason) => cancelPrescription(id, reason)}
        onDone={() => {
          notify(`Resep ${data.prescription_no} dibatalkan.`, "info");
          refresh();
        }}
      >
        Resep {data?.patient_name} tidak bisa dipakai lagi dan pembatalan ini tidak bisa diurungkan.
      </ConfirmDialog>
    </>
  );
}

function EventHistory({ query, onOpen }) {
  return (
    <Card className="p-5 md:p-6 space-y-4">
      <h3 className="text-[16px] font-semibold">Histori penyerahan</h3>
      <QueryView
        query={query}
        skeleton={<Skeleton rows={2} className="h-16" />}
        isEmpty={query.data?.length === 0}
        empty={<p className="py-6 text-center text-[13px] text-[#5C5C60]">Belum ada obat yang diserahkan dari resep ini.</p>}
      >
        {(events) => (
          <ul className="rounded-[20px] border border-[#EFEFEF] divide-y divide-[#EFEFEF] overflow-hidden">
            {events.map((event) => {
              const isVoided = event.status === "VOIDED";
              return (
                <li key={event.id}>
                  <button type="button" onClick={() => onOpen(event)} className="tap-clean w-full text-left p-4 space-y-2.5 hover:bg-[#FAFAFA] transition-colors">
                    <span className="flex flex-wrap items-start justify-between gap-2">
                      <span className="min-w-0">
                        <span className="flex items-center gap-2 flex-wrap">
                          <span className={cn("font-mono text-[12.5px] font-medium tabular-nums", isVoided && "line-through text-[#5C5C60]")}>
                            {formatTimestampWIB(event.dispensed_at)}
                          </span>
                          <TransactionStatusBadge status={event.status} />
                        </span>
                        <span className="block text-[12.5px] text-[#5C5C60]">
                          Ke-{event.event_no} oleh {event.dispensed_by_name}
                          {event.notes ? `. ${event.notes}` : ""}
                        </span>
                      </span>
                      <span className="text-right font-mono tabular-nums">
                        <span className="block text-[13px] font-semibold">{formatRupiah(event.grand_total)}</span>
                        <span className="block text-[12px] text-[#5C5C60]">{event.receipt_no}</span>
                      </span>
                    </span>
                    <span className="flex flex-wrap gap-1.5">
                      {event.items.map((item) => (
                        <span key={item.prescription_item_id} className="rounded-[12px] px-3 py-1.5 text-[12px] font-mono tabular-nums bg-[#F9F9F9] border border-[#EFEFEF] inline-flex items-center gap-2 flex-wrap">
                          <span className="font-sans font-medium">{item.medicine_name}</span>
                          <strong>{formatQty(item.qty_dispensed, item.unit)}</strong>
                          <span className="text-[#5C5C60]">sisa {formatNumber(item.remaining_after)}</span>
                        </span>
                      ))}
                    </span>
                    {isVoided && (
                      <span className="block rounded-[12px] bg-[#FEECEC]/70 px-3 py-2 text-[12.5px] text-[#B91C1C] leading-snug">
                        Dibatalkan {event.voided_by_name}, {formatTimestampWIB(event.voided_at)}. {event.void_reason}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </QueryView>
    </Card>
  );
}

/** Obat dan aturan pakai dari bulan ke bulan, supaya dokter melihat perubahannya sebelum melanjutkan. */
function MonthlyHistory({ id }) {
  const load = useCallback(() => getContinuation(id), [id]);
  const query = useQuery(load, { keepPrevious: false });
  return (
    <Card className="p-5 md:p-6 space-y-4">
      <h3 className="text-[16px] font-semibold">Riwayat bulanan</h3>
      <QueryView query={query} skeleton={<Skeleton rows={2} className="h-16" />}>
        {({ history }) => (
          <ol className="divide-y divide-[#EFEFEF]">
            {history.map((month) => (
              <li key={month.id} className="py-3.5 first:pt-0 last:pb-0 grid grid-cols-1 sm:grid-cols-[190px_1fr] gap-x-5 gap-y-2">
                <div>
                  <button
                    type="button"
                    disabled={month.id === id}
                    onClick={() => navigate(`resep/${month.id}`)}
                    className="tap-clean min-h-11 md:min-h-0 text-left text-[13px] font-medium rounded-md enabled:underline enabled:underline-offset-4 enabled:decoration-[#C9C9CD] disabled:cursor-default"
                  >
                    {formatDateWIB(month.period_start)} sampai {formatDateWIB(month.period_end)}
                  </button>
                  <div className="font-mono text-[12px] text-[#5C5C60]">{month.id === id ? "Resep ini" : month.prescription_no}</div>
                </div>
                <ul className="space-y-1 text-[13px]">
                  {month.items.map((item) => (
                    <li key={item.id}>
                      <span className="font-medium">{item.medicine_name}</span>{" "}
                      <span className="font-mono text-[12.5px]">{formatQty(item.quantity_prescribed, item.unit)}</span>
                      {item.dosage_instruction && <span className="text-[#5C5C60]">, {item.dosage_instruction}</span>}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </QueryView>
    </Card>
  );
}
