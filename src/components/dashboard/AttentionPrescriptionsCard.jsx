import React from "react";
import { AlertCircle, ChevronRight } from "lucide-react";
import { formatDateWIB } from "../../utils/dates";
import { formatNumber } from "../../utils/format";
import { navigate } from "../../utils/router";
import { Card, CardActionCircle, TactileListCard } from "../ui";

const reasonOf = (row) =>
  row.period_end ? `Periode bulanan berakhir ${formatDateWIB(row.period_end)}, belum ada lanjutannya` : `Berlaku sampai ${formatDateWIB(row.valid_until)}`;

/** Resep yang periodenya atau masa berlakunya berakhir dalam sepekan. Urutan dan jumlahnya dari server. */
export function AttentionPrescriptionsCard({ prescriptions, total }) {
  return (
    <Card className="p-5 md:p-6 flex flex-col gap-4 h-full">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[18px] font-medium tracking-[-0.015em]">Perlu ditindaklanjuti</h2>
        <CardActionCircle title="Lihat semua resep" onClick={() => navigate("resep")} />
      </div>
      {prescriptions.length === 0 ? (
        <p className="flex-1 flex items-center justify-center py-10 text-center text-[13.5px] text-[#5C5C60]">
          Tidak ada resep yang masanya berakhir pekan ini.
        </p>
      ) : (
        <TactileListCard>
          {prescriptions.map((row) => (
            <button
              key={row.id}
              type="button"
              onClick={() => navigate(`resep/${row.id}`)}
              className="tap-clean w-full px-4 py-3.5 text-left hover:bg-[#F9F9F9] transition-colors flex items-center gap-3"
            >
              <span className="w-9 h-9 rounded-full bg-[#FFF3EB] text-[#A85010] flex items-center justify-center shrink-0">
                <AlertCircle className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-semibold truncate">{row.patient_name}</span>
                <span className="block font-mono text-[12px] text-[#5C5C60]">
                  {row.medical_record_no} · {row.prescription_no}
                </span>
                <span className="block text-[12.5px] text-[#A85010] leading-snug">{reasonOf(row)}</span>
              </span>
              <ChevronRight className="w-4 h-4 text-[#5C5C60] shrink-0" strokeWidth={1.75} aria-hidden="true" />
            </button>
          ))}
        </TactileListCard>
      )}
      {total > prescriptions.length && (
        <p className="text-[12.5px] text-[#5C5C60]">{formatNumber(total - prescriptions.length)} resep lain ada di saringan “Perlu dilanjutkan”.</p>
      )}
    </Card>
  );
}
