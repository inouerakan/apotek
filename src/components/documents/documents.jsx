import React from "react";
import logoImg from "../../assets/images/logo.jpg";
import { formatDateWIB, formatTimestampWIB } from "../../utils/dates";
import { cn, formatNumber, formatQty, formatRupiah } from "../../utils/format";
import { PAYMENT_METHODS } from "../../utils/labels";
import { Notice } from "../common";
import { DocField, LetterDocument, RecipeLine, Signature, reprintLabel, scheduleLabel } from "./LetterDocument";

const GENDER = { MALE: "Laki-laki", FEMALE: "Perempuan" };

/** Surat resep: instruksi dokter apa adanya, tanpa harga. */
export function PrescriptionDocument({ data, ref }) {
  const { prescription, patient, doctor } = data;
  const birth = [formatDateWIB(patient.birth_date), GENDER[patient.gender]].filter((part) => part && part !== "-").join(" · ");
  return (
    <LetterDocument
      ref={ref}
      pharmacy={data.pharmacy}
      title="Surat Resep"
      isVoided={prescription.status === "CANCELLED"}
      reprint={reprintLabel(data)}
      identity={
        <>
          <DocField label="No. Resep" mono>
            {prescription.prescription_no}
          </DocField>
          <DocField label="Pasien">{patient.name}</DocField>
          <DocField label="Tanggal">{formatDateWIB(prescription.prescription_date)}</DocField>
          <DocField label="No. RM" mono>
            {patient.medical_record_no}
          </DocField>
          <DocField label="Jadwal">{scheduleLabel(prescription)}</DocField>
          <DocField label="Lahir">{birth}</DocField>
          {prescription.valid_until && <DocField label="Berlaku s.d.">{formatDateWIB(prescription.valid_until)}</DocField>}
        </>
      }
      rows={prescription.items.map((item) => (
        <RecipeLine
          key={item.id}
          name={item.medicine_name}
          quantity={formatQty(item.quantity_prescribed, item.unit)}
          instruction={item.dosage_instruction}
        >
          {item.notes && <div className="text-[12px] text-[#5C5C60]">{item.notes}</div>}
        </RecipeLine>
      ))}
      footer={
        <div className="flex justify-end">
          <Signature role="Dokter" name={doctor?.name} license={doctor?.license_no && `SIP ${doctor.license_no}`} />
        </div>
      }
    >
      {prescription.notes && (
        <p className="text-[12.5px]">
          <strong>Catatan:</strong> {prescription.notes}
        </p>
      )}
    </LetterDocument>
  );
}

/** Notasi apotek: "det orig" bila seluruhnya sudah diserahkan, "det x / nedet y" bila sebagian. */
export function dispensingNotation(item) {
  const total = Number(item.quantity_dispensed_total);
  const remaining = Number(item.quantity_remaining);
  if (total === 0) return "nedet";
  if (remaining === 0) return "det orig";
  return `det ${formatQty(total, item.unit)} · nedet ${formatQty(remaining, item.unit)}`;
}

/** Salinan resep (apograph): seluruh item resep beserta yang sudah dan belum diserahkan. */
export function ApographDocument({ data, ref }) {
  return (
    <LetterDocument
      ref={ref}
      pharmacy={data.pharmacy}
      title="Salinan Resep"
      subtitle="Apograph"
      isVoided={data.is_voided}
      reprint={reprintLabel(data)}
      identity={
        <>
          <DocField label="No. Resep" mono>
            {data.prescription_no}
          </DocField>
          <DocField label="Pasien">{data.patient.name}</DocField>
          <DocField label="Tgl. Resep">{formatDateWIB(data.prescription_date)}</DocField>
          <DocField label="No. RM" mono>
            {data.patient.medical_record_no}
          </DocField>
          <DocField label="Dokter">{data.doctor?.name}</DocField>
          <DocField label="Diserahkan">{formatTimestampWIB(data.dispensed_at)}</DocField>
          <DocField label="Jadwal">{scheduleLabel(data)}</DocField>
          <DocField label="Penyerahan">ke-{data.event_no}</DocField>
        </>
      }
      rows={data.items.map((item, index) => (
        <RecipeLine
          key={index}
          name={item.medicine_name}
          quantity={formatQty(item.quantity_prescribed, item.unit)}
          instruction={item.dosage_instruction}
        >
          <div className="flex flex-wrap justify-between gap-x-3 font-mono text-[11.5px] tabular-nums">
            <span className="text-[#5C5C60]">Diserahkan kali ini: {formatQty(item.quantity_dispensed_now, item.unit)}</span>
            <span className={cn("font-semibold", Number(item.quantity_remaining) > 0 ? "text-[#A85010]" : "text-[#166534]")}>
              {dispensingNotation(item)}
            </span>
          </div>
        </RecipeLine>
      ))}
      footer={
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="font-serif italic text-[14px] font-bold">p.c.c.</div>
            <div className="text-[11px] text-[#5C5C60]">Pro copy conform: sesuai resep asli</div>
            <div className="text-[11px] text-[#5C5C60] pt-1">Diserahkan oleh {data.dispensed_by_name}</div>
          </div>
          <Signature
            role="Apoteker"
            name={data.pharmacy.pharmacist_name}
            license={data.pharmacy.sipa_no && `SIPA ${data.pharmacy.sipa_no}`}
          />
        </div>
      }
    >
      {data.is_voided && (
        <Notice tone="danger" title="Penyerahan dibatalkan">
          {data.void_reason} · {formatTimestampWIB(data.voided_at)}
        </Notice>
      )}
    </LetterDocument>
  );
}

/** Salinan resep sebagai teks, untuk tombol "Salin". */
export function apographText(data) {
  const { pharmacy } = data;
  return [
    pharmacy.pharmacy_name,
    [pharmacy.address, pharmacy.phone && `Telp. ${pharmacy.phone}`].filter(Boolean).join(" · "),
    "",
    `SALINAN RESEP${data.is_voided ? " (DIBATALKAN)" : ""}`,
    `No. Resep  : ${data.prescription_no}`,
    `Tgl. Resep : ${formatDateWIB(data.prescription_date)}`,
    `Dokter     : ${data.doctor?.name ?? "-"}`,
    `Pasien     : ${data.patient.name} (${data.patient.medical_record_no})`,
    `Diserahkan : ${formatTimestampWIB(data.dispensed_at)}`,
    "",
    ...data.items.flatMap((item) => [
      `R/ ${item.medicine_name} No. ${formatQty(item.quantity_prescribed, item.unit)}`,
      ...(item.dosage_instruction ? [`   S ${item.dosage_instruction}`] : []),
      `   ${dispensingNotation(item)}`,
    ]),
    ...(data.is_voided ? ["", `Alasan pembatalan: ${data.void_reason}`] : []),
    "",
    `p.c.c. ${pharmacy.pharmacist_name ?? ""}`.trim(),
  ]
    .filter((line, index) => line !== "" || index > 1)
    .join("\n");
}

const Row = ({ label, value, strong = false }) => (
  <div className={cn("flex justify-between gap-2", strong && "font-bold text-[1.15em]")}>
    <span>{label}</span>
    <span className="whitespace-nowrap">{value}</span>
  </div>
);
const Rule = () => <div className="border-t border-dashed border-black my-[1.5mm]" />;

/** Struk kertas gulung 58 atau 80 mm. Semua ukuran dalam mm supaya pratinjau sama dengan hasil cetak. */
export function ReceiptDocument({ data, ref }) {
  const { pharmacy } = data;
  const width = pharmacy.receipt_paper_width;
  return (
    <article
      ref={ref}
      aria-label="Struk pembelian"
      style={{ width: `${width}mm`, padding: width === 58 ? "3mm 5mm" : "4mm", fontSize: width === 58 ? "10px" : "11.5px" }}
      className="print-receipt mx-auto bg-white text-black font-mono tabular-nums leading-[1.45] shadow-[0_2px_12px_rgba(0,0,0,0.08)]"
    >
      <header className="text-center">
        <img src={logoImg} alt="" width="44" height="44" className="mx-auto mb-[1mm] rounded-full object-contain" />
        <div className="font-sans font-bold text-[1.25em] leading-tight">{pharmacy.pharmacy_name}</div>
        {pharmacy.address && <div>{pharmacy.address}</div>}
        {pharmacy.phone && <div>Telp. {pharmacy.phone}</div>}
      </header>
      {(data.is_voided || data.previous_prints > 0) && (
        <div className="text-center font-bold mt-[1.5mm]">
          {data.is_voided && <div className="border-2 border-black py-[0.5mm]">DIBATALKAN / VOID</div>}
          {data.previous_prints > 0 && <div className="font-normal">{reprintLabel(data)}</div>}
        </div>
      )}
      <Rule />
      <Row label="No." value={data.receipt_no} />
      <Row label="Waktu" value={formatTimestampWIB(data.sold_at)} />
      <Row label="Kasir" value={data.cashier_name} />
      {data.patient_name && <Row label="Pasien" value={data.patient_name} />}
      {data.medical_record_no && <Row label="No. RM" value={data.medical_record_no} />}
      {data.prescription_no && <Row label="Resep" value={data.prescription_no} />}
      <Rule />
      {data.items.map((item, index) => (
        <div key={index} className="mb-[1mm] break-inside-avoid">
          <div className="font-sans font-semibold break-words">{item.medicine_name}</div>
          <Row label={`${formatQty(item.qty, item.unit)} x ${formatNumber(item.unit_selling_price)}`} value={formatNumber(item.line_total)} />
          {item.line_discount > 0 && <div className="text-[0.92em]">Termasuk diskon {formatNumber(item.line_discount)}</div>}
        </div>
      ))}
      <Rule />
      <Row label="Subtotal" value={formatNumber(data.subtotal)} />
      {data.discount_total > 0 && <Row label="Diskon" value={`-${formatNumber(data.discount_total)}`} />}
      {data.consultation_fee > 0 && <Row label="Biaya konsultasi" value={formatNumber(data.consultation_fee)} />}
      <Row strong label="TOTAL" value={formatRupiah(data.grand_total)} />
      <Rule />
      {data.payments.map((payment, index) => (
        <Row key={index} label={PAYMENT_METHODS[payment.method]} value={formatNumber(payment.amount)} />
      ))}
      <Row label="Kembalian" value={formatNumber(data.change_amount)} />
      {data.is_voided && <p className="mt-[1.5mm]">Alasan pembatalan: {data.void_reason}</p>}
      {pharmacy.receipt_footer && (
        <>
          <Rule />
          <p className="text-center whitespace-pre-line">{pharmacy.receipt_footer}</p>
        </>
      )}
    </article>
  );
}
