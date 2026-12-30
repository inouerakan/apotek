import React, { useState } from "react";
import { Download } from "lucide-react";
import { useCan } from "../../hooks/useApp";
import { exportFile } from "../../services";
import { saveFile } from "../../utils/files";
import { EXPORT_TYPES } from "../../utils/labels";
import { notify } from "../../utils/notify";
import { FormModal, PeriodFilter, periodOf } from "../common";
import { Button, SegmentedControl, SelectInput } from "../ui";

const FORMATS = [
  { value: "XLSX", label: "Excel" },
  { value: "PDF", label: "PDF" },
  { value: "CSV", label: "CSV" },
];

/**
 * choices: [{ type, filters }], dengan `filters` sama seperti saringan di layar. Yang datanya tidak boleh dibaca
 * pengguna dilewati. `period` diisi untuk data yang punya rentang tanggal.
 */
export function ExportButton({ choices, period, className }) {
  const allow = useCan();
  const [open, setOpen] = useState(false);
  const allowed = allow("reports.export") ? choices.filter(({ type }) => allow(EXPORT_TYPES[type].permission)) : [];
  if (allowed.length === 0) return null;
  return (
    <>
      <Button variant="secondary" className={className} onClick={() => setOpen(true)}>
        <Download className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
        Ekspor
      </Button>
      {open && <ExportDialog choices={allowed} period={period} onClose={() => setOpen(false)} />}
    </>
  );
}

export function ExportDialog({ choices, period, onClose }) {
  const [type, setType] = useState(choices[0].type);
  const [format, setFormat] = useState("XLSX");
  // Server membatasi satu berkas paling panjang setahun, jadi "Semua tanggal" tidak ditawarkan di sini.
  const [range, setRange] = useState(() => (period?.dateFrom ? period : periodOf("30d")));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  async function create() {
    setPending(true);
    setError(null);
    const { filters } = choices.find((choice) => choice.type === type);
    const dates = period && { dateFrom: range.dateFrom, dateTo: range.dateTo };
    const result = await exportFile({ type, format, filters: { ...filters, ...dates } });
    if (!result.ok) {
      setError(result);
      setPending(false);
      return;
    }
    try {
      if (await saveFile(result.data.blob, result.data.fileName)) notify(`${result.data.fileName} disimpan.`);
      onClose();
    } catch {
      setPending(false);
      setError({ error: "Berkas tidak bisa disimpan di lokasi itu." });
    }
  }

  return (
    <FormModal open onClose={onClose} title="Ekspor data" submitLabel="Buat berkas" onSubmit={create} pending={pending} error={error} maxWidth="max-w-md">
      {choices.length > 1 && (
        <SelectInput
          label="Data"
          value={type}
          onChange={(event) => setType(event.target.value)}
          options={choices.map((choice) => ({ value: choice.type, label: EXPORT_TYPES[choice.type].label }))}
        />
      )}
      {period && (
        <div className="space-y-1.5">
          <span className="block text-[13px] font-medium px-0.5">Periode</span>
          <PeriodFilter onCard value={range} onChange={setRange} />
        </div>
      )}
      <div className="space-y-1.5">
        <span className="block text-[13px] font-medium px-0.5">Format</span>
        <SegmentedControl label="Format berkas" fullWidth value={format} onChange={setFormat} options={FORMATS} />
      </div>
      <p className="text-[12.5px] text-[#5C5C60] leading-relaxed">
        Pencarian dan saringan yang sedang dipakai di layar ikut berlaku. Berkas berisi data apotek; simpan di tempat yang aman.
      </p>
    </FormModal>
  );
}
