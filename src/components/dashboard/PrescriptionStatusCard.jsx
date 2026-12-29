import React from "react";
import { formatNumber } from "../../utils/format";
import { Card, CardActionCircle } from "../ui";

const SEGMENTS = [
  { key: "active", label: "Aktif", color: "#A85010" },
  { key: "partially_dispensed", label: "Diambil sebagian", color: "#E07028" },
  { key: "completed", label: "Selesai", color: "#F8A870" },
  { key: "expired", label: "Lewat masa berlaku", color: "#8E8E93" },
];
const OTHERS = [
  ["draft", "draf"],
  ["cancelled", "dibatalkan"],
  ["archived", "diarsipkan"],
];

/** Batang arsir "Order Status" dari 01-layout-fullpage.png. counts: bagian `prescriptions` dari ringkasan server. */
export function PrescriptionStatusCard({ counts, onOpen }) {
  const shown = SEGMENTS.filter(({ key }) => counts[key] > 0);
  const others = OTHERS.filter(([key]) => counts[key] > 0).map(([key, label]) => `${formatNumber(counts[key])} ${label}`);

  return (
    <Card className="p-5 md:p-6 flex flex-col justify-between gap-5 h-full">
      <div className="space-y-4">
        <h2 className="text-[18px] font-medium tracking-[-0.015em]">Status resep</h2>
        <div className="rounded-full bg-[#F9F9F9] border border-[#EFEFEF] pl-5 pr-2 py-2 flex items-center justify-between gap-3 text-[14px] text-[#5C5C60]">
          <span>
            Total resep <strong className="font-mono text-[16px] font-semibold text-[#141416] ml-1">{formatNumber(counts.total)}</strong>
          </span>
          <CardActionCircle title="Buka halaman resep" variant="white" onClick={onOpen} />
        </div>
      </div>

      <div className="space-y-4">
        {shown.length > 0 ? (
          <div className="flex items-stretch gap-1.5 h-[88px] md:h-[104px]" aria-hidden="true">
            {shown.map(({ key, color }) => (
              <div key={key} style={{ flexGrow: counts[key], flexBasis: 0, backgroundColor: color }} className="bg-hatch-accent rounded-[18px] min-w-[20px]" />
            ))}
          </div>
        ) : (
          <div className="h-[88px] rounded-[18px] bg-hatch-muted flex items-center justify-center text-[12.5px] text-[#5C5C60]">Belum ada resep</div>
        )}
        <dl className="grid grid-cols-2 gap-x-3 gap-y-3.5">
          {SEGMENTS.map(({ key, label, color }) => (
            <div key={key} className="space-y-1 min-w-0">
              <dt className="flex items-center gap-1.5 text-[12px] text-[#5C5C60]">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                {label}
              </dt>
              <dd className="font-mono text-[20px] font-medium leading-none">{formatNumber(counts[key])}</dd>
            </div>
          ))}
        </dl>
        {others.length > 0 && <p className="pt-2.5 border-t border-[#EFEFEF] text-[12.5px] text-[#5C5C60]">Di luar itu: {others.join(", ")}.</p>}
      </div>
    </Card>
  );
}
