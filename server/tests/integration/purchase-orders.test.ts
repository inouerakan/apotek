import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { countViolations } from "../../src/modules/backups/facts.js";
import { MAX_ATTACHMENT_BYTES } from "../../src/modules/purchase-orders/attachment-check.js";
import { createTestApp, LONG_SESSION, type Reply, type Session, type TestApp } from "../helpers/app.js";
import { batchesOf, FAR_EXPIRY, ok, stockOf, unique, unitId } from "../helpers/fixtures.js";

const NOON = "2026-06-15T05:00:00Z";
const TYPES = ["REGULAR", "PSYCHOTROPIC", "OOT", "PRECURSOR"] as const;
type OrderType = (typeof TYPES)[number];

/** Piksel PNG utuh; bita acak setelahnya membuat setiap foto berbeda isinya. */
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const photo = () => Buffer.concat([PIXEL, randomBytes(8)]);

let t: TestApp;
let admin: Session;
let pharmacist: Session;
let boxId: string;
let supplierId: string;
let medicine: { id: string; name: string };

const createSupplier = async (input: Record<string, unknown> = {}) =>
  ok(await pharmacist.post("/suppliers", { name: unique("PBF Uji"), address: "Jl. Uji No. 2, Kota Uji", phone: "0800-0000-0000", ...input }));

/** Obat fiktif yang golongannya sudah ditetapkan apoteker; satu box berisi 100 tablet. */
async function classified(orderType: OrderType | null, input: Record<string, unknown> = {}) {
  const created = ok(
    await pharmacist.post("/medicines", {
      name: unique("Obat Uji"),
      genericName: "Zat Uji",
      dosageForm: "Tablet",
      strength: "10 mg",
      baseUnitId: await unitId(pharmacist),
      purchaseOrderType: orderType ?? "REGULAR",
      ...input,
    }),
  );
  // Obat tanpa golongan hanya ada di data yang dibuat sebelum golongan diwajibkan.
  if (!orderType) await t.owner.query("update medicines set purchase_order_type = null where id = $1", [created.id]);
  ok(await pharmacist.put(`/medicines/${created.id}/conversions`, { conversions: [{ unitId: boxId, toBaseFactor: 100 }] }));
  return created;
}

const tenBoxes = () => [{ medicineId: medicine.id, unitId: boxId, quantity: 10 }];
const orderBody = (input: Record<string, unknown> = {}) => ({
  source: "DIGITAL",
  orderType: "REGULAR",
  supplierId,
  orderDate: "2026-06-15",
  items: tenBoxes(),
  ...input,
});
const create = async (input?: Record<string, unknown>) => ok(await pharmacist.submit("/purchase-orders", orderBody(input)));
const read = async (id: string) => ok(await pharmacist.get(`/purchase-orders/${id}`));

type Order = { id: string; version: number };
const act = (order: Order, action: string, reason?: string, session = pharmacist): Promise<Reply> =>
  session.post(`/purchase-orders/${order.id}/${action}`, { expectedVersion: order.version, ...(reason ? { reason } : {}) });
const attach = (order: Order, content: Uint8Array = photo(), fileName = "surat.png") =>
  pharmacist.post(`/purchase-orders/${order.id}/attachments`, { fileName, contentBase64: Buffer.from(content).toString("base64") });

const approved = async (input?: Record<string, unknown>) => ok(await act(ok(await act(await create(input), "submit")), "approve"));
const ordered = async (input?: Record<string, unknown>) => ok(await act(await approved(input), "order"));

interface Line {
  item: { id: string } | null;
  quantity: number;
  unitId?: string;
  medicineId?: string;
}
const invoiceBody = (lines: Line[], input: Record<string, unknown> = {}) => ({
  supplierId,
  purchaseDate: "2026-06-15",
  items: lines.map(({ item, quantity, unitId: unit, medicineId }) => ({
    medicineId: medicineId ?? medicine.id,
    unitId: unit,
    quantity,
    unitCost: 1_000,
    expiryDate: FAR_EXPIRY,
    purchaseOrderItemId: item?.id,
  })),
  ...input,
});
const invoice = (lines: Line[], input?: Record<string, unknown>) => pharmacist.post("/purchase-invoices", invoiceBody(lines, input));
const post = (draft: { id: string }, key?: string) => pharmacist.submit(`/purchase-invoices/${draft.id}/post`, undefined, key);
const movements = async (medicineId = medicine.id) =>
  ok(await pharmacist.get(`/inventory/movements?medicineId=${medicineId}&pageSize=100`)) as { movement_type: string }[];
const history = async (order: Order) =>
  (ok(await pharmacist.get(`/purchase-orders/${order.id}/history`)) as { action: string }[]).map((row) => row.action.split(".")[1]);
const pagesOf = (pdf: Reply) => pdf.raw.toString("latin1").match(/\/Type \/Page\b/g)?.length;

beforeAll(async () => {
  t = await createTestApp({ ...LONG_SESSION, RATE_LIMIT_PER_MINUTE: "10000" });
  t.setNow(NOON);
  admin = await t.as("ADMIN");
  pharmacist = await t.as("PHARMACIST");
  boxId = await unitId(pharmacist, "Box");
  supplierId = (await createSupplier()).id;
});
afterAll(async () => {
  // Setelah semua penerimaan, pembatalan, dan penautan di atas, jumlah diterima tetap sama dengan isi fakturnya.
  const violations = await countViolations(t.owner);
  await t.close();
  expect(violations).toMatchObject({ orders_off_receipts: 0, stock_off_ledger: 0 });
});
beforeEach(async () => {
  t.setNow(NOON);
  medicine = await classified("REGULAR");
});

describe("surat digital", () => {
  it.each(TYPES)("membuat surat %s bernomor urut jenisnya sendiri, tanpa faktur maupun stok", async (orderType) => {
    medicine = await classified(orderType);
    const invoices = (await pharmacist.get("/purchase-invoices")).body.meta.total;
    const [first, second] = [await create({ orderType }), await create({ orderType })];
    const prefix = { REGULAR: "SP-REG", PSYCHOTROPIC: "SP-PSI", OOT: "SP-OOT", PRECURSOR: "SP-PRE" }[orderType];
    expect(first.order_no).toMatch(new RegExp(`^${prefix}-260615-\\d{5}$`));
    expect(Number(second.order_no.slice(-5))).toBe(Number(first.order_no.slice(-5)) + 1);
    expect(first).toMatchObject({ order_type: orderType, source: "DIGITAL", status: "DRAFT", revision: 0 });
    expect(first.items).toMatchObject([
      { qty: 10, unit: "Box", to_base_factor: 100, base_qty: 1_000, received_base_qty: 0, remaining_base_qty: 1_000 },
    ]);

    ok(await act(ok(await act(ok(await act(first, "submit")), "approve")), "order"));
    expect(await stockOf(pharmacist, medicine.id)).toBe(0);
    expect(await movements()).toHaveLength(0);
    expect((await pharmacist.get("/purchase-invoices")).body.meta.total).toBe(invoices);
  });

  it("menolak obat yang belum bergolongan atau golongannya lain, tanpa menebak dari namanya", async () => {
    const unclassified = await classified(null, { name: unique("Psikotropika Uji") });
    expect(ok(await pharmacist.get(`/medicines/${unclassified.id}`)).purchase_order_type).toBeNull();
    const send = (medicineId: string, orderType: OrderType) =>
      pharmacist.submit("/purchase-orders", orderBody({ orderType, items: [{ medicineId, quantity: 1 }] }));
    for (const type of TYPES) {
      expect(await send(unclassified.id, type)).toMatchObject({ status: 409, body: { error: expect.stringContaining("belum punya golongan") } });
    }
    expect(await send(medicine.id, "PSYCHOTROPIC")).toMatchObject({ status: 409, body: { error: expect.stringContaining("bergolongan Reguler") } });
    const listed = async (orderType: string) =>
      (ok(await pharmacist.get(`/medicines?orderType=${orderType}&search=${encodeURIComponent(unclassified.name)}`)) as unknown[]).length;
    expect([await listed("NONE"), await listed("PSYCHOTROPIC")]).toEqual([1, 0]);
    ok(await pharmacist.patch(`/medicines/${unclassified.id}`, { purchaseOrderType: "PSYCHOTROPIC" }));
    expect([await listed("NONE"), await listed("PSYCHOTROPIC")]).toEqual([0, 1]);
    expect((await send(unclassified.id, "PSYCHOTROPIC")).status).toBe(201);
  });

  it("menolak isi yang tidak sah", async () => {
    const send = (input: Record<string, unknown>) => pharmacist.submit("/purchase-orders", orderBody(input));
    const line = { medicineId: medicine.id, quantity: 1 };
    expect((await send({ items: [] })).status).toBe(422);
    expect((await send({ items: [line, line] })).status).toBe(422);
    expect((await send({ items: [{ ...line, quantity: 1.5 }] })).status).toBe(422);
    expect((await send({ items: [{ ...line, quantity: 0 }] })).status).toBe(422);
    expect((await send({ items: [{ ...line, unitId: await unitId(pharmacist, "Btl") }] })).status).toBe(422);
    expect((await send({ orderDate: "2026-06-16" })).body.details.fields.orderDate).toContain("masa depan");
    expect((await send({ orderNo: "BUATAN-SENDIRI" })).status).toBe(422);
    expect((await send({ supplierId: randomUUID() })).status).toBe(404);
    expect((await send({ status: "APPROVED" })).status).toBe(422);
    const inactive = await createSupplier();
    ok(await pharmacist.patch(`/suppliers/${inactive.id}`, { isActive: false }));
    expect((await send({ supplierId: inactive.id })).status).toBe(409);
  });

  it("mengunci isi sejak diajukan, dan hanya status berikutnya yang bisa dijalankan", async () => {
    const draft = await create();
    const edit = (order: Order, items: unknown[] = tenBoxes()) =>
      pharmacist.patch(`/purchase-orders/${order.id}`, { expectedVersion: order.version, supplierId, orderDate: "2026-06-15", items });
    expect((await act(draft, "approve")).status).toBe(409);
    for (const action of ["revise", "return"]) expect((await act(draft, action, "Alasan uji")).status).toBe(409);

    const edited = ok(await edit(draft, [{ medicineId: medicine.id, unitId: boxId, quantity: 7 }]));
    expect(edited).toMatchObject({ version: 2, order_no: draft.order_no, items: [{ base_qty: 700 }] });
    expect(await edit(draft)).toMatchObject({ status: 409, body: { code: "VERSION_CONFLICT" } });

    const submitted = ok(await act(edited, "submit"));
    expect(submitted.status).toBe("IN_REVIEW");
    expect((await edit(submitted)).status).toBe(409);
    const returned = ok(await act(submitted, "return", "Jumlah perlu diperiksa"));
    expect(returned.status).toBe("DRAFT");
    ok(await edit(returned));
    const issued = ok(await act(ok(await act(await read(draft.id), "submit")), "approve"));
    expect(issued).toMatchObject({ status: "APPROVED", approved_by_name: expect.stringContaining("Petugas") });
    expect((await edit(issued)).status).toBe(409);
    expect(await history(issued)).toEqual(["create", "update", "submit", "return", "update", "submit", "approve"]);
  });

  it("menandai draf sudah dipesan sekaligus mengesahkannya, dan mengunci isinya", async () => {
    const draft = await create();
    const [reply, repeat] = await Promise.all([act(draft, "order"), act(draft, "order", undefined, admin)]);
    expect([reply.status, repeat.status].sort()).toEqual([200, 409]);
    const issued = await read(draft.id);
    expect(issued).toMatchObject({ status: "ORDERED", approved_by_name: expect.any(String), revisions: [{ revision: 0, is_sample: true }] });
    expect(issued.approved_at).toBe(issued.ordered_at);
    expect(ok(await pharmacist.get(`/purchase-orders/${draft.id}/letter`)).watermark).toBe("SAMPLE");
    expect(await history(draft)).toEqual(["create", "order"]);
    expect(await movements()).toHaveLength(0);
    const waiting = ok(await act(await create(), "submit"));
    expect(ok(await act(waiting, "order")).status).toBe("ORDERED");
  });

  it("menahan surat bergolongan khusus sampai alamat PBF lengkap, dan memakai data obat terbaru", async () => {
    medicine = await classified("OOT", { strength: null });
    const bare = await createSupplier({ address: null });
    const order = await create({ orderType: "OOT", supplierId: bare.id });
    for (const action of ["submit", "order"]) expect((await act(order, action)).body.error).toContain("Lengkapi alamat");
    ok(await pharmacist.patch(`/suppliers/${bare.id}`, { address: "Jl. Uji No. 3" }));
    ok(await pharmacist.patch(`/medicines/${medicine.id}`, { strength: "5 mg" }));
    expect(ok(await act(order, "submit")).items[0].strength).toBe("5 mg");
  });

  it("hanya bisa dibuka, dibuat, dan disahkan admin atau apoteker", async () => {
    const order = await create();
    for (const role of ["CASHIER", "DOCTOR"] as const) {
      const session = await t.as(role);
      expect((await session.get("/purchase-orders")).status).toBe(403);
      expect((await session.get(`/purchase-orders/${order.id}/letter-pdf`)).status).toBe(403);
      expect((await session.submit("/purchase-orders", orderBody())).status).toBe(403);
      expect((await act(order, "approve", undefined, session)).status).toBe(403);
      // Ditolak sebelum isi berkasnya dibaca.
      const file = { fileName: "a.png", contentBase64: "A".repeat(1_000_000) };
      expect((await session.post(`/purchase-orders/${order.id}/attachments`, file)).status).toBe(403);
    }
  });

  it("memisahkan hak membuat dari hak mengesahkan", async () => {
    const { permissions } = ok(await admin.get("/roles")).find((role: { code: string }) => role.code === "CASHIER");
    const own = ["purchase_orders.read", "purchase_orders.create"];
    ok(await admin.put("/roles/CASHIER/permissions", { permissions: [...permissions, ...own] }));
    try {
      const clerk = await t.as("CASHIER");
      const draft = ok(await clerk.submit("/purchase-orders", orderBody()));
      expect((await act(draft, "order", undefined, clerk)).status).toBe(403);
      const submitted = ok(await act(draft, "submit", undefined, clerk));
      expect((await act(submitted, "approve", undefined, clerk)).status).toBe(403);
      expect((await act(submitted, "order", undefined, clerk)).status).toBe(403);
      const issued = ok(await act(submitted, "approve"));
      expect((await act(issued, "cancel", "Salah pesan obat", clerk)).status).toBe(403);
      expect((await act(issued, "revise", "Salah pesan obat", clerk)).status).toBe(403);
      expect(ok(await act(await create(), "cancel", "Salah pesan obat", clerk)).status).toBe("CANCELLED");
    } finally {
      ok(await admin.put("/roles/CASHIER/permissions", { permissions }));
    }
  });

  it("tidak menggandakan surat bila permintaannya dikirim ulang atau disahkan dua kali bersamaan", async () => {
    const key = randomUUID();
    const body = orderBody();
    const replies = await Promise.all([1, 2, 3].map(() => pharmacist.submit("/purchase-orders", body, key)));
    const created = replies.filter((reply) => reply.body.ok);
    expect(new Set(created.map((reply) => reply.body.data.id)).size).toBe(1);
    expect(ok(await pharmacist.submit("/purchase-orders", body, key)).id).toBe(created[0]!.body.data.id);
    const search = `/purchase-orders?search=${encodeURIComponent(medicine.name)}`;
    expect((await pharmacist.get(search)).body.meta.total).toBe(1);

    const submitted = ok(await act(created[0]!.body.data, "submit"));
    const approvals = await Promise.all([act(submitted, "approve"), act(submitted, "approve", undefined, admin)]);
    expect(approvals.map((reply) => reply.status).sort()).toEqual([200, 409]);
    expect((await read(submitted.id)).revisions).toHaveLength(1);
  });

  it("menyaring daftar menurut jenis, asal, status, tanggal, PBF, dan pencarian", async () => {
    const own = await createSupplier();
    medicine = await classified("PRECURSOR");
    const order = await ordered({ orderType: "PRECURSOR", supplierId: own.id, orderDate: "2026-06-10" });
    const total = async (query: string) => (await pharmacist.get(`/purchase-orders?supplierId=${own.id}&${query}`)).body.meta.total;
    for (const query of [
      "type=PRECURSOR",
      "source=DIGITAL",
      "status=ORDERED",
      "receivable=true",
      "dateFrom=2026-06-10&dateTo=2026-06-10",
      `search=${encodeURIComponent(medicine.name)}`,
      `search=${order.order_no}`,
      `search=${encodeURIComponent(own.name)}`,
    ]) {
      expect(await total(query), query).toBe(1);
    }
    for (const query of ["type=OOT", "source=MANUAL", "status=DRAFT", "receivable=false&dateFrom=2026-06-11", "search=tidak-ada"]) {
      expect(await total(query), query).toBe(0);
    }
  });
});

describe("surat manual", () => {
  const manual = (orderNo: string | null, input: Record<string, unknown> = {}) =>
    pharmacist.submit("/purchase-orders", orderBody({ source: "MANUAL", orderNo, ...input }));

  it("mencatat tanpa mengesahkan, lalu diverifikasi terhadap lampirannya; stok tidak berubah", async () => {
    expect((await manual(null)).body.details.fields.orderNo).toContain("sesuai surat aslinya");
    const recorded = ok(await manual(unique("SP/MANUAL")));
    expect(recorded).toMatchObject({ source: "MANUAL", status: "RECORDED", approved_at: null });
    expect((await act(recorded, "submit")).status).toBe(409);
    expect((await act(recorded, "approve")).body.error).toContain("Unggah foto atau PDF");
    ok(await attach(recorded));
    const verified = ok(await act(recorded, "approve"));
    expect(verified.status).toBe("VERIFIED");
    expect((await pharmacist.get(`/purchase-orders/${recorded.id}/letter-pdf`)).status).toBe(409);
    expect(ok(await act(verified, "order")).status).toBe("ORDERED");
    expect(await movements()).toHaveLength(0);
    expect(await history(recorded)).toEqual(["create", "attach", "approve", "order"]);
  });

  it("bisa langsung ditandai sudah dipesan tanpa menyentuh stok", async () => {
    const recorded = ok(await manual(unique("SP/LANGSUNG")));
    expect(ok(await act(recorded, "order"))).toMatchObject({ status: "ORDERED", approved_by_name: expect.any(String) });
    expect(await movements()).toHaveLength(0);
  });

  it("menjaga nomor surat tetap unik per jenis dan tahun, dan bisa dipakai lagi setelah dibatalkan", async () => {
    const orderNo = unique("001/SP");
    const original = ok(await manual(orderNo));
    expect(await manual(orderNo.toLowerCase())).toMatchObject({ status: 409, body: { error: expect.stringContaining("sudah dipakai") } });
    expect((await manual(orderNo, { orderDate: "2025-06-15" })).status).toBe(201);
    const oot = await classified("OOT");
    expect((await manual(orderNo, { orderType: "OOT", items: [{ medicineId: oot.id, quantity: 1 }] })).status).toBe(201);
    ok(await act(original, "cancel", "Salah menyalin surat"));
    expect((await manual(orderNo)).status).toBe(201);
  });

  it("menyimpan berkas asli apa adanya, sekali saja, dengan nama yang aman", async () => {
    const order = ok(await manual(unique("SP/FOTO")));
    const content = photo();
    const saved = ok(await attach(order, content, "..\\..\\etc/surat\r\n1.png"));
    expect(ok(await attach(order, content, "lain.png")).attachments).toHaveLength(1);
    const [attachment] = saved.attachments;
    expect(attachment).toMatchObject({ file_name: "surat1.png", mime_type: "image/png", size_bytes: content.length });
    const file = await pharmacist.get(`/purchase-orders/${order.id}/attachments/${attachment.id}`);
    expect(file.raw.equals(content)).toBe(true);
    expect(file.headers).toMatchObject({
      "content-type": "image/png",
      "content-disposition": expect.stringMatching(/^attachment; filename="lampiran-SP-FOTO-[\w-]+\.png"$/),
      "x-content-type-options": "nosniff",
    });
    const other = ok(await manual(unique("SP/LAIN")));
    expect((await pharmacist.get(`/purchase-orders/${other.id}/attachments/${attachment.id}`)).status).toBe(404);
  });

  it("menolak lampiran yang tidak sah dan membatasi jumlah serta ukurannya", async () => {
    const order = ok(await manual(unique("SP/TOLAK")));
    const reject = async (content: Uint8Array) => expect((await attach(order, content)).status).toBe(422);
    await reject(Buffer.from("<html><script>alert(1)</script></html>"));
    await reject(Buffer.from("%PDF-1.4\n1 0 obj<</OpenAction<</S/JavaScript/JS(app.alert(1))>>>>endobj\n%%EOF"));
    await reject(PIXEL.subarray(0, 40));
    expect((await pharmacist.post(`/purchase-orders/${order.id}/attachments`, { fileName: "a.png", contentBase64: "bukan base64" })).status).toBe(422);
    // Sedikit di atas batas ditolak setelah dibaca; jauh di atasnya ditolak sebelum masuk memori.
    await reject(Buffer.concat([PIXEL, Buffer.alloc(MAX_ATTACHMENT_BYTES)]));
    await reject(Buffer.concat([PIXEL, Buffer.alloc(MAX_ATTACHMENT_BYTES * 2)]));
    expect((await read(order.id)).attachments).toHaveLength(0);
    for (let index = 0; index < 10; index += 1) ok(await attach(order));
    expect((await attach(order)).body.error).toContain("Maksimal 10");
  });

  it("mempertahankan lampiran yang menjadi dasar verifikasi", async () => {
    const order = ok(await manual(unique("SP/DASAR")));
    const wrong = ok(await attach(order)).attachments[0].id;
    const remove = (attachmentId: string) =>
      pharmacist.post(`/purchase-orders/${order.id}/attachments/${attachmentId}/remove`, { reason: "Salah unggah berkas" });
    expect(ok(await remove(wrong)).attachments).toHaveLength(0);
    expect((await pharmacist.get(`/purchase-orders/${order.id}/attachments/${wrong}`)).status).toBe(404);
    const basis = ok(await attach(order)).attachments[0].id;
    ok(await act(order, "approve"));
    expect((await remove(basis)).status).toBe(409);
    const [, reply] = ok(await attach(order)).attachments;
    expect(ok(await remove(reply.id)).attachments.map((row: { id: string }) => row.id)).toEqual([basis]);
    const { rows } = await t.owner.query("select count(*)::int as n from purchase_order_attachments where purchase_order_id = $1", [order.id]);
    expect(rows[0].n).toBe(3);
  });
});

describe("pengesahan dan revisi", () => {
  it("membekukan isi yang disahkan; revisi menyimpan isi lama dan alasannya", async () => {
    const issued = await approved();
    const letter = (revision?: number) =>
      pharmacist.get(`/purchase-orders/${issued.id}/letter${revision === undefined ? "" : `?revision=${revision}`}`);
    const frozen = ok(await letter());
    ok(await pharmacist.patch(`/medicines/${medicine.id}`, { name: "Nama Baru Uji" }));
    ok(await pharmacist.patch(`/suppliers/${supplierId}`, { address: "Alamat Baru Uji" }));
    expect(ok(await letter())).toEqual(frozen);
    expect(frozen.rows[0][1].text).toContain(medicine.name);

    const reopened = ok(await act(issued, "revise", "PBF kehabisan stok"));
    expect(reopened).toMatchObject({ status: "DRAFT", revision: 1, order_no: issued.order_no, approved_at: null });
    const again = ok(await act(ok(await act(reopened, "submit")), "approve"));
    expect(again.revisions).toMatchObject([{ revision: 0 }, { revision: 1 }]);
    expect(ok(await letter(0))).toMatchObject({ rows: frozen.rows, revision: 0, watermark: "TIDAK BERLAKU" });
    expect(ok(await letter())).toMatchObject({ revision: 1, parties: [{ fields: expect.arrayContaining([["Di.", "Alamat Baru Uji"]]) }] });
    expect(ok(await letter()).rows[0][1].text).toContain("Nama Baru Uji");
    expect((await letter(2)).status).toBe(404);
    ok(await pharmacist.patch(`/suppliers/${supplierId}`, { address: "Jl. Uji No. 2, Kota Uji" }));
  });

  it("menolak revisi dan pembatalan setelah ada faktur yang ditautkan", async () => {
    const order = await ordered();
    const draft = ok(await invoice([{ item: order.items[0], quantity: 4, unitId: boxId }]));
    expect((await act(order, "revise", "Ingin mengubah isi")).body.error).toContain(draft.invoice_no);
    expect((await act(order, "cancel", "Ingin membatalkan")).body.error).toContain(draft.invoice_no);
    ok(await pharmacist.post(`/purchase-invoices/${draft.id}/void`, { reason: "Faktur salah tulis" }));
    expect((await act(order, "revise", "Ingin mengubah isi")).status).toBe(409);
    const cancelled = ok(await act(order, "cancel", "PBF menolak pesanan"));
    expect(cancelled).toMatchObject({ status: "CANCELLED", cancel_reason: "PBF menolak pesanan" });
    expect(ok(await pharmacist.get(`/purchase-orders/${order.id}/letter`)).watermark).toBe("DIBATALKAN");
    expect((await invoice([{ item: order.items[0], quantity: 1 }])).status).toBe(409);
  });

  it("menandai surat SAMPLE sampai apoteker memverifikasi identitas, dan meminta verifikasi ulang bila berubah", async () => {
    const watermark = async (order: Order) => ok(await pharmacist.get(`/purchase-orders/${order.id}/letter`)).watermark;
    const profile = async () => ok(await admin.get("/settings/pharmacy-profile"));
    const verify = async (session = pharmacist) =>
      session.post("/settings/pharmacy-profile/verify-order-letters", { expectedUpdatedAt: (await profile()).updated_at });

    expect(await watermark(await create())).toBe("DRAFT");
    const early = await approved();
    expect(await watermark(early)).toBe("SAMPLE");
    expect((await verify()).body.error).toContain("Lengkapi");
    const identity = { address: "Jl. Uji No. 1", city: "Kota Uji", siaNo: "SIA-UJI", pharmacistName: "apt. Uji", sipaNo: "SIPA-UJI" };
    ok(await admin.patch("/settings/pharmacy-profile", identity));
    expect((await verify(await t.as("CASHIER"))).status).toBe(403);
    const stale = (await profile()).updated_at;
    ok(await admin.patch("/settings/pharmacy-profile", { phone: "0800-1" }));
    const reply = await pharmacist.post("/settings/pharmacy-profile/verify-order-letters", { expectedUpdatedAt: stale });
    expect(reply.body.code).toBe("VERSION_CONFLICT");
    expect(ok(await verify()).order_letters_verified_at).not.toBeNull();

    const final = await approved();
    expect(await watermark(final)).toBeNull();
    expect(await watermark(early)).toBe("SAMPLE");
    ok(await admin.patch("/settings/pharmacy-profile", { receiptFooter: "Terima kasih" }));
    expect((await profile()).order_letters_verified_at).not.toBeNull();
    ok(await admin.patch("/settings/pharmacy-profile", { sipaNo: "SIPA-UJI-2" }));
    expect((await profile()).order_letters_verified_at).toBeNull();
    expect(await watermark(final)).toBeNull();
    expect(await watermark(await approved())).toBe("SAMPLE");
  });

  it("dijaga database: surat dan lampiran tidak bisa diubah atau dihapus di luar alurnya", async () => {
    const order = await ordered();
    ok(await attach(order));
    const run = (query: string) => t.database.pool.query(query);
    const where = `where id = '${order.id}'`;
    const child = `where purchase_order_id = '${order.id}'`;
    await expect(run(`update purchase_orders set order_no = 'X' ${where}`)).rejects.toThrow(/terkunci/);
    await expect(run(`update purchase_orders set order_type = 'OOT' ${where}`)).rejects.toThrow(/tidak boleh diubah/);
    await expect(run(`update purchase_order_items set base_qty = 5 ${child}`)).rejects.toThrow(/terkunci/);
    await expect(run(`delete from purchase_order_items ${child}`)).rejects.toThrow(/terkunci/);
    await expect(run(`update purchase_order_items set received_base_qty = 1001 ${child}`)).rejects.toThrow(/received_range/);
    await expect(run(`update purchase_order_attachments set file_name = 'x' ${child}`)).rejects.toThrow(/tidak boleh diubah/);
    for (const table of ["purchase_orders", "purchase_order_attachments", "purchase_order_documents"]) {
      await expect(run(`delete from ${table}`)).rejects.toThrow(/permission denied/);
      await expect(t.owner.query(`delete from ${table}`)).rejects.toThrow();
    }
    await expect(
      run(`insert into purchase_orders (order_no, order_type, source, status, supplier_id, order_date, created_by, approved_at, approved_by)
        select 'LANGSUNG', order_type, source, 'APPROVED', supplier_id, order_date, created_by, now(), created_by from purchase_orders ${where}`),
    ).rejects.toThrow(/tidak boleh langsung/);
  });
});

describe("penerimaan barang", () => {
  it("menerima bertahap lewat beberapa faktur dan satuan, dan mengembalikan sisa saat faktur dibatalkan", async () => {
    const order = await ordered();
    const [item] = order.items;
    const first = ok(await invoice([{ item, quantity: 4, unitId: boxId }]));
    expect(first.items[0]).toMatchObject({ purchase_order_item_id: item.id, purchase_order_no: order.order_no });
    // Draf faktur belum dihitung sebagai barang datang.
    expect(await read(order.id)).toMatchObject({ status: "ORDERED", items: [{ received_base_qty: 0 }] });
    ok(await post(first));
    expect(await read(order.id)).toMatchObject({
      status: "PARTIALLY_RECEIVED",
      items: [{ received_base_qty: 400, remaining_base_qty: 600 }],
      receipts: [{ invoice_no: first.invoice_no, invoice_status: "POSTED", qty: 4, unit: "Box", base_qty: 400 }],
    });

    const second = ok(await invoice([{ item, quantity: 600 }]));
    ok(await post(second));
    expect(await read(order.id)).toMatchObject({ status: "RECEIVED", items: [{ remaining_base_qty: 0 }] });
    expect(await stockOf(pharmacist, medicine.id)).toBe(1_000);

    ok(await admin.post(`/purchase-invoices/${second.id}/void`, { reason: "Barang dikembalikan" }));
    expect(await read(order.id)).toMatchObject({ status: "PARTIALLY_RECEIVED", items: [{ received_base_qty: 400 }] });
    ok(await admin.post(`/purchase-invoices/${first.id}/void`, { reason: "Barang dikembalikan" }));
    expect(await read(order.id)).toMatchObject({ status: "ORDERED", items: [{ received_base_qty: 0 }] });
    expect(await stockOf(pharmacist, medicine.id)).toBe(0);
    expect(await history(order)).toEqual(["create", "submit", "approve", "order", "receive", "receive", "unreceive", "unreceive"]);
  });

  it("menolak tautan ke PBF, obat, atau jumlah yang tidak sesuai surat", async () => {
    const [item] = (await ordered()).items;
    const other = await classified("REGULAR");
    const send = async (lines: Line[], input?: Record<string, unknown>) => (await invoice(lines, input)).status;
    expect(await send([{ item, quantity: 1 }], { supplierId: (await createSupplier()).id })).toBe(422);
    expect(await send([{ item, quantity: 1 }], { supplierId: null })).toBe(422);
    expect(await send([{ item, quantity: 1, medicineId: other.id }])).toBe(422);
    expect(await send([{ item: { id: randomUUID() }, quantity: 1 }])).toBe(404);
    expect(await send([{ item, quantity: 1_001 }])).toBe(409);
    // Dijumlahkan dalam satuan dasar walau ditulis di dua baris dengan satuan berbeda.
    expect(await send([{ item, quantity: 9, unitId: boxId }, { item, quantity: 101 }])).toBe(409);
    expect(await send([{ item, quantity: 9, unitId: boxId }, { item, quantity: 100 }])).toBe(201);
    // Setiap baris harus berasal dari surat, dan semuanya dari surat yang sama.
    expect(await send([{ item, quantity: 10, unitId: boxId }, { item: null, quantity: 5 }])).toBe(422);
    expect(await send([{ item, quantity: 1 }, { item: (await ordered()).items[0], quantity: 1 }])).toBe(422);
    expect(await send([{ item: (await approved()).items[0], quantity: 1 }])).toBe(409);
  });

  it("tidak menerima barang yang sama dua kali dari faktur ganda, permintaan berulang, atau dua perangkat", async () => {
    const order = await ordered();
    const [item] = order.items;
    const [first, second] = [ok(await invoice([{ item, quantity: 7, unitId: boxId }])), ok(await invoice([{ item, quantity: 7, unitId: boxId }]))];
    const key = randomUUID();
    const replies = await Promise.all([post(first, key), post(first, key), post(first), post(second)]);
    const posted = replies.filter((reply) => reply.body.ok).map((reply) => reply.body.data.id);
    expect(new Set(posted).size).toBe(1);
    expect(replies.every((reply) => reply.body.ok || reply.status === 409)).toBe(true);
    const loser = posted[0] === first.id ? second : first;
    expect((await post(loser)).body.error).toContain("tinggal 300");
    expect(await stockOf(pharmacist, medicine.id)).toBe(700);
    expect(await batchesOf(pharmacist, medicine.id)).toHaveLength(1);
    expect(await read(order.id)).toMatchObject({ status: "PARTIALLY_RECEIVED", items: [{ received_base_qty: 700 }] });
  });

  it("menautkan faktur yang sudah diposting tanpa menambah stok", async () => {
    const [order, another, original] = [await ordered(), await ordered(), await ordered()];
    const plain = ok(await post(ok(await invoice([{ item: original.items[0], quantity: 5, unitId: boxId }]))));
    const before = await movements();
    const link = (purchaseOrderItemId: string | null, version: number, session = pharmacist) =>
      session.post(`/purchase-invoices/${plain.id}/order-links`, {
        expectedVersion: version,
        links: [{ invoiceItemId: plain.items[0].id, purchaseOrderItemId }],
      });
    const linked = ok(await link(order.items[0].id, plain.version));
    expect(linked.items[0].purchase_order_no).toBe(order.order_no);
    expect(await read(order.id)).toMatchObject({ status: "PARTIALLY_RECEIVED", items: [{ received_base_qty: 500 }] });
    expect((await link(another.items[0].id, plain.version)).body.code).toBe("VERSION_CONFLICT");
    const moved = ok(await link(another.items[0].id, linked.version));
    expect(await read(order.id)).toMatchObject({ status: "ORDERED", items: [{ received_base_qty: 0 }] });
    expect(await read(another.id)).toMatchObject({ status: "PARTIALLY_RECEIVED", items: [{ received_base_qty: 500 }] });
    ok(await link(null, moved.version));
    expect(await read(another.id)).toMatchObject({ status: "ORDERED", items: [{ received_base_qty: 0 }] });
    expect(await movements()).toEqual(before);
    expect(await stockOf(pharmacist, medicine.id)).toBe(500);
  });

  it("menolak menautkan faktur yang dibatalkan atau baris yang bukan miliknya", async () => {
    const order = await ordered();
    const draft = ok(await invoice([{ item: (await ordered()).items[0], quantity: 1 }]));
    const link = (invoiceItemId: string) =>
      pharmacist.post(`/purchase-invoices/${draft.id}/order-links`, {
        expectedVersion: draft.version,
        links: [{ invoiceItemId, purchaseOrderItemId: order.items[0].id }],
      });
    expect((await link(randomUUID())).status).toBe(404);
    ok(await pharmacist.post(`/purchase-invoices/${draft.id}/void`, { reason: "Faktur salah tulis" }));
    expect((await link(draft.items[0].id)).body.code).toBe("ALREADY_VOIDED");
  });

  it("mempertahankan tautan saat draf faktur diubah, dan menolak melepasnya", async () => {
    const order = await ordered();
    const draft = ok(await invoice([{ item: order.items[0], quantity: 1, unitId: boxId }]));
    const save = (version: number, item: Line["item"]) =>
      pharmacist.patch(`/purchase-invoices/${draft.id}`, { ...invoiceBody([{ item, quantity: 2, unitId: boxId }]), expectedVersion: version });
    const kept = ok(await save(draft.version, order.items[0]));
    expect(kept.items[0]).toMatchObject({ purchase_order_item_id: order.items[0].id, base_qty: 200 });
    expect((await save(kept.version, null)).status).toBe(422);
    ok(await pharmacist.post(`/purchase-invoices/${draft.id}/void`, { reason: "Faktur salah tulis" }));
    expect(ok(await act(order, "cancel", "PBF menolak pesanan")).status).toBe("CANCELLED");
  });
});

describe("PDF", () => {
  it.each(TYPES)("membuat contoh dan surat %s", async (type) => {
    const sample = await pharmacist.get(`/purchase-order-templates/${type}/pdf`);
    expect(sample.raw.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pagesOf(sample)).toBe(1);
    const template = ok(await pharmacist.get(`/purchase-order-templates/${type}`));
    expect(template).toMatchObject({ watermark: "SAMPLE", orientation: type === "REGULAR" ? "portrait" : "landscape" });
    const box = sample.raw.toString("latin1").match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/)!;
    expect(Number(box[1]) > Number(box[2])).toBe(type !== "REGULAR");

    medicine = await classified(type);
    const order = await create({ orderType: type });
    const pdf = await pharmacist.get(`/purchase-orders/${order.id}/letter-pdf`);
    expect(pdf.headers["content-disposition"]).toBe(`attachment; filename="surat-pesanan-${type.toLowerCase()}-${order.order_no}.pdf"`);
  });

  it("memuat 80 baris bernama panjang di beberapa halaman", async () => {
    const longName = "Obat Uji dengan Nama Dagang yang Sangat Panjang untuk Memeriksa Pemenggalan Baris di Dalam Kolom";
    const items = [];
    for (let index = 0; index < 80; index += 1) {
      const { id } = await classified("PSYCHOTROPIC", { name: `${longName} ${index}`, genericName: "Zat Uji dengan Nama Kimia yang Panjang" });
      items.push({ medicineId: id, unitId: boxId, quantity: index + 1, notes: index % 7 ? null : "Kirim bertahap" });
    }
    const order = await create({ orderType: "PSYCHOTROPIC", items });
    const letter = ok(await pharmacist.get(`/purchase-orders/${order.id}/letter`));
    expect(letter.rows).toHaveLength(80);
    expect(letter.rows[11][5].text).toBe("12 (dua belas)");
    expect(pagesOf(await pharmacist.get(`/purchase-orders/${order.id}/letter-pdf`))).toBeGreaterThan(4);
  });
});
