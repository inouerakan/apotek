import { beforeEach, describe, expect, it } from "vitest";
import { mockRequest, resetMock } from "../src/mocks/server";

/** Mode MOCK harus tetap bisa dipakai mendemokan alur utama, dan menolak yang tidak didukungnya. */
const get = (path, query) => mockRequest({ path, query });
const post = (path, body) => mockRequest({ method: "POST", path, body });
const openPrescription = async () => (await get("/prescriptions", { status: "OPEN" })).data.find((rx) => rx.status === "PARTIALLY_DISPENSED");

beforeEach(() => resetMock());

describe("mode demo", () => {
  it("menjawab semua halaman yang ditampilkannya", async () => {
    const paths = ["/patients", "/medicines", "/doctors", "/prescriptions", "/sales", "/dispensing-events", "/units", "/dashboard/summary", "/dashboard/medicine-trend"];
    const results = await Promise.all(paths.map((path) => get(path, { range: "30d" })));
    expect(results.filter((result) => !result.ok)).toEqual([]);
    expect(results[0].data.length).toBeGreaterThan(5);
    const prescriptions = (await get("/prescriptions", { pageSize: 50 })).data;
    expect(new Set(prescriptions.map((rx) => rx.status)).size).toBeGreaterThanOrEqual(4);
  });

  it("mengurangi sisa resep dan stok saat obat diserahkan", async () => {
    const rx = await openPrescription();
    const item = rx.items.find((row) => row.quantity_remaining > 0);
    const stock = async () => (await get(`/medicines/${item.medicine_id}`)).data.stock_qty;
    const before = await stock();
    const items = [{ prescriptionItemId: item.id, quantity: 1 }];
    const quote = (await post(`/prescriptions/${rx.id}/dispense-quote`, { items })).data;
    const payments = [{ method: "CASH", amount: quote.grand_total + 1_000 }];
    const done = await post(`/prescriptions/${rx.id}/dispense`, { expectedVersion: quote.version, items, payments });
    expect(done.data.sale).toMatchObject({ grand_total: quote.grand_total, change_amount: 1_000 });
    expect(done.data.prescription.items.find((row) => row.id === item.id).quantity_remaining).toBe(item.quantity_remaining - 1);
    expect(await stock()).toBe(before - 1);
    expect((await get(`/sales/${done.data.sale.id}/receipt-data`)).data.receipt_no).toBe(done.data.sale.receipt_no);
    expect((await get(`/dispensing-events/${done.data.dispensing_event_id}/apograph-data`)).data.items).toHaveLength(rx.items.length);
  });

  it("tidak mengubah apa pun bila penyerahan ditolak", async () => {
    const rx = await openPrescription();
    const item = rx.items.find((row) => row.quantity_remaining > 0);
    const body = (quantity, amount) => ({ expectedVersion: rx.version, items: [{ prescriptionItemId: item.id, quantity }], payments: [{ method: "CASH", amount }] });
    expect(await post(`/prescriptions/${rx.id}/dispense`, body(item.quantity_remaining + 1, 1_000_000))).toMatchObject({ ok: false, code: "QUOTA_EXCEEDED" });
    expect(await post(`/prescriptions/${rx.id}/dispense`, body(1, 0))).toMatchObject({ ok: false, code: "PAYMENT_INSUFFICIENT" });
    expect((await get(`/prescriptions/${rx.id}`)).data).toEqual(rx);
  });

  it("mengatakan terus terang bila sebuah bagian tidak ada di demo", async () => {
    expect(await get("/purchases")).toMatchObject({ ok: false, code: "NOT_IN_DEMO" });
    expect(await post("/sales", {})).toMatchObject({ ok: false, code: "NOT_IN_DEMO" });
  });
});
