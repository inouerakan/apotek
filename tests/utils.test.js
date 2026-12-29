import { describe, expect, it } from "vitest";
import { parsePercent } from "../src/components/medicines/PricingModal";
import { cashSuggestions, settle } from "../src/components/sales/PaymentDialog";
import { auditChanges } from "../src/utils/audit";
import { assignSlots, axisTicks, smoothPath } from "../src/utils/chart";
import { daysBetween, formatTimestampWIB, formatHeaderClock, fromDateInput, getWibTodayISO, monthPeriodEnd, shiftISODate, toDateInput } from "../src/utils/dates";
import { formatBytes, formatPercent, formatQty, formatRupiah, fromQtyInput, inOrderUnit, toQtyInput } from "../src/utils/format";
import { multiplyQty, perUnit } from "../src/utils/money";
import { getRoute, navigate } from "../src/utils/router";
import { translateValidation } from "../src/utils/validity";
import { homeFor, pagesFor } from "../src/routes";

describe("alamat halaman", () => {
  it("halaman yang terlambat mengoreksi alamatnya tidak menarik kembali pengguna yang sudah pindah", () => {
    window.location.hash = "#/resep";
    const { params } = getRoute();
    navigate("pasien");
    navigate("resep/123", { replace: true, from: params });
    expect(getRoute()).toMatchObject({ page: "pasien", params: [] });
    navigate("pasien/1", { replace: true, from: getRoute().params });
    expect(getRoute()).toMatchObject({ page: "pasien", params: ["1"] });
  });
});

describe("uang", () => {
  it("dibulatkan setengah ke atas, sama dengan server", () => {
    expect([multiplyQty(2.5, 1001), multiplyQty(0.001, 499), multiplyQty(0.001, 500), multiplyQty(3, 35000)]).toEqual([2503, 0, 1, 105000]);
    // 1,005 x 1000 dalam pecahan biner menjadi 1004,99...; hasilnya harus tetap 1005.
    expect(multiplyQty(1.005, 1000)).toBe(1005);
    expect([perUnit(100_000, 3), perUnit(5, 2), perUnit(5, 0)]).toEqual([33333, 3, null]);
  });

  it("ditulis dengan format Indonesia, dan yang tidak ada bukan nol", () => {
    expect([formatRupiah(1234567), formatRupiah(0), formatRupiah(null)]).toEqual(["Rp 1.234.567", "Rp 0", "-"]);
    expect([formatPercent(33.333), formatPercent(undefined)]).toEqual(["33,3%", "-"]);
    expect([formatQty(12.5, "mL"), formatQty(1000, "Tab"), formatBytes(5_452_595)]).toEqual(["12,5 mL", "1.000 Tab", "5,2 MB"]);
  });
});

describe("pembayaran", () => {
  it("memberi kembalian hanya dari uang tunai", () => {
    expect(settle([{ method: "CASH", amount: 50_000 }], 35_000)).toMatchObject({ change: 15_000, missing: 0, isComplete: true });
    expect(settle([{ method: "QRIS", amount: 50_000 }], 35_000)).toMatchObject({ excess: 15_000, isComplete: false });
    expect(settle([{ method: "QRIS", amount: 20_000 }, { method: "CASH", amount: 20_000 }], 35_000)).toMatchObject({ change: 5_000, isComplete: true });
    expect(settle([{ method: "CASH", amount: 30_000 }], 35_000)).toMatchObject({ missing: 5_000, isComplete: false });
  });

  it("menolak baris yang nominalnya kosong", () => {
    expect(settle([{ method: "CASH", amount: 35_000 }, { method: "QRIS", amount: null }], 35_000).isComplete).toBe(false);
  });

  it("menawarkan pecahan yang cukup untuk membayar", () => {
    expect(cashSuggestions(37_500)).toEqual([37_500, 40_000, 50_000, 100_000]);
    expect(cashSuggestions(500)).toEqual([500, 5_000, 10_000, 20_000, 50_000]);
    expect(cashSuggestions(100_000)).toEqual([100_000]);
  });
});

describe("isian angka", () => {
  it("membaca koma dan titik sebagai desimal, sesuai presisi satuan", () => {
    expect([fromQtyInput("12,5", 1), fromQtyInput("12.5", 1), fromQtyInput(" 7 ")]).toEqual([12.5, 12.5, 7]);
    expect([fromQtyInput("12,5"), fromQtyInput("-1"), fromQtyInput("1.000", 2), fromQtyInput("")]).toEqual([null, null, null, null]);
    expect([toQtyInput(12.5), toQtyInput(null)]).toEqual(["12,5", ""]);
  });

  it("meneruskan persen sebagai teks supaya tidak kehilangan ketelitian", () => {
    expect([parsePercent("27,5"), parsePercent(" 30 "), parsePercent("12,3456"), parsePercent("1,23456"), parsePercent("30%")]).toEqual(["27.5", "30", "12.3456", null, null]);
  });
});

describe("surat pesanan", () => {
  it("menyebut sisa dalam satuan yang dipesan bila pas, selain itu dalam satuan stok", () => {
    const item = { to_base_factor: 100, unit: "Box", base_unit: "Tab" };
    expect([300, 250, 0].map((quantity) => inOrderUnit(item, quantity))).toEqual(["3 Box", "250 Tab", "0 Box"]);
  });
});

describe("tanggal", () => {
  it("memakai WIB walau perangkatnya di zona waktu lain", () => {
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(300);
    expect(getWibTodayISO("2026-12-28T17:30:00Z")).toBe("2026-12-29");
    expect(formatTimestampWIB("2026-12-28T17:30:00Z")).toBe("29 Des 2026 • 00:30 WIB");
    expect(formatHeaderClock(new Date("2026-12-28T01:05:00Z"))).toBe("Senin, 28 Des 2026 · 08:05");
  });

  it("menolak tanggal yang tidak ada di kalender", () => {
    expect(["29/02/2028", "1-3-2026", "01012026", "29/02/2026", "31/04/2026", "2026-12-20", "abc"].map(fromDateInput)).toEqual(["2028-02-29", "2026-03-01", "2026-01-01", null, null, null, null]);
    expect(toDateInput("2026-12-05")).toBe("05/12/2026");
  });

  it("mengakhiri periode bulanan sehari sebelum tanggal yang sama", () => {
    expect(["2026-12-28", "2026-01-31", "2028-01-30", "2026-02-01", "2026-12-01"].map(monthPeriodEnd)).toEqual(["2027-01-27", "2026-02-27", "2028-02-28", "2026-02-28", "2026-12-31"]);
    expect([shiftISODate("2026-03-01", -1), daysBetween("2026-02-27", "2026-03-02")]).toEqual(["2026-02-28", 3]);
  });
});

describe("grafik", () => {
  it("memakai skala bulat yang memuat nilai tertinggi", () => {
    expect([axisTicks(0), axisTicks(7), axisTicks(46), axisTicks(1234)]).toEqual([[0, 1, 2, 3, 4], [0, 2, 4, 6, 8], [0, 20, 40, 60], [0, 500, 1000, 1500]]);
  });

  it("tidak melengkung melewati titik datanya", () => {
    expect(smoothPath([[0, 10], [50, 0], [100, 10]])).toBe("M0 10C25 10 25 0 50 0C75 0 75 10 100 10");
  });

  it("mempertahankan warna obat yang masih tampil", () => {
    const first = assignSlots(new Map(), ["a", "b", "c"], 5);
    expect([...assignSlots(first, ["b", "d", "c"], 5)]).toEqual([["b", 1], ["d", 0], ["c", 2]]);
  });
});

describe("jejak audit", () => {
  it("hanya memuat isian yang berubah, dengan label dan format yang terbaca", () => {
    const before = { id: "1", sellingPrice: 1000, name: "Paracetamol", updatedAt: "2026-01-01T00:00:00Z" };
    expect(auditChanges({ before, after: { ...before, sellingPrice: 1500, updatedAt: "2026-02-01T00:00:00Z" } })).toEqual([{ label: "Harga jual", before: "Rp 1.000", after: "Rp 1.500" }]);
  });

  it("menulis perubahan daftar sebagai yang dicabut dan ditambah", () => {
    const [row] = auditChanges({ before: { permissions: ["sales.read", "sales.void"] }, after: { permissions: ["sales.read", "sales.create"] } });
    expect(row).toEqual({ label: "Hak akses", isDifference: true, before: "sales.void", after: "sales.create" });
  });
});

describe("pesan validasi", () => {
  it("berbahasa Indonesia dan hilang saat pengguna mengetik lagi", () => {
    translateValidation();
    document.body.innerHTML = '<input id="nama" required>';
    const field = document.getElementById("nama");
    expect(field.checkValidity()).toBe(false);
    expect(field.validationMessage).toBe("Isian ini wajib diisi.");
    field.value = "Adi Contoh";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    expect(field.checkValidity()).toBe(true);
  });
});

describe("menu", () => {
  const user = (roles, permissions) => ({ roles, permissions });

  it("hanya memuat halaman yang boleh dibuka", () => {
    const cashier = user(["CASHIER"], ["sales.create", "sales.read", "patients.read"]);
    expect(pagesFor(cashier).map((page) => page.id)).toEqual(["kasir", "pasien", "histori", "laporan", "pengaturan"]);
    expect(homeFor(cashier)).toBe("kasir");
    expect(homeFor(user(["DOCTOR"], ["prescriptions.read.own"]))).toBe("resep");
    expect(homeFor(user(["CASHIER"], []))).toBe("pengaturan");
  });
});
