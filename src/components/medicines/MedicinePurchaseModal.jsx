import React, { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, FileText, Pill, Plus } from "lucide-react";
import {
  Button,
  MinimalCalendar,
  Modal,
  PillInput,
  SelectInput,
} from "../ui";
import { addMedicinePurchase } from "../../services";
import { formatDateWIB, getWibTodayISO } from "../../utils/platform";

const UNIT_OPTIONS = [
  { value: "Tab", label: "Tab" },
  { value: "Kapsul", label: "Kapsul" },
  { value: "Strip", label: "Strip" },
  { value: "Botol", label: "Botol" },
  { value: "Sachet", label: "Sachet" },
  { value: "Tube", label: "Tube" },
  { value: "Pcs", label: "Pcs" },
];

/**
 * "+ Tambah Obat" modal (Faktur Pembelian Masuk).
 * 4 required fields: Faktur Pembelian, Nama Obat (combobox), Jumlah, Tanggal (MinimalCalendar).
 */
export function MedicinePurchaseModal({
  open,
  onClose,
  medicines = [],
  onSuccess,
}) {
  const [invoiceNo, setInvoiceNo] = useState("");
  const [medicineName, setMedicineName] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [unit, setUnit] = useState("Tab");
  const [qty, setQty] = useState("10");
  const [purchaseDate, setPurchaseDate] = useState(() => getWibTodayISO());
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const medBoxRef = useRef(null);

  useEffect(() => {
    if (!showSuggestions) return;
    function handleOutside(e) {
      if (medBoxRef.current && !medBoxRef.current.contains(e.target)) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [showSuggestions]);

  useEffect(() => {
    if (!open) return;
    setInvoiceNo("");
    setMedicineName("");
    setShowSuggestions(false);
    setUnit("Tab");
    setQty("10");
    setPurchaseDate(getWibTodayISO());
    setCalendarOpen(false);
    setError("");
    setSubmitting(false);
  }, [open]);

  const matchedExisting = useMemo(() => {
    const clean = medicineName.trim().toLowerCase();
    if (!clean) return null;
    return (
      medicines.find((m) => String(m.name || "").trim().toLowerCase() === clean) ||
      null
    );
  }, [medicines, medicineName]);

  const suggestions = useMemo(() => {
    const q = medicineName.trim().toLowerCase();
    if (!q) return medicines.slice(0, 6);
    return medicines
      .filter((m) => String(m.name || "").toLowerCase().includes(q))
      .slice(0, 6);
  }, [medicines, medicineName]);

  function handleSelectMedicine(med) {
    setMedicineName(med.name);
    setUnit(med.unit || "Tab");
    setShowSuggestions(false);
    if (error) setError("");
  }

  async function handleSubmit(e) {
    e?.preventDefault?.();

    const cleanInvoice = invoiceNo.trim();
    const cleanName = medicineName.trim();
    const numericQty = Number(qty);

    if (!cleanInvoice) {
      setError("Nomor faktur pembelian wajib diisi.");
      return;
    }
    if (!cleanName) {
      setError("Nama obat wajib diisi.");
      return;
    }
    if (!Number.isInteger(numericQty) || numericQty <= 0) {
      setError("Jumlah pembelian harus berupa bilangan bulat lebih dari 0.");
      return;
    }

    setError("");
    setSubmitting(true);
    const res = await addMedicinePurchase({
      invoice_no: cleanInvoice,
      medicine_name: cleanName,
      unit: matchedExisting ? matchedExisting.unit : unit,
      qty: numericQty,
      purchase_date: purchaseDate || getWibTodayISO(),
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || "Gagal menyimpan faktur pembelian.");
      return;
    }

    onSuccess?.(res.data);
    onClose?.();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Tambah Obat (Faktur Pembelian)"
      subtitle="Menambah stok obat eksisting atau membuat item baru otomatis"
      maxWidth="max-w-lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Batal
          </Button>
          <Button variant="primary" loading={submitting} onClick={handleSubmit}>
            <Plus className="w-4 h-4" strokeWidth={2} />
            Simpan Pembelian
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-[16px] bg-[#FEECEC] border border-[#B91C1C]/20 px-4 py-3 text-[13px] text-[#B91C1C] font-medium leading-snug"
          >
            {error}
          </div>
        )}

        {/* 1. Faktur Pembelian */}
        <PillInput
          label="Faktur Pembelian *"
          leftIcon={FileText}
          value={invoiceNo}
          onChange={(e) => {
            setInvoiceNo(e.target.value);
            if (error) setError("");
          }}
          placeholder="Contoh: FKT-2612-007"
          inputClassName="font-mono md:text-[13px]"
        />

        {/* 2. Nama Obat (Combobox / Autocomplete) */}
        <div ref={medBoxRef} className="relative space-y-1.5">
          <PillInput
            label="Nama Obat *"
            leftIcon={Pill}
            value={medicineName}
            onFocus={() => setShowSuggestions(true)}
            onChange={(e) => {
              setMedicineName(e.target.value);
              setShowSuggestions(true);
              if (error) setError("");
            }}
            placeholder="Pilih dari indeks atau ketik nama obat baru..."
          />

          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 bg-white rounded-[18px] border border-[#EFEFEF] shadow-[0_12px_28px_rgba(0,0,0,0.1)] p-1.5 max-h-[210px] overflow-y-auto">
              {suggestions.map((med) => {
                const isExact = matchedExisting?.id === med.id;
                return (
                  <button
                    key={med.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectMedicine(med);
                    }}
                    className="tap-clean w-full rounded-[12px] px-3 py-2.5 text-left hover:bg-[#F5F5F5] flex items-center justify-between gap-2 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      {isExact && (
                        <Check className="w-3.5 h-3.5 text-[#166534] shrink-0" />
                      )}
                      <span className="text-[13px] font-medium text-[#141416] truncate">
                        {med.name}
                      </span>
                    </div>
                    <span className="font-mono text-[11.5px] text-[#5C5C60] tabular-nums shrink-0">
                      Stok {med.stock_qty} {med.unit}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {medicineName.trim() && (
            <div className="px-1 text-[11.5px]">
              {matchedExisting ? (
                <span className="text-[#166534]">
                  Obat sudah terdaftar — stok saat ini{" "}
                  <strong className="font-mono">
                    {matchedExisting.stock_qty} {matchedExisting.unit}
                  </strong>{" "}
                  akan ditambah otomatis.
                </span>
              ) : (
                <span className="text-[#A85010]">
                  Obat baru — akan otomatis ditambahkan ke Indeks Obat.
                </span>
              )}
            </div>
          )}
        </div>

        {/* Satuan opsional (khusus saat menambah obat baru) */}
        {!matchedExisting && (
          <SelectInput
            label="Satuan (Obat Baru)"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            options={UNIT_OPTIONS}
          />
        )}

        {/* 3. Jumlah & 4. Tanggal */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <PillInput
            label="Jumlah *"
            type="text"
            inputMode="numeric"
            value={qty}
            onChange={(e) => {
              setQty(e.target.value.replace(/[^0-9]/g, ""));
              if (error) setError("");
            }}
            placeholder="Contoh: 20"
            helper={matchedExisting ? `Satuan: ${matchedExisting.unit}` : `Satuan: ${unit}`}
            inputClassName="font-mono text-center tabular-nums"
          />

          <div className="flex flex-col gap-1.5">
            <label className="text-[13px] font-medium text-[#141416] px-0.5 leading-tight">
              Tanggal *
            </label>
            <button
              type="button"
              onClick={() => setCalendarOpen((v) => !v)}
              className="tap-clean w-full h-11 rounded-full bg-[#F1F1F1] hover:bg-[#E8E8E8] px-4 flex items-center gap-2 text-base md:text-sm text-[#141416] transition-colors cursor-pointer"
            >
              <CalendarDays className="w-4 h-4 text-[#5C5C60]" strokeWidth={1.75} />
              <span className="font-mono text-[13px] tabular-nums">
                {formatDateWIB(purchaseDate)}
              </span>
            </button>
          </div>
        </div>

        {calendarOpen && (
          <div className="flex justify-center sm:justify-end">
            <MinimalCalendar
              value={purchaseDate}
              onChange={(iso) => {
                setPurchaseDate(iso);
                setCalendarOpen(false);
              }}
              onClose={() => setCalendarOpen(false)}
            />
          </div>
        )}
      </form>
    </Modal>
  );
}
