import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, LONG_SESSION, type Session, type TestApp } from "../helpers/app.js";
import { batchesOf, createMedicine, createSupplier, draftInvoice, FAR_EXPIRY, ok, orderedItems, receiveStock, stockOf, unitId } from "../helpers/fixtures.js";

let t: TestApp;
let admin: Session;
let pharmacist: Session;
let medicine: { id: string; name: string };

const NOON = "2026-06-15T05:00:00Z";

beforeAll(async () => {
  t = await createTestApp(LONG_SESSION);
  t.setNow(NOON);
  admin = await t.as("ADMIN");
  pharmacist = await t.as("PHARMACIST");
});
afterAll(() => t.close());
beforeEach(async () => {
  t.setNow(NOON);
  medicine = await createMedicine(pharmacist, { cost: 1_000, price: 1_500 });
});

const movementsOf = async (medicineId: string) =>
  ok(await pharmacist.get(`/inventory/movements?medicineId=${medicineId}&pageSize=100`)) as any[];
const count = async (batches: { batchId: string; countedQty: number }[], reason = "Stok opname uji") =>
  ok(await pharmacist.post("/inventory/adjustments", { reason, items: batches }));

describe("faktur pembelian", () => {
  it("tidak menyentuh stok selama masih draf, lalu menerima semua baris saat diposting", async () => {
    const other = await createMedicine(pharmacist);
    const draft = await draftInvoice(
      pharmacist,
      [
        { medicineId: medicine.id, qty: 100, cost: 1_250, expiry: "2027-01-31", batchNo: "B-01" },
        { medicineId: other.id, qty: 30, cost: 900, expiry: "2026-12-31", batchNo: "B-02" },
      ],
      { discountAmount: 2_000 },
    );
    expect(draft).toMatchObject({ status: "DRAFT", subtotal_cost: 152_000, discount_amount: 2_000, grand_total_cost: 150_000 });
    expect(draft.invoice_no).toMatch(/^PB-260615-\d{5}$/);
    expect(draft.items[0]).toMatchObject({
      medicine_name: medicine.name,
      qty: 100,
      unit_cost: 1_250,
      line_total: 125_000,
      batch_no: "B-01",
      expiry_date: "2027-01-31",
    });
    expect(await stockOf(pharmacist, medicine.id)).toBe(0);
    expect(await movementsOf(medicine.id)).toHaveLength(0);

    const posted = ok(await pharmacist.submit(`/purchase-invoices/${draft.id}/post`));
    expect(posted.status).toBe("POSTED");
    expect([await stockOf(pharmacist, medicine.id), await stockOf(pharmacist, other.id)]).toEqual([100, 30]);
    expect(await batchesOf(pharmacist, medicine.id)).toMatchObject([
      { batch_no: "B-01", received_qty: 100, remaining_qty: 100, unit_cost: 1_250, purchase_invoice_no: draft.invoice_no },
    ]);
    expect(await movementsOf(medicine.id)).toMatchObject([
      { movement_type: "PURCHASE_IN", quantity_delta: 100, reference_no: draft.invoice_no },
    ]);
  });

  it("menghitung harga pokok per satuan dasar dari satuan beli dan diskon baris", async () => {
    const boxId = await unitId(pharmacist, "Box");
    const supplierId = await createSupplier(pharmacist);
    const purchaseOrderItemId = (await orderedItems(pharmacist, supplierId, [{ medicineId: medicine.id, qty: 300 }])).get(medicine.id);
    const send = (item: Record<string, unknown>) =>
      pharmacist.post("/purchase-invoices", {
        purchaseDate: "2026-06-15",
        supplierId,
        items: [{ medicineId: medicine.id, unitCost: 100_000, expiryDate: FAR_EXPIRY, purchaseOrderItemId, ...item }],
      });
    expect(await send({ unitId: boxId, quantity: 1 })).toMatchObject({ status: 422, body: { code: "VALIDATION_ERROR" } });

    ok(await pharmacist.put(`/medicines/${medicine.id}/conversions`, { conversions: [{ unitId: boxId, toBaseFactor: 100 }] }));
    const draft = ok(await send({ unitId: boxId, quantity: 3, lineDiscount: 25_000 }));
    expect(draft.items[0]).toMatchObject({ unit: "Box", qty: 3, base_qty: 300, line_total: 275_000 });
    // Isi kemasan yang diubah belakangan tidak mengubah faktur yang sudah ditulis.
    ok(await pharmacist.put(`/medicines/${medicine.id}/conversions`, { conversions: [{ unitId: boxId, toBaseFactor: 50 }] }));
    ok(await pharmacist.submit(`/purchase-invoices/${draft.id}/post`));
    expect(await batchesOf(pharmacist, medicine.id)).toMatchObject([{ received_qty: 300, unit_cost: 917 }]);
  });

  it("menolak jumlah pecahan untuk satuan utuh, diskon berlebih, total kiriman client, dan baris tanpa surat pesanan atau kedaluwarsa", async () => {
    const supplierId = await createSupplier(pharmacist);
    const purchaseOrderItemId = (await orderedItems(pharmacist, supplierId, [{ medicineId: medicine.id, qty: 5 }])).get(medicine.id);
    const send = (item: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
      pharmacist.post("/purchase-invoices", {
        purchaseDate: "2026-06-15",
        supplierId,
        items: [{ medicineId: medicine.id, quantity: 1, unitCost: 1_000, expiryDate: FAR_EXPIRY, purchaseOrderItemId, ...item }],
        ...extra,
      });
    expect((await send({})).status).toBe(201);
    expect((await send({ purchaseOrderItemId: undefined })).status).toBe(422);
    expect((await send({ expiryDate: undefined })).status).toBe(422);
    expect((await send({ quantity: 1.5 })).status).toBe(422);
    expect((await send({ lineDiscount: 1_001 })).status).toBe(422);
    expect((await send({}, { discountAmount: 1_001 })).status).toBe(422);
    expect((await send({}, { grandTotalCost: 1 })).status).toBe(422);
    expect((await send({ unitCost: 1_000.5 })).status).toBe(422);
    expect((await send({ expiryDate: "2026-02-30" })).status).toBe(422);
  });

  it("menggagalkan seluruh faktur bila satu baris saja bermasalah", async () => {
    const other = await createMedicine(pharmacist);
    const expired = await draftInvoice(pharmacist, [
      { medicineId: medicine.id, qty: 5, expiry: "2027-01-01" },
      { medicineId: other.id, qty: 5, expiry: "2026-06-14" },
    ]);
    expect((await pharmacist.submit(`/purchase-invoices/${expired.id}/post`)).body.code).toBe("BATCH_EXPIRED");

    // Kegagalan di tengah penulisan, setelah baris pertama masuk.
    const broken = await draftInvoice(pharmacist, [
      { medicineId: medicine.id, qty: 5 },
      { medicineId: other.id, qty: 5 },
    ]);
    await t.owner.query(
      `create function uji_gagal() returns trigger language plpgsql as $$ begin
         if new.medicine_id = '${other.id}' then raise exception 'gagal buatan'; end if; return new; end $$;
       create trigger uji_gagal before insert on stock_movements for each row execute function uji_gagal();`,
    );
    expect((await pharmacist.submit(`/purchase-invoices/${broken.id}/post`)).status).toBe(500);
    await t.owner.query("drop trigger uji_gagal on stock_movements; drop function uji_gagal()");

    expect(await batchesOf(pharmacist, medicine.id)).toHaveLength(0);
    expect(await movementsOf(medicine.id)).toHaveLength(0);
    expect(ok(await pharmacist.get(`/purchase-invoices/${broken.id}`)).status).toBe("DRAFT");
    ok(await pharmacist.submit(`/purchase-invoices/${broken.id}/post`));
    expect(await stockOf(pharmacist, medicine.id)).toBe(5);
  });

  it("mencegah nomor faktur ganda dari supplier yang sama saja", async () => {
    const [first, second] = [
      ok(await pharmacist.post("/suppliers", { name: "Supplier Uji Satu" })),
      ok(await pharmacist.post("/suppliers", { name: "Supplier Uji Dua" })),
    ];
    const ordered = new Map<string, string | undefined>();
    for (const { id } of [first, second]) {
      ordered.set(id, (await orderedItems(pharmacist, id, [{ medicineId: medicine.id, qty: 5 }])).get(medicine.id));
    }
    const send = (supplierId: string) =>
      pharmacist.post("/purchase-invoices", {
        supplierId,
        supplierInvoiceNo: "INV/001",
        purchaseDate: "2026-06-15",
        items: [{ medicineId: medicine.id, quantity: 1, unitCost: 1, expiryDate: FAR_EXPIRY, purchaseOrderItemId: ordered.get(supplierId) }],
      });
    const original = ok(await send(first.id));
    expect((await send(first.id)).body.code).toBe("DUPLICATE_INVOICE");
    expect((await send(second.id)).status).toBe(201);
    ok(await pharmacist.post(`/purchase-invoices/${original.id}/void`, { reason: "Salah input uji" }));
    expect((await send(first.id)).status).toBe(201);
  });

  it("mengubah draf dengan pemeriksaan versi dan mengunci faktur terposting", async () => {
    const draft = await draftInvoice(pharmacist, [{ medicineId: medicine.id, qty: 7 }]);
    const [{ purchase_order_item_id: purchaseOrderItemId }] = draft.items;
    const change = (expectedVersion: number) =>
      pharmacist.patch(`/purchase-invoices/${draft.id}`, {
        expectedVersion,
        purchaseDate: "2026-06-10",
        supplierId: draft.supplier_id,
        items: [{ medicineId: medicine.id, quantity: 7, unitCost: 2_000, expiryDate: FAR_EXPIRY, purchaseOrderItemId }],
      });
    expect(ok(await change(1))).toMatchObject({ version: 2, grand_total_cost: 14_000, purchase_date: "2026-06-10" });
    expect((await change(1)).body.code).toBe("VERSION_CONFLICT");
    ok(await pharmacist.submit(`/purchase-invoices/${draft.id}/post`));
    expect((await change(3)).body.code).toBe("CONFLICT");
    expect(await stockOf(pharmacist, medicine.id)).toBe(7);
  });

  it("menerima stok tepat sekali walau tombol posting ditekan berkali-kali", async () => {
    const draft = await draftInvoice(pharmacist, [{ medicineId: medicine.id, qty: 10 }]);
    const path = `/purchase-invoices/${draft.id}/post`;
    const key = randomUUID();
    const replies = await Promise.all([
      pharmacist.submit(path, undefined, key),
      pharmacist.submit(path, undefined, key),
      pharmacist.submit(path, undefined, key),
      admin.submit(path),
    ]);
    expect(replies.filter((reply) => reply.status === 200).length).toBeGreaterThanOrEqual(1);
    expect(replies.every((reply) => [200, 409].includes(reply.status))).toBe(true);
    expect(await stockOf(pharmacist, medicine.id)).toBe(10);
    expect(await movementsOf(medicine.id)).toHaveLength(1);
  });

  it("membatalkan faktur terposting hanya oleh yang berhak dan selama stoknya utuh", async () => {
    const posted = await receiveStock(pharmacist, { medicineId: medicine.id, qty: 10 });
    const path = `/purchase-invoices/${posted.id}/void`;
    expect((await pharmacist.post(path, { reason: "Barang dikembalikan" })).status).toBe(403);
    expect((await admin.post(path, { reason: "x" })).status).toBe(422);

    const [batch] = await batchesOf(pharmacist, medicine.id);
    const used = await count([{ batchId: batch.id, countedQty: 9 }]);
    ok(await pharmacist.submit(`/inventory/adjustments/${used.id}/post`));
    expect((await admin.post(path, { reason: "Barang dikembalikan" })).body.code).toBe("CONFLICT");

    const intact = await receiveStock(pharmacist, { medicineId: medicine.id, qty: 4 });
    ok(await admin.post(`/purchase-invoices/${intact.id}/void`, { reason: "Barang dikembalikan" }));
    expect(await stockOf(pharmacist, medicine.id)).toBe(9);
    const reversal = (await movementsOf(medicine.id)).find((row) => row.movement_type === "VOID_REVERSAL");
    expect(reversal).toMatchObject({ quantity_delta: -4, reference_no: intact.invoice_no, reason: "Barang dikembalikan" });
    expect(reversal.reversal_of_id).toBeTruthy();
    expect((await admin.post(`/purchase-invoices/${intact.id}/void`, { reason: "Ulangi" })).body.code).toBe("ALREADY_VOIDED");
  });
});

describe("ketersediaan", () => {
  it("mengeluarkan batch dari stok sehari setelah tanggal kedaluwarsanya, menurut hari WIB", async () => {
    await receiveStock(
      pharmacist,
      { medicineId: medicine.id, qty: 5, expiry: "2026-06-15" },
      { medicineId: medicine.id, qty: 7, expiry: "2026-09-01" },
      { medicineId: medicine.id, qty: 9 },
    );
    expect(await stockOf(pharmacist, medicine.id)).toBe(21);
    t.setNow("2026-06-15T16:59:58Z");
    expect(await stockOf(pharmacist, medicine.id)).toBe(21);
    t.setNow("2026-06-15T17:00:00Z");
    expect(await stockOf(pharmacist, medicine.id)).toBe(16);

    const [row] = ok(await pharmacist.get(`/inventory/stock?search=${encodeURIComponent(medicine.name)}`));
    expect(row).toMatchObject({ stock_qty: 16, expired_qty: 5, expiring_qty: 7, nearest_expiry: "2026-09-01", batch_count: 3 });
    expect(row).toMatchObject({ stock_value: 16_000, expired_value: 5_000 });
    expect((await batchesOf(pharmacist, medicine.id)).map((batch) => batch.status)).toEqual(["EXPIRED", "ACTIVE", "ACTIVE"]);
  });

  it("menyaring stok menurut ketersediaan dan kedaluwarsa", async () => {
    const [empty, low, plenty] = [
      await createMedicine(pharmacist, { name: "Saring Uji Kosong", minStock: 5 }),
      await createMedicine(pharmacist, { name: "Saring Uji Menipis", minStock: 5 }),
      await createMedicine(pharmacist, { name: "Saring Uji Banyak", minStock: 5 }),
    ];
    await receiveStock(pharmacist, { medicineId: low.id, qty: 5, expiry: "2026-08-01" }, { medicineId: plenty.id, qty: 50 });
    const names = async (filter: string) =>
      ok(await pharmacist.get(`/inventory/stock?search=saring%20uji&${filter}`)).map((row: any) => row.medicine_name.split(" ").pop());
    expect(await names("availability=OUT_OF_STOCK")).toEqual(["Kosong"]);
    expect(await names("availability=LOW_STOCK")).toEqual(["Menipis"]);
    expect(await names("availability=AVAILABLE")).toEqual(["Banyak", "Menipis"]);
    expect(await names("expiry=SOON")).toEqual(["Menipis"]);
    expect(await names("expiry=SOON&withinDays=30")).toEqual([]);
    expect(await names("expiry=EXPIRED")).toEqual([]);
    expect(empty.id).toBeTruthy();
  });

  it("menemukan obat dari potongan kata apa pun, termasuk kekuatannya", async () => {
    const baseUnitId = await unitId(pharmacist);
    for (const strength of ["250 mg", "500 mg"]) {
      const { id } = ok(await pharmacist.post("/medicines", { name: "Carisilin", genericName: "Zat Uji", strength, baseUnitId, purchaseOrderType: "REGULAR" }));
      await receiveStock(pharmacist, { medicineId: id, qty: 5, batchNo: "CARI-1" });
    }
    const found = async (path: string, search: string) =>
      ok(await pharmacist.get(`${path}?search=${encodeURIComponent(search)}`)).map((row: any) => row.strength ?? row.medicine_name);
    expect(await found("/medicines", "Carisilin 500 mg")).toEqual(["500 mg"]);
    expect(await found("/medicines", "cari  500")).toEqual(["500 mg"]);
    expect(await found("/medicines", "zat carisilin")).toEqual(["250 mg", "500 mg"]);
    expect(await found("/medicines", "carisilin 100%")).toEqual([]);
    expect(await found("/inventory/stock", "carisilin 500")).toEqual(["Carisilin 500 mg"]);
    expect(await found("/inventory/batches", "carisilin 500 cari-1")).toEqual(["Carisilin 500 mg"]);
  });

  it("menyembunyikan harga pokok dan stok kedaluwarsa dari role tanpa haknya", async () => {
    await receiveStock(pharmacist, { medicineId: medicine.id, qty: 5, expiry: "2026-06-15" }, { medicineId: medicine.id, qty: 5 });
    t.setNow("2026-06-16T05:00:00Z");
    const { permissions } = ok(await admin.get("/roles")).find((role: any) => role.code === "CASHIER");
    ok(await admin.put("/roles/CASHIER/permissions", { permissions: [...permissions, "inventory.read"] }));
    const cashier = await t.as("CASHIER");
    const text = JSON.stringify([
      ok(await cashier.get(`/inventory/stock?search=${encodeURIComponent(medicine.name)}`)),
      await batchesOf(cashier, medicine.id),
      ok(await cashier.get(`/inventory/movements?medicineId=${medicine.id}`)),
    ]);
    expect(text).not.toMatch(/cost|value|expired_qty|"EXPIRED"/);
    expect(await batchesOf(cashier, medicine.id)).toHaveLength(1);
    expect((await cashier.get("/inventory/batches?status=EXPIRED")).status).toBe(403);
    expect((await cashier.get("/inventory/stock?expiry=EXPIRED")).status).toBe(403);
    ok(await admin.put("/roles/CASHIER/permissions", { permissions }));
  });
});

describe("penyesuaian stok", () => {
  it("wajib beralasan, tidak berefek selama draf, dan mencatat sistem, fisik, serta selisih", async () => {
    await receiveStock(pharmacist, { medicineId: medicine.id, qty: 10 });
    const [batch] = await batchesOf(pharmacist, medicine.id);
    const items = [{ batchId: batch.id, countedQty: 8 }];
    expect((await pharmacist.post("/inventory/adjustments", { items })).status).toBe(422);

    const draft = await count([{ batchId: batch.id, countedQty: 8 }], "Dua tablet rusak");
    expect(draft).toMatchObject({ status: "DRAFT", reason: "Dua tablet rusak" });
    expect(draft.adjustment_no).toMatch(/^SO-260615-\d{5}$/);
    expect(draft.items[0]).toMatchObject({ system_qty: 10, counted_qty: 8, delta_qty: -2 });
    expect(await stockOf(pharmacist, medicine.id)).toBe(10);

    expect(ok(await pharmacist.submit(`/inventory/adjustments/${draft.id}/post`)).status).toBe("POSTED");
    expect(await stockOf(pharmacist, medicine.id)).toBe(8);
    expect((await movementsOf(medicine.id))[0]).toMatchObject({
      movement_type: "ADJUSTMENT_OUT",
      quantity_delta: -2,
      reason: "Dua tablet rusak",
      reference_no: draft.adjustment_no,
    });
    const [log] = ok(await admin.get(`/audit-logs?action=inventory.adjustment.post&entityId=${draft.id}`));
    expect(log).toMatchObject({ entity_id: draft.id, reason: "Dua tablet rusak" });
  });

  it("menambah ke batch asal bila muat, dan ke batch baru bila melebihi yang pernah diterima", async () => {
    await receiveStock(pharmacist, { medicineId: medicine.id, qty: 10, cost: 700, expiry: "2027-03-01", batchNo: "ASAL" });
    const [batch] = await batchesOf(pharmacist, medicine.id);
    for (const countedQty of [6, 9]) {
      const draft = await count([{ batchId: batch.id, countedQty }]);
      ok(await pharmacist.submit(`/inventory/adjustments/${draft.id}/post`));
    }
    expect(await batchesOf(pharmacist, medicine.id)).toMatchObject([{ remaining_qty: 9 }]);

    const surplus = await count([{ batchId: batch.id, countedQty: 12 }]);
    ok(await pharmacist.submit(`/inventory/adjustments/${surplus.id}/post`));
    expect(await stockOf(pharmacist, medicine.id)).toBe(12);
    expect(await batchesOf(pharmacist, medicine.id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: batch.id, remaining_qty: 9 }),
        expect.objectContaining({ source: "ADJUSTMENT", batch_no: "ASAL", expiry_date: "2027-03-01", remaining_qty: 3, unit_cost: 700 }),
      ]),
    );
  });

  it("menolak hasil hitung yang sudah usang", async () => {
    await receiveStock(pharmacist, { medicineId: medicine.id, qty: 10 });
    const [batch] = await batchesOf(pharmacist, medicine.id);
    const [first, second] = [
      await count([{ batchId: batch.id, countedQty: 9 }]),
      await count([{ batchId: batch.id, countedQty: 5 }]),
    ];
    const replies = await Promise.all([first, second].map((draft) => pharmacist.submit(`/inventory/adjustments/${draft.id}/post`)));
    expect(replies.map((reply) => reply.status).sort()).toEqual([200, 409]);
    expect([9, 5]).toContain(await stockOf(pharmacist, medicine.id));
    expect((await movementsOf(medicine.id)).filter((row) => row.movement_type === "ADJUSTMENT_OUT")).toHaveLength(1);
  });

  it("mencatat stok awal sebagai batch baru dan menolak pengulangan", async () => {
    const body = {
      type: "OPENING_BALANCE",
      reason: "Saldo awal uji",
      items: [{ medicineId: medicine.id, countedQty: 40, unitCost: 800, batchNo: "AWAL", expiryDate: "2027-05-01" }],
    };
    const draft = ok(await pharmacist.post("/inventory/adjustments", body));
    const key = randomUUID();
    const path = `/inventory/adjustments/${draft.id}/post`;
    const [one, two] = await Promise.all([pharmacist.submit(path, undefined, key), pharmacist.submit(path, undefined, key)]);
    expect(ok(one)).toEqual(ok(two));
    expect((await pharmacist.submit(path)).body.code).toBe("CONFLICT");
    expect(await stockOf(pharmacist, medicine.id)).toBe(40);
    expect(await movementsOf(medicine.id)).toMatchObject([{ movement_type: "OPENING_BALANCE", quantity_delta: 40 }]);

    const [batch] = await batchesOf(pharmacist, medicine.id);
    const mixed = { type: "OPENING_BALANCE", reason: "Saldo awal uji", items: [{ batchId: batch.id, countedQty: 1 }] };
    expect((await pharmacist.post("/inventory/adjustments", mixed)).status).toBe(422);
    const twice = [{ batchId: batch.id, countedQty: 1 }, { batchId: batch.id, countedQty: 2 }];
    expect((await pharmacist.post("/inventory/adjustments", { reason: "Hitung ganda", items: twice })).status).toBe(422);
  });

  it("membatalkan draf tanpa efek stok", async () => {
    await receiveStock(pharmacist, { medicineId: medicine.id, qty: 10 });
    const [batch] = await batchesOf(pharmacist, medicine.id);
    const draft = await count([{ batchId: batch.id, countedQty: 1 }]);
    expect(ok(await pharmacist.post(`/inventory/adjustments/${draft.id}/cancel`)).status).toBe("CANCELLED");
    expect((await pharmacist.submit(`/inventory/adjustments/${draft.id}/post`)).status).toBe(409);
    expect(await stockOf(pharmacist, medicine.id)).toBe(10);
  });
});

describe("batch dan rekonsiliasi", () => {
  it("mengarantina dan mengoreksi label batch dengan alasan yang tercatat", async () => {
    await receiveStock(pharmacist, { medicineId: medicine.id, qty: 10, batchNo: "LAMA" });
    const [batch] = await batchesOf(pharmacist, medicine.id);
    const path = `/inventory/batches/${batch.id}`;
    expect((await pharmacist.patch(path, { status: "QUARANTINED" })).status).toBe(422);
    expect((await pharmacist.patch(path, { reason: "Tanpa perubahan" })).status).toBe(422);
    ok(await pharmacist.patch(path, { status: "QUARANTINED", reason: "Kemasan bocor" }));
    expect(await stockOf(pharmacist, medicine.id)).toBe(0);
    ok(await pharmacist.patch(path, { status: "ACTIVE", batchNo: "BARU", expiryDate: "2026-10-10", reason: "Hasil cek ulang" }));
    expect(await stockOf(pharmacist, medicine.id)).toBe(10);
    const [log] = ok(await admin.get(`/audit-logs?action=inventory.batch.update&entityId=${batch.id}`));
    expect(log).toMatchObject({ reason: "Hasil cek ulang", before: { batch_no: "LAMA" }, after: { batch_no: "BARU" } });
  });

  it("seimbang setelah semua skenario di atas, dan mengenali batch yang diubah di luar ledger", async () => {
    const healthy = ok(await pharmacist.get("/inventory/reconciliation"));
    expect(healthy).toMatchObject({ is_balanced: true, mismatches: [], movements_without_batch: 0 });
    expect(healthy.checked_batches).toBeGreaterThan(10);

    await receiveStock(pharmacist, { medicineId: medicine.id, qty: 10 });
    await t.owner.query("update inventory_batches set remaining_qty = 9 where medicine_id = $1", [medicine.id]);
    expect(ok(await pharmacist.get("/inventory/reconciliation"))).toMatchObject({
      is_balanced: false,
      mismatches: [{ medicine_id: medicine.id, remaining_qty: 9, ledger_qty: 10 }],
    });
  });
});
