import React from "react";
import { cn } from "../../utils/format";
import { DocField, Letterhead, Signature } from "./LetterDocument";

/** Lebar minimal supaya kolomnya tetap terbaca di ponsel; layarnya digeser, bukan suratnya yang diciutkan. */
const SHEET = { portrait: "min-w-[600px] max-w-[760px]", landscape: "min-w-[880px]" };
const CELL = "border border-[#8E8E93] px-2 py-1.5 align-top";

/** Di kertas posisinya tetap (fixed), sehingga berulang di setiap halaman. */
function Watermark({ text }) {
  return (
    <div aria-hidden="true" className="pointer-events-none select-none absolute print:fixed inset-0 flex items-center justify-center overflow-hidden">
      <span className={cn("rotate-[-28deg] font-extrabold tracking-[0.08em] text-[#B91C1C]/15 whitespace-nowrap", text.length > 6 ? "text-[72px]" : "text-[120px]")}>
        {text}
      </span>
    </div>
  );
}

function Block({ heading, fields }) {
  return (
    <div className="space-y-0.5 min-w-0">
      <p className="pb-0.5">{heading}</p>
      {fields.map(([label, value]) => (
        <DocField key={label} label={label}>
          {value}
        </DocField>
      ))}
    </div>
  );
}

function Row({ columns, cells }) {
  return (
    <tr className="break-inside-avoid">
      {cells.map(({ text, note }, index) => (
        <td key={columns[index].label} className={cn(CELL, "break-words", columns[index].align === "center" && "text-center")}>
          {text}
          {note && <span className="block text-[10.5px] text-[#5C5C60]">{note}</span>}
        </td>
      ))}
    </tr>
  );
}

/**
 * Surat pesanan A4. Isi, kolom, dan urutannya disusun server, jadi selalu sama dengan PDF-nya. Tempat tanda tangan
 * dan stempel dibiarkan kosong untuk dibubuhkan di atas kertas.
 */
export function OrderLetter({ data: letter, ref }) {
  const { columns, rows, signature } = letter;
  const revision = letter.revision > 0 ? ` · Revisi ${letter.revision}` : "";
  return (
    <article
      ref={ref}
      aria-label={letter.title}
      className={cn(
        "print-letter relative mx-auto print:min-w-0 print:max-w-none overflow-hidden rounded-[20px] bg-white border border-[#E3E3E3] px-7 py-6 text-[12px] text-[#141416]",
        SHEET[letter.orientation]
      )}
    >
      {letter.watermark && <Watermark text={letter.watermark} />}
      <div className="relative space-y-3">
        <Letterhead pharmacy={letter.pharmacy} />
        {letter.order_type === "REGULAR" ? (
          <>
            <div className="flex items-start justify-between gap-6">
              <Block {...letter.parties[0]} />
              <div className="font-mono text-[12px] pt-3 shrink-0">
                No : {letter.order_no}
                {revision}
              </div>
            </div>
            <div className="text-center pt-1">
              <h3 className="text-[15px] font-bold tracking-[0.08em] uppercase underline underline-offset-4 leading-tight">{letter.title}</h3>
              {letter.note && <p className="text-[11px] text-[#B91C1C] mt-1">{letter.note}</p>}
            </div>
          </>
        ) : (
          <>
            <div className="text-center">
              <h3 className="text-[15px] font-bold tracking-[0.06em] uppercase underline underline-offset-4 leading-tight">{letter.title}</h3>
              <div className="font-mono text-[12px] mt-0.5">
                Nomor : {letter.order_no}
                {revision}
              </div>
              {letter.note && <p className="text-[11px] text-[#B91C1C]">{letter.note}</p>}
            </div>
            <div className="grid grid-cols-2 gap-x-8">
              {letter.parties.map((party) => (
                <Block key={party.heading} {...party} />
              ))}
            </div>
            {letter.intro && <p>{letter.intro}</p>}
          </>
        )}
        <table className="w-full table-fixed border-collapse">
          <colgroup>
            {columns.map(({ label, width }) => (
              <col key={label} width={`${width}%`} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {columns.map(({ label, align }) => (
                <th key={label} scope="col" className={cn(CELL, "font-bold", align === "center" ? "text-center" : "text-left")}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, -1).map((cells, index) => (
              <Row key={index} columns={columns} cells={cells} />
            ))}
          </tbody>
          {/* Baris terakhir satu kelompok dengan penutup, supaya tanda tangan tidak pernah sendirian di satu halaman. */}
          <tbody className="break-inside-avoid">
            <Row columns={columns} cells={rows.at(-1)} />
            <tr>
              <td colSpan={columns.length} className="pt-4 space-y-3">
                {letter.notes && (
                  <p>
                    <strong>Catatan:</strong> {letter.notes}
                  </p>
                )}
                <div className="flex items-start justify-between gap-8">
                  <div className="flex-1 min-w-0">{letter.purpose && <Block {...letter.purpose} />}</div>
                  <div className="w-[220px] shrink-0 flex flex-col items-center gap-0.5 text-center">
                    <span>{letter.place_date}</span>
                    <Signature {...signature} />
                  </div>
                </div>
              </td>
            </tr>
          </tbody>
          <tfoot className="hidden print:table-footer-group">
            <tr>
              <td colSpan={columns.length} className="pt-2 text-[10px] text-[#5C5C60]">
                {letter.title} · {letter.order_no}
                {revision}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </article>
  );
}
