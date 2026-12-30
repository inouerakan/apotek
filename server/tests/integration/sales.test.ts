import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, LONG_SESSION, type Session, type TestApp } from "../helpers/app.js";
import {
  batchesOf,
  cashSale,
  createMedicine,
  createPatient,
  ok,
  receiveStock,
  sell,
  stockedMedicine,
  stockOf,
} from "../helpers/fixtures.js";

let t: TestApp;
let admin: Session;
let pharmacist: Session;
let cashier: Session;
let doctor: Session;

const NOON = "2026-06-15T05:00:00Z";
const INTERNAL = /cost|profit|margin|markup/;

beforeAll(async () => {
  t = await createTestApp(LONG_SESSION);
  t.setNow(NOON);
  [admin, pharmacist, cashier, doctor] = [
    await t.as("ADMIN"),
    await t.as("PHARMACIST"),
    await t.as("CASHIER"),
    await t.as("DOCTOR"),
  ];
});
afterAll(() => t.close());
beforeEach(() => t.setNow(NOON));

const count = async (table: string) => Number((await t.owner.query(`select count(*) from ${table}`)).rows[0].count);
const isBalanced = async () => ok(await pharmacist.get("/inventory/reconciliation")).is_balanced;

describe("penjualan retail", () => {
  it("menghitung semua nilai di server dan mengeluarkan stok menurut FEFO", async () => {
    const first = await createMedicine(pharmacist, { cost: 1_000, price: 1_500 });
    const second = await createMedicine(pharmacist, { cost: 20_000, price: 25_000 });
    await receiveStock(pharmacist, { medicineId: first.id, qty: 50, cost: 900, expiry: "2027-12-31", batchNo: "JAUH" });
    await receiveStock(pharmacist, { medicineId: first.id, qty: 8, cost: 1_100, expiry: "2026-07-31", batchNo: "DEKAT" });
    await receiveStock(pharmacist, { medicineId: second.id, qty: 5, cost: 20_000 });
    const patient = await createPatient(cashier);

    const sale = ok(
      await cashier.submit("/sales", {
        patientId: patient.id,
        items: [
          { medicineId: first.id, quantity: "10.000" },
          { medicineId: second.id, quantity: 1 },
        ],
        payments: [{ method: "CASH", amount: 50_000 }],
      }),
    );
    expect(sale.receipt_no).toMatch(/^TRX-260615-\d{5}$/);
    expect(sale).toMatchObject({
      sale_type: "RETAIL",
      status: "PAID",
      subtotal: 40_000,
      discount_total: 0,
      consultation_fee: 0,
      grand_total: 40_000,
      amount_paid: 50_000,
      change_amount: 10_000,
      patient_name: patient.name,
      medical_record_no: patient.medical_record_no,
      payments: [{ method: "CASH", amount: 50_000 }],
    });
    expect(sale.items.map((item: any) => [item.medicine_name, item.qty, item.unit_selling_price, item.line_total])).toEqual([
      [first.name, 10, 1_500, 15_000],
      [second.name, 1, 25_000, 25_000],
    ]);

    const left = Object.fromEntries((await batchesOf(pharmacist, first.id)).map((batch) => [batch.batch_no, batch.remaining_qty]));
    expect(left).toEqual({ DEKAT: 0, JAUH: 48 });
    // Harga pokok berasal dari batch yang benar-benar dipakai: 8 × 1.100 + 2 × 900.
    const internal = ok(await pharmacist.get(`/sales/${sale.id}`)).items[0];
    expect(internal).toMatchObject({ cost_total_snapshot: 10_600, unit_cost_snapshot: 1_060 });
    expect(JSON.stringify(sale)).not.toMatch(INTERNAL);
    expect(JSON.stringify(ok(await cashier.get(`/sales/${sale.id}`)))).not.toMatch(INTERNAL);
    expect((await doctor.get(`/sales/${sale.id}`)).status).toBe(403);
  });

  it("menolak harga, total, atau harga pokok kiriman client", async () => {
    const medicine = await stockedMedicine(pharmacist, 5);
    const item = { medicineId: medicine.id, quantity: 1 };
    for (const forged of [{ unitSellingPrice: 1 }, { unitCost: 1 }, { lineTotal: 1 }]) {
      expect((await cashier.submit("/sales", cashSale([{ ...item, ...forged }]))).status).toBe(422);
    }
    for (const forged of [{ grandTotal: 1 }, { subtotal: 1 }, { consultationFee: 0 }, { cashierUserId: randomUUID() }]) {
      expect((await cashier.submit("/sales", cashSale([item], forged))).status).toBe(422);
    }
    expect(await stockOf(pharmacist, medicine.id)).toBe(5);
  });

  it("menolak bila harga berubah sejak ditampilkan ke petugas", async () => {
    const medicine = await stockedMedicine(pharmacist, 5);
    const quote = ok(await cashier.post("/sales/quote", { items: [{ medicineId: medicine.id, quantity: 2 }] }));
    ok(await pharmacist.patch(`/medicines/${medicine.id}/pricing`, { purchaseCost: 1_000, markupMode: "NOMINAL", markupValue: 900 }));
    const body = cashSale([{ medicineId: medicine.id, quantity: 2 }], { expectedTotal: quote.grand_total });
    expect(await cashier.submit("/sales", body)).toMatchObject({ status: 409, body: { error: /Total berubah menjadi Rp3\.800/ } });
    expect((await cashier.submit("/sales", { ...body, expectedTotal: 3_800 })).status).toBe(201);
  });

  it("memberi harga menurut snapshot; harga baru tidak mengubah struk lama", async () => {
    const medicine = await stockedMedicine(pharmacist, 5);
    const sale = await sell(cashier, [{ medicineId: medicine.id, quantity: 1 }]);
    ok(await pharmacist.patch(`/medicines/${medicine.id}/pricing`, { purchaseCost: 5_000, markupMode: "PERCENT", markupValue: 100 }));
    ok(await pharmacist.patch(`/medicines/${medicine.id}`, { name: `${medicine.name} Baru` }));
    const receipt = ok(await cashier.get(`/sales/${sale.id}/receipt-data`));
    expect(receipt.items).toEqual([
      { medicine_name: medicine.name, unit: "Tab", qty: 1, unit_selling_price: 1_500, line_discount: 0, line_total: 1_500 },
    ]);
  });

  it("membatasi diskon pada yang berhak dan pada nilai transaksinya", async () => {
    const medicine = await stockedMedicine(pharmacist, 10);
    const item = { medicineId: medicine.id, quantity: 2 };
    expect((await cashier.submit("/sales", cashSale([{ ...item, discountAmount: 1 }]))).status).toBe(403);
    expect((await cashier.submit("/sales", cashSale([item], { discountAmount: 1 }))).status).toBe(403);
    expect((await pharmacist.submit("/sales", cashSale([{ ...item, discountAmount: 3_001 }]))).status).toBe(422);
    expect((await pharmacist.submit("/sales", cashSale([item], { discountAmount: 3_001 }))).status).toBe(422);
    const sale = await sell(pharmacist, [{ ...item, discountAmount: 500 }], { discountAmount: 250 });
    expect(sale).toMatchObject({ subtotal: 2_500, discount_total: 250, grand_total: 2_250 });
  });

  it("menerima pembayaran campuran dan menolak yang kurang atau non-tunai berlebih", async () => {
    const medicine = await stockedMedicine(pharmacist, 10);
    const pay = (...payments: [string, number][]) =>
      cashier.submit("/sales", {
        items: [{ medicineId: medicine.id, quantity: 4 }],
        payments: payments.map(([method, amount]) => ({ method, amount })),
      });
    expect((await pay(["CASH", 5_999])).body).toMatchObject({ code: "PAYMENT_INSUFFICIENT", error: "Pembayaran kurang Rp1." });
    expect((await pay(["QRIS", 6_001])).body.code).toBe("VALIDATION_ERROR");
    expect((await pay(["CASH", 0])).status).toBe(422);
    expect(await stockOf(pharmacist, medicine.id)).toBe(10);
    expect(ok(await pay(["QRIS", 4_000], ["CASH", 5_000]))).toMatchObject({ amount_paid: 9_000, change_amount: 3_000 });
  });

  it("menolak obat tanpa harga, obat arsip, dan jumlah pecahan untuk satuan utuh", async () => {
    const unpriced = await createMedicine(pharmacist);
    await receiveStock(pharmacist, { medicineId: unpriced.id, qty: 5 });
    expect((await cashier.submit("/sales", cashSale([{ medicineId: unpriced.id, quantity: 1 }]))).body.code).toBe("PRICE_NOT_SET");
    const archived = await createMedicine(pharmacist, { price: 100 });
    ok(await pharmacist.post(`/medicines/${archived.id}/archive`));
    expect((await cashier.submit("/sales", cashSale([{ medicineId: archived.id, quantity: 1 }]))).body.code).toBe("CONFLICT");
    const medicine = await stockedMedicine(pharmacist, 5);
    expect((await cashier.submit("/sales", cashSale([{ medicineId: medicine.id, quantity: "0.5" }]))).status).toBe(422);
    expect((await cashier.submit("/sales", cashSale([{ medicineId: randomUUID(), quantity: 1 }]))).status).toBe(404);
    expect((await cashier.submit("/sales", cashSale([]))).status).toBe(422);
  });

  it("menjual pecahan untuk satuan yang mengizinkannya", async () => {
    const syrup = await stockedMedicine(pharmacist, 10, { unit: "mL", cost: 100, price: 333 });
    const sale = await sell(cashier, [{ medicineId: syrup.id, quantity: "2.5" }]);
    expect(sale).toMatchObject({ grand_total: 833 });
    expect(await stockOf(pharmacist, syrup.id)).toBe(7.5);
  });
});

describe("ketersediaan stok", () => {
  it("tidak menulis apa pun bila salah satu obat kurang", async () => {
    const [enough, short] = [await stockedMedicine(pharmacist, 10), await stockedMedicine(pharmacist, 2)];
    const before = [await count("sales"), await count("stock_movements"), await count("idempotency_keys")];
    const reply = await cashier.submit(
      "/sales",
      cashSale([{ medicineId: enough.id, quantity: 1 }, { medicineId: short.id, quantity: 3 }]),
    );
    expect(reply).toMatchObject({
      status: 409,
      body: { code: "INSUFFICIENT_STOCK", details: { items: [{ medicineId: short.id, requested: "3", available: "2" }] } },
    });
    expect([await count("sales"), await count("stock_movements"), await count("idempotency_keys")]).toEqual(before);
    expect(await stockOf(pharmacist, enough.id)).toBe(10);
  });

  it("tidak pernah mengeluarkan batch kedaluwarsa atau karantina", async () => {
    const medicine = await createMedicine(pharmacist, { cost: 1, price: 2 });
    await receiveStock(
      pharmacist,
      { medicineId: medicine.id, qty: 5, expiry: "2026-06-20", batchNo: "LEWAT" },
      { medicineId: medicine.id, qty: 5, expiry: "2027-06-20", batchNo: "BAIK" },
      { medicineId: medicine.id, qty: 5, expiry: "2026-12-20", batchNo: "KARANTINA" },
    );
    const quarantined = (await batchesOf(pharmacist, medicine.id)).find((batch) => batch.batch_no === "KARANTINA");
    ok(await pharmacist.patch(`/inventory/batches/${quarantined.id}`, { status: "QUARANTINED", reason: "Suhu tidak sesuai" }));
    t.setNow("2026-06-21T05:00:00Z");
    expect((await cashier.submit("/sales", cashSale([{ medicineId: medicine.id, quantity: 6 }]))).body.code).toBe("INSUFFICIENT_STOCK");
    await sell(cashier, [{ medicineId: medicine.id, quantity: 5 }]);
    const left = Object.fromEntries((await batchesOf(pharmacist, medicine.id)).map((batch) => [batch.batch_no, batch.remaining_qty]));
    expect(left).toEqual({ LEWAT: 5, KARANTINA: 5, BAIK: 0 });
    expect((await cashier.submit("/sales", cashSale([{ medicineId: medicine.id, quantity: 1 }]))).body.code).toBe("BATCH_EXPIRED");
  });

  it("membatalkan seluruh transaksi bila penulisan gagal di tengah jalan", async () => {
    const medicine = await stockedMedicine(pharmacist, 10);
    const before = [await count("sales"), await count("sale_items"), await count("sale_payments"), await count("audit_logs")];
    await t.owner.query(`
      create function uji_gagal() returns trigger language plpgsql as $$ begin raise exception 'gagal buatan'; end $$;
      create trigger uji_gagal before insert on stock_movements for each row execute function uji_gagal();`);
    const key = randomUUID();
    const body = cashSale([{ medicineId: medicine.id, quantity: 1 }]);
    const failed = await cashier.submit("/sales", body, key);
    await t.owner.query("drop trigger uji_gagal on stock_movements; drop function uji_gagal()");
    expect(failed.status).toBe(500);
    expect(JSON.stringify(failed.body)).not.toMatch(/gagal buatan|stock_movements|at /);
    expect([await count("sales"), await count("sale_items"), await count("sale_payments"), await count("audit_logs")]).toEqual(before);
    // Kunci yang gagal tidak "hangus": percobaan ulang yang sama berhasil.
    expect((await cashier.submit("/sales", body, key)).status).toBe(201);
    expect(await stockOf(pharmacist, medicine.id)).toBe(9);
  });
});

describe("balapan dan pengulangan", () => {
  it("menjual 5 unit terakhir kepada tepat satu dari dua kasir (SDD §16.4)", async () => {
    const medicine = await stockedMedicine(pharmacist, 5);
    const body = cashSale([{ medicineId: medicine.id, quantity: 5 }]);
    const replies = await Promise.all([cashier.submit("/sales", body), pharmacist.submit("/sales", body)]);
    expect(replies.map((reply) => reply.status).sort()).toEqual([201, 409]);
    expect(replies.find((reply) => reply.status === 409)!.body.code).toBe("INSUFFICIENT_STOCK");
    expect(await stockOf(pharmacist, medicine.id)).toBe(0);
  });

  it("tidak pernah menjual lebih dari stok saat banyak perangkat berebut", async () => {
    const medicine = await createMedicine(pharmacist, { cost: 1, price: 2 });
    await receiveStock(
      pharmacist,
      { medicineId: medicine.id, qty: 4, expiry: "2026-09-01" },
      { medicineId: medicine.id, qty: 6, expiry: "2026-10-01" },
    );
    const replies = await Promise.all(
      Array.from({ length: 25 }, () => cashier.submit("/sales", cashSale([{ medicineId: medicine.id, quantity: 1 }]))),
    );
    const sold = replies.filter((reply) => reply.status === 201);
    expect(sold).toHaveLength(10);
    expect(replies.filter((reply) => reply.body.code === "INSUFFICIENT_STOCK")).toHaveLength(15);
    expect(new Set(sold.map((reply) => reply.body.data.receipt_no)).size).toBe(10);
    expect((await batchesOf(pharmacist, medicine.id)).map((batch) => batch.remaining_qty)).toEqual([0, 0]);
  });

  it("tidak macet saat keranjang berisi obat yang sama dengan urutan terbalik", async () => {
    const [a, b] = [await stockedMedicine(pharmacist, 100), await stockedMedicine(pharmacist, 100)];
    const cart = [{ medicineId: a.id, quantity: 1 }, { medicineId: b.id, quantity: 1 }];
    const keys = Array.from({ length: 20 }, () => randomUUID());
    const pay = (i: number) => cashier.submit("/sales", cashSale(i % 2 ? cart : cart.toReversed()), keys[i]);
    const first = await Promise.all(keys.map((_, i) => pay(i)));
    // Di mesin lambat antrean koneksi bisa melewati 5 detik (503). Aplikasi mengulang dengan kunci yang sama; di sini juga.
    const replies = await Promise.all(first.map(async (reply, i) => (reply.status === 503 ? pay(i) : reply)));
    expect(replies.map((reply) => reply.status)).toEqual(Array(20).fill(201));
    expect([await stockOf(pharmacist, a.id), await stockOf(pharmacist, b.id)]).toEqual([80, 80]);
  });

  it("menganggap kiriman ulang jaringan sebagai transaksi yang sama", async () => {
    const medicine = await stockedMedicine(pharmacist, 10);
    const body = cashSale([{ medicineId: medicine.id, quantity: 3 }]);
    const key = randomUUID();
    const replies = await Promise.all([1, 2, 3, 4].map(() => cashier.submit("/sales", body, key)));
    const later = await cashier.submit("/sales", body, key);
    const sales = [...replies, later].map((reply) => ok(reply));
    expect(new Set(sales.map((sale) => sale.id)).size).toBe(1);
    expect(sales[4]).toEqual(sales[0]);
    expect(await stockOf(pharmacist, medicine.id)).toBe(7);

    const changed = cashSale([{ medicineId: medicine.id, quantity: 4 }]);
    expect((await cashier.submit("/sales", changed, key)).body.code).toBe("IDEMPOTENCY_CONFLICT");
    expect((await pharmacist.submit("/sales", body, key)).body.code).toBe("IDEMPOTENCY_CONFLICT");
    expect((await cashier.post("/sales", body)).status).toBe(422);
    expect(await stockOf(pharmacist, medicine.id)).toBe(7);
  });
});

describe("void", () => {
  const reason = { reason: "Salah input jumlah" };

  it("mengembalikan stok ke batch asal, menyimpan catatan asli, dan hanya bisa sekali", async () => {
    const medicine = await createMedicine(pharmacist, { cost: 1_000, price: 1_500 });
    await receiveStock(pharmacist, { medicineId: medicine.id, qty: 3, expiry: "2026-09-01", batchNo: "A" });
    await receiveStock(pharmacist, { medicineId: medicine.id, qty: 10, expiry: "2026-12-01", batchNo: "B" });
    const sale = await sell(cashier, [{ medicineId: medicine.id, quantity: 5 }]);
    const path = `/sales/${sale.id}/void`;
    for (const session of [cashier, pharmacist, doctor]) expect((await session.submit(path, reason)).status).toBe(403);
    expect((await admin.submit(path, { reason: "abc" })).status).toBe(422);

    const key = randomUUID();
    const retried = await Promise.all([admin.submit(path, reason, key), admin.submit(path, reason, key)]);
    expect(ok(retried[0])).toEqual(ok(retried[1]));
    expect((await admin.submit(path, reason)).body.code).toBe("ALREADY_VOIDED");
    expect(ok(await admin.get(`/sales/${sale.id}`))).toMatchObject({
      status: "VOIDED",
      payment_status: "REVERSED",
      void_reason: reason.reason,
      grand_total: 7_500,
      items: [{ qty: 5 }],
    });
    const left = Object.fromEntries((await batchesOf(pharmacist, medicine.id)).map((batch) => [batch.batch_no, batch.remaining_qty]));
    expect(left).toEqual({ A: 3, B: 10 });
    const movements = ok(await pharmacist.get(`/inventory/movements?medicineId=${medicine.id}&movementType=VOID_REVERSAL`));
    expect(movements.map((row: any) => row.quantity_delta).sort()).toEqual([2, 3]);
    expect(movements.every((row: any) => row.reversal_of_id && row.reference_no === sale.receipt_no)).toBe(true);
    const receipt = ok(await cashier.get(`/sales/${sale.id}/receipt-data`));
    expect(receipt).toMatchObject({ is_voided: true, void_reason: reason.reason });
  });

  it("menerima tepat satu dari dua admin yang membatalkan transaksi yang sama bersamaan", async () => {
    const medicine = await stockedMedicine(pharmacist, 5);
    const sale = await sell(cashier, [{ medicineId: medicine.id, quantity: 2 }]);
    const replies = await Promise.all([1, 2, 3].map(() => admin.submit(`/sales/${sale.id}/void`, reason)));
    expect(replies.map((reply) => reply.status).sort()).toEqual([200, 409, 409]);
    expect(await stockOf(pharmacist, medicine.id)).toBe(5);
  });

  it("memakai batch pengembalian terpisah bila batch asal tidak bisa menampung", async () => {
    const medicine = await createMedicine(pharmacist, { cost: 1_000, price: 1_500 });
    await receiveStock(pharmacist, { medicineId: medicine.id, qty: 10, cost: 1_000, expiry: "2027-01-01", batchNo: "PENUH" });
    const sale = await sell(cashier, [{ medicineId: medicine.id, quantity: 3 }]);
    const [batch] = await batchesOf(pharmacist, medicine.id);
    const recount = ok(
      await pharmacist.post("/inventory/adjustments", { reason: "Ternyata masih utuh", items: [{ batchId: batch.id, countedQty: 10 }] }),
    );
    ok(await pharmacist.submit(`/inventory/adjustments/${recount.id}/post`));
    ok(await admin.submit(`/sales/${sale.id}/void`, reason));
    expect(await batchesOf(pharmacist, medicine.id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: batch.id, remaining_qty: 10 }),
        expect.objectContaining({ source: "RETURN", batch_no: "PENUH", expiry_date: "2027-01-01", remaining_qty: 3 }),
      ]),
    );
    expect(await isBalanced()).toBe(true);
  });

  it("menolak perubahan langsung pada baris transaksi di database", async () => {
    const medicine = await stockedMedicine(pharmacist, 3);
    const sale = await sell(cashier, [{ medicineId: medicine.id, quantity: 1 }]);
    for (const query of [
      `update sale_items set qty = 2 where sale_id = '${sale.id}'`,
      `delete from sale_items where sale_id = '${sale.id}'`,
      `delete from sales where id = '${sale.id}'`,
      `update sale_payments set amount = 1 where sale_id = '${sale.id}'`,
    ]) {
      await expect(t.owner.query(query), query).rejects.toThrow(/tidak boleh diubah atau dihapus/);
    }
  });
});

describe("pratinjau dan pencarian", () => {
  it("melaporkan masalah per baris dengan total yang sama dengan checkout", async () => {
    const [ready, short, unpriced] = [
      await stockedMedicine(pharmacist, 10),
      await stockedMedicine(pharmacist, 1),
      await createMedicine(pharmacist),
    ];
    const quote = async (...items: [string, number][]) =>
      ok(await cashier.post("/sales/quote", { items: items.map(([medicineId, quantity]) => ({ medicineId, quantity })) }));
    const mixed = await quote([ready.id, 2], [short.id, 1], [short.id, 1], [unpriced.id, 1]);
    expect(mixed.can_checkout).toBe(false);
    expect(mixed.items.map((item: any) => item.issue)).toEqual([null, "INSUFFICIENT_STOCK", "INSUFFICIENT_STOCK", "PRICE_NOT_SET"]);
    expect(JSON.stringify(mixed)).not.toMatch(INTERNAL);
    const good = await quote([ready.id, 3]);
    expect(good).toMatchObject({ can_checkout: true, grand_total: 4_500 });
    const sale = await sell(cashier, [{ medicineId: ready.id, quantity: 3 }], { expectedTotal: good.grand_total });
    expect(sale.grand_total).toBe(good.grand_total);
  });

  it("menyaring menurut tanggal WIB, bukan UTC", async () => {
    const medicine = await stockedMedicine(pharmacist, 5);
    t.setNow("2026-08-10T16:59:50Z");
    const late = await sell(cashier, [{ medicineId: medicine.id, quantity: 1 }]);
    t.setNow("2026-08-10T17:00:00Z");
    const early = await sell(cashier, [{ medicineId: medicine.id, quantity: 1 }]);
    const on = async (date: string) =>
      ok(await cashier.get(`/sales?dateFrom=${date}&dateTo=${date}`)).map((sale: any) => sale.id);
    expect(await on("2026-08-10")).toEqual([late.id]);
    expect(await on("2026-08-11")).toEqual([early.id]);
    expect(early.receipt_no).toMatch(/^TRX-260811-/);
    const found = ok(await cashier.get(`/sales?search=${encodeURIComponent(medicine.name)}&status=PAID&paymentMethod=CASH`));
    expect(found).toHaveLength(2);
  });

  it("menandai cetak ulang struk", async () => {
    const medicine = await stockedMedicine(pharmacist, 5);
    const sale = await sell(cashier, [{ medicineId: medicine.id, quantity: 1 }]);
    const print = { documentType: "RECEIPT", referenceId: sale.id };
    expect(ok(await cashier.post("/document-prints", print))).toMatchObject({ print_no: 1, is_reprint: false });
    expect(ok(await cashier.post("/document-prints", print))).toMatchObject({ print_no: 2, is_reprint: true });
    expect(ok(await cashier.get(`/sales/${sale.id}/receipt-data`)).previous_prints).toBe(2);
    expect((await doctor.post("/document-prints", print)).status).toBe(403);
  });
});

it("menjaga ledger tetap seimbang dengan batch setelah semua skenario", async () => {
  expect(await isBalanced()).toBe(true);
  const { rows } = await t.owner.query("select count(*)::int as n from inventory_batches where remaining_qty < 0 or remaining_qty > received_qty");
  expect(rows[0].n).toBe(0);
});
