import { describe, expect, it } from "vitest";
import { addDays, addMonths, daysBetween, isCalendarDate, toWibDate } from "../../src/common/dates.js";

describe("tanggal WIB", () => {
  it("berganti pada tengah malam WIB, bukan UTC", () => {
    expect(toWibDate(new Date("2026-12-28T16:59:59.999Z"))).toBe("2026-12-28");
    expect(toWibDate(new Date("2026-12-28T17:00:00.000Z"))).toBe("2026-12-29");
    expect(toWibDate(new Date("2026-12-31T17:00:00.000Z"))).toBe("2027-01-01");
  });

  it("menolak tanggal yang tidak ada", () => {
    expect(isCalendarDate("2026-02-29")).toBe(false);
    expect(isCalendarDate("2028-02-29")).toBe(true);
    expect(isCalendarDate("2026-13-01")).toBe(false);
    expect(isCalendarDate("28-12-2026")).toBe(false);
  });

  it("menghitung hari dan bulan kalender", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
    expect(daysBetween("2026-12-01", "2026-12-31")).toBe(30);
  });
});
