import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApographDocument, PrescriptionDocument, ReceiptDocument, apographText, dispensingNotation } from "../src/components/documents/documents";

const pharmacy = {
  pharmacy_name: "Apotek Mandala Medika",
  address: "Jl. Contoh No. 1",
  phone: "0800-0000-0000",
  sia_no: "SIA-DATA-UJI",
  pharmacist_name: "apt. Apoteker Contoh",
  sipa_no: "SIPA-DATA-UJI",
  receipt_footer: "Terima kasih.",
  receipt_paper_width: 80,
};
const base = { pharmacy, is_voided: false, void_reason: null, voided_at: null, previous_prints: 0, printed_at: "2026-12-28T01:30:00Z" };
const patient = { name: "Adi Contoh 01", medical_record_no: "RM-000001", birth_date: "1950-01-15", gender: "MALE" };
const doctor = { name: "dr. Contoh Satu", license_no: "SIP-DATA-UJI" };
const text = (element) => renderToStaticMarkup(element).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const receipt = {
  ...base,
  receipt_no: "TRX-261228-00001",
  sold_at: "2026-12-28T01:30:00Z",
  cashier_name: "Kasir Contoh",
  items: [{ medicine_name: "Sirup Contoh", unit: "mL", qty: 12.5, unit_selling_price: 1001, line_discount: 13, line_total: 12500 }],
  subtotal: 12500,
  discount_total: 500,
  consultation_fee: 25000,
  grand_total: 37000,
  payments: [{ method: "QRIS", amount: 17000 }, { method: "CASH", amount: 50000 }],
  change_amount: 30000,
};
const apograph = {
  ...base,
  prescription_no: "RX-261228-00001",
  prescription_date: "2026-12-28",
  repeat_schedule: "ONCE",
  dispensed_at: "2026-12-28T01:30:00Z",
  dispensed_by_name: "apt. Apoteker Contoh",
  event_no: 1,
  doctor,
  patient,
  items: [
    { medicine_name: "Obat A", unit: "Tab", dosage_instruction: "3 x 1", quantity_prescribed: 30, quantity_dispensed_now: 10, quantity_dispensed_total: 10, quantity_remaining: 20 },
    { medicine_name: "Obat B", unit: "Kap", dosage_instruction: null, quantity_prescribed: 5, quantity_dispensed_now: 0, quantity_dispensed_total: 0, quantity_remaining: 5 },
    { medicine_name: "Obat C", unit: "Btl", dosage_instruction: "1 x 1", quantity_prescribed: 1, quantity_dispensed_now: 1, quantity_dispensed_total: 1, quantity_remaining: 0 },
  ],
};

describe("struk", () => {
  it("memuat rincian, pembayaran, dan kembalian", () => {
    const content = text(<ReceiptDocument data={receipt} />);
    for (const part of ["TRX-261228-00001", "28 Des 2026 • 08:30 WIB", "12,5 mL x 1.001 12.500", "Diskon -500", "Biaya konsultasi 25.000", "TOTAL Rp 37.000", "QRIS 17.000", "Tunai 50.000", "Kembalian 30.000"]) {
      expect(content).toContain(part);
    }
    expect(content).not.toContain("DIBATALKAN");
    expect(content).not.toContain("Cetak ulang");
  });

  it("menandai transaksi batal dan cetak ulang", () => {
    const content = text(<ReceiptDocument data={{ ...receipt, is_voided: true, void_reason: "Salah input", previous_prints: 1 }} />);
    expect(content).toContain("DIBATALKAN / VOID");
    expect(content).toContain("Alasan pembatalan: Salah input");
    expect(content).toMatch(/Cetak ulang/);
  });
});

describe("salinan resep", () => {
  it("menulis det dan nedet sesuai yang sudah diserahkan", () => {
    expect(apograph.items.map(dispensingNotation)).toEqual(["det 10 Tab · nedet 20 Tab", "nedet", "det orig"]);
    expect(text(<ApographDocument data={apograph} />)).toContain("Diserahkan kali ini: 10 Tab");
  });

  it("bisa disalin sebagai teks, lengkap dengan status batalnya", () => {
    expect(apographText(apograph).split("\n")).toEqual([
      "Apotek Mandala Medika",
      "Jl. Contoh No. 1 · Telp. 0800-0000-0000",
      "",
      "SALINAN RESEP",
      "No. Resep  : RX-261228-00001",
      "Tgl. Resep : 28 Des 2026",
      "Dokter     : dr. Contoh Satu",
      "Pasien     : Adi Contoh 01 (RM-000001)",
      "Diserahkan : 28 Des 2026 • 08:30 WIB",
      "",
      "R/ Obat A No. 30 Tab",
      "   S 3 x 1",
      "   det 10 Tab · nedet 20 Tab",
      "R/ Obat B No. 5 Kap",
      "   nedet",
      "R/ Obat C No. 1 Btl",
      "   S 1 x 1",
      "   det orig",
      "",
      "p.c.c. apt. Apoteker Contoh",
    ]);
    expect(apographText({ ...apograph, is_voided: true, void_reason: "Salah obat" })).toMatch(/SALINAN RESEP \(DIBATALKAN\)[\s\S]*Alasan pembatalan: Salah obat/);
  });
});

describe("surat resep", () => {
  it("memuat instruksi dokter tanpa harga", () => {
    const prescription = { ...apograph, status: "ACTIVE", valid_until: "2027-01-05", notes: "Habiskan", items: apograph.items.map((item, index) => ({ ...item, id: index, notes: null })) };
    const content = text(<PrescriptionDocument data={{ ...base, prescription, patient, doctor }} />);
    for (const part of ["RX-261228-00001", "15 Jan 1950 · Laki-laki", "5 Jan 2027", "3 x 1", "SIP SIP-DATA-UJI", "Habiskan"]) expect(content).toContain(part);
    expect(content).not.toMatch(/Rp|Harga/);
  });
});
