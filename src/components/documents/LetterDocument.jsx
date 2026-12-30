import React from "react";
import logoImg from "../../assets/images/logo.jpg";
import { formatDateWIB, formatTimestampWIB } from "../../utils/dates";
import { cn } from "../../utils/format";

/** Penanda cetak ulang yang sama untuk semua dokumen. */
export const reprintLabel = (data) =>
  data.previous_prints > 0 ? `Cetak ulang ke-${data.previous_prints} · ${formatTimestampWIB(data.printed_at)}` : "";

/** Baris "label  isi" di kepala dokumen. */
export function DocField({ label, mono = false, children }) {
  return (
    <div className="flex gap-2 text-[12px]">
      <span className="text-[#5C5C60] w-[92px] shrink-0">{label}</span>
      <span className={cn("text-[#141416] font-medium min-w-0 break-words", mono && "font-mono tabular-nums")}>{children || "-"}</span>
    </div>
  );
}

function VoidStamp() {
  return (
    <div aria-hidden="true" className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-20">
      <div className="rotate-[-18deg] border-[3px] border-[#B91C1C]/80 rounded-[12px] px-5 py-2 bg-white/85 text-center">
        <div className="text-[24px] font-extrabold tracking-[0.14em] text-[#B91C1C] leading-none">DIBATALKAN</div>
        <div className="font-mono text-[12px] font-bold tracking-[0.24em] text-[#B91C1C] mt-1">VOID</div>
      </div>
    </div>
  );
}

export function Letterhead({ pharmacy }) {
  const contact = [pharmacy.address, pharmacy.phone && `Telp. ${pharmacy.phone}`].filter(Boolean).join(" · ");
  const pharmacist = [pharmacy.pharmacist_name, pharmacy.sipa_no && `SIPA ${pharmacy.sipa_no}`].filter(Boolean).join(" · ");
  return (
    <header className="pb-3 mb-3 border-b-2 border-[#141416] flex items-center justify-center gap-3">
      <img src={logoImg} alt="" width="48" height="48" className="w-12 h-12 rounded-full object-contain bg-white shrink-0" />
      <div className="min-w-0">
        <div className="text-[18px] font-bold tracking-[0.02em] uppercase text-[#141416] leading-tight">{pharmacy.pharmacy_name}</div>
        {contact && <p className="text-[11.5px] text-[#5C5C60] leading-snug">{contact}</p>}
        {pharmacy.sia_no && <p className="font-mono text-[11px] text-[#5C5C60]">SIA {pharmacy.sia_no}</p>}
        {pharmacist && <p className="text-[11px] text-[#5C5C60]">Apoteker: {pharmacist}</p>}
      </div>
    </header>
  );
}

/**
 * Dokumen A4: kop dan identitas berada di <thead>, sehingga berulang di setiap halaman cetak.
 * `rows` adalah daftar item; tiap item tidak akan terpotong di tengah halaman.
 */
export function LetterDocument({ pharmacy, title, subtitle, identity, rows, children, footer, isVoided = false, reprint, ref }) {
  return (
    <article
      ref={ref}
      aria-label={title}
      className="print-letter relative overflow-hidden rounded-[20px] bg-white border border-[#E3E3E3] px-5 py-6 sm:px-7 text-[#141416]"
    >
      {isVoided && <VoidStamp />}
      <table className={cn("relative w-full border-collapse", isVoided && "opacity-75")}>
        <thead>
          <tr>
            <td className="p-0 text-left font-normal">
              <Letterhead pharmacy={pharmacy} />
              <div className="text-center mb-3">
                <h3 className="text-[15px] font-bold tracking-[0.1em] uppercase leading-tight">
                  {title}
                  {isVoided && " (dibatalkan)"}
                </h3>
                {subtitle && <div className="text-[11px] text-[#5C5C60]">{subtitle}</div>}
                {reprint && <div className="font-mono text-[10.5px] text-[#A85010] mt-0.5">{reprint}</div>}
              </div>
              <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1 rounded-[14px] border border-[#E3E3E3] p-3 mb-3">{identity}</div>
            </td>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="break-inside-avoid">
              <td className={cn("p-0 py-2.5 align-top", index > 0 && "border-t border-dashed border-[#CFCFCF]")}>
                {row}
                {/* Tanda tangan satu baris dengan item terakhir, supaya tidak pernah berdiri sendiri di halaman kosong. */}
                {index === rows.length - 1 && (
                  <div className="pt-6 space-y-4">
                    {children}
                    {footer}
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

/** Satu obat: "R/ Nama  No. jumlah" lalu aturan pakai. */
export function RecipeLine({ name, quantity, instruction, children }) {
  return (
    <div className="flex items-start gap-3">
      <span className="font-serif italic font-bold text-[18px] leading-none pt-0.5 shrink-0 w-7">R/</span>
      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex items-baseline justify-between gap-x-3 gap-y-0.5 flex-wrap">
          <span className="text-[14px] font-semibold break-words min-w-0">{name}</span>
          <span className="font-mono text-[12px] tabular-nums whitespace-nowrap">No. {quantity}</span>
        </div>
        {instruction && (
          <div className="text-[12.5px]">
            <span className="font-serif italic font-semibold mr-1.5">S</span>
            {instruction}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function Signature({ role, name, license }) {
  return (
    <div className="w-[200px] text-center text-[12px]">
      <div className="text-[#5C5C60]">{role}</div>
      <div className="h-14 border-b border-dashed border-[#8E8E93]" />
      <div className="font-semibold pt-1">{name || "\u00a0"}</div>
      {license && <div className="font-mono text-[10.5px] text-[#5C5C60]">{license}</div>}
    </div>
  );
}

export const scheduleLabel = (data) =>
  data.repeat_schedule === "MONTHLY"
    ? `Bulanan, ${formatDateWIB(data.period_start)} s.d. ${formatDateWIB(data.period_end)}`
    : "Sekali";
