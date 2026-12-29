import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, LONG_SESSION, type Session, type TestApp } from "../helpers/app.js";
import {
  createPatient,
  createPrescription,
  linkedDoctor,
  ok,
  stockedMedicine,
  stockOf,
} from "../helpers/fixtures.js";

let t: TestApp;
let admin: Session;
let pharmacist: Session;
let cashier: Session;
let doctor: { session: Session; id: string; name: string };
let patient: { id: string; name: string };
let a: { id: string; name: string };
let b: { id: string; name: string };

const NOON = "2026-06-15T05:00:00Z";
const FEE = 50_000;
const REASON = { reason: "Obat batal diambil" };

beforeAll(async () => {
  t = await createTestApp(LONG_SESSION);
  t.setNow(NOON);
  [admin, pharmacist, cashier] = [await t.as("ADMIN"), await t.as("PHARMACIST"), await t.as("CASHIER")];
  doctor = await linkedDoctor(t, admin);
  ok(await admin.patch("/settings/consultation-fee", { amount: FEE }));
});
afterAll(() => t.close());
beforeEach(async () => {
  t.setNow(NOON);
  patient = await createPatient(pharmacist);
  [a, b] = [
    await stockedMedicine(pharmacist, 100, { cost: 1_000, price: 1_500 }),
    await stockedMedicine(pharmacist, 100, { cost: 4_000, price: 5_000 }),
  ];
});

/** Resep dua obat: 10 A dan 4 B. */
const prescribe = (extra: Record<string, unknown> = {}) =>
  createPrescription(doctor.session, {
    patientId: patient.id,
    items: [
      { medicineId: a.id, quantityPrescribed: 10, dosageInstruction: "3 x 1" },
      { medicineId: b.id, quantityPrescribed: 4, dosageInstruction: "1 x 1 malam" },
    ],
    ...extra,
  });
type Rx = { id: string; version: number; items: { id: string }[] };
const request = (rx: Rx, quantities: (number | string)[], extra: Record<string, unknown> = {}) => ({
  expectedVersion: rx.version,
  items: quantities.flatMap((quantity, i) => (quantity ? [{ prescriptionItemId: rx.items[i]!.id, quantity }] : [])),
  payments: [{ method: "CASH", amount: 1_000_000 }],
  ...extra,
});
const give = (rx: Rx, quantities: (number | string)[], session = cashier, key?: string) =>
  session.submit(`/prescriptions/${rx.id}/dispense`, request(rx, quantities), key);
const read = async (rx: { id: string }) => ok(await pharmacist.get(`/prescriptions/${rx.id}`));

describe("penyerahan resep", () => {
  it("menyerahkan sebagian lalu sisanya, dan menagih konsultasi sekali saja", async () => {
    const rx = await prescribe();
    const first = ok(await give(rx, [6, 0]));
    expect(first.sale).toMatchObject({
      sale_type: "PRESCRIPTION",
      prescription_no: rx.prescription_no,
      patient_name: patient.name,
      subtotal: 9_000,
      consultation_fee: FEE,
      grand_total: 59_000,
      change_amount: 941_000,
    });
    expect(first).toMatchObject({ event_no: 1, prescription: { status: "PARTIALLY_DISPENSED", version: 2 } });
    expect(await read(rx)).toMatchObject({
      status: "PARTIALLY_DISPENSED",
      consultation_fee_status: "BILLED",
      items: [
        { quantity_dispensed: 6, quantity_remaining: 4 },
        { quantity_dispensed: 0, quantity_remaining: 4 },
      ],
    });

    // Satu item habis belum berarti resep selesai.
    const second = ok(await give({ ...rx, version: 2 }, [4, 0]));
    expect(second.sale).toMatchObject({ consultation_fee: 0, grand_total: 6_000 });
    expect(second.prescription.status).toBe("PARTIALLY_DISPENSED");
    const third = ok(await give({ ...rx, version: 3 }, [0, 4]));
    expect(third.sale.consultation_fee).toBe(0);
    expect(third).toMatchObject({ event_no: 3, prescription: { status: "COMPLETED" } });
    expect([await stockOf(pharmacist, a.id), await stockOf(pharmacist, b.id)]).toEqual([90, 96]);

    const { rows } = await t.owner.query(
      "select count(*)::int as billed from dispensing_events where prescription_id = $1 and consultation_fee_billed",
      [rx.id],
    );
    expect(rows[0].billed).toBe(1);
    expect((await give({ ...rx, version: 4 }, [1, 0])).body.code).toBe("PRESCRIPTION_LOCKED");
  });

  it("menolak seluruh penyerahan bila satu item melebihi sisa atau stoknya kurang", async () => {
    const rx = await prescribe();
    expect((await give(rx, [10, 5])).body).toMatchObject({ code: "LIMIT_EXCEEDED", error: /Sisa 4 Tab, diminta 5 Tab/ });
    const scarce = await stockedMedicine(pharmacist, 1);
    const short = await createPrescription(doctor.session, {
      patientId: patient.id,
      items: [{ medicineId: a.id, quantityPrescribed: 1 }, { medicineId: scarce.id, quantityPrescribed: 2 }],
    });
    expect((await give(short, [1, 2])).body.code).toBe("INSUFFICIENT_STOCK");
    expect(await stockOf(pharmacist, a.id)).toBe(100);
    for (const untouched of [rx, short]) {
      expect(await read(untouched)).toMatchObject({ status: "ACTIVE", version: 1, consultation_fee_status: "UNBILLED" });
    }
  });

  it("memeriksa versi, status, masa berlaku, dan item manual", async () => {
    const rx = await prescribe();
    expect((await give({ ...rx, version: 9 }, [1, 0])).body.code).toBe("VERSION_CONFLICT");
    const twice = request(rx, [1, 0]);
    twice.items.push(twice.items[0]!);
    expect((await cashier.submit(`/prescriptions/${rx.id}/dispense`, twice)).status).toBe(422);
    expect((await give(await prescribe({ status: "DRAFT" }), [1, 0])).body.code).toBe("PRESCRIPTION_LOCKED");

    const dated = await prescribe({ validUntil: "2026-06-15" });
    t.setNow("2026-06-15T17:00:00Z");
    expect((await give(dated, [1, 0])).body).toMatchObject({ code: "PRESCRIPTION_LOCKED", details: { status: "EXPIRED" } });
    t.setNow(NOON);
    expect((await give(dated, [1, 0])).status).toBe(201);

    const manual = await createPrescription(doctor.session, {
      patientId: patient.id,
      items: [{ medicineName: "Obat manual", unit: "Tab", quantityPrescribed: 5 }],
    });
    expect((await give(manual, [1])).body).toMatchObject({ code: "CONFLICT", error: /belum dihubungkan/ });
    const linked = ok(
      await pharmacist.post(`/prescriptions/${manual.id}/items/${manual.items[0].id}/link-medicine`, {
        expectedVersion: 1,
        medicineId: a.id,
      }),
    );
    expect(ok(await give(linked, [5])).prescription.status).toBe("COMPLETED");
    expect((await doctor.session.submit(`/prescriptions/${rx.id}/dispense`, request(rx, [1, 0]))).status).toBe(403);
  });

  it("menghormati pembebasan biaya konsultasi dan tarif khusus resep", async () => {
    const waived = await prescribe();
    ok(await admin.patch(`/prescriptions/${waived.id}/consultation-fee`, { expectedVersion: 1, waive: true, reason: "Pasien tidak mampu" }));
    const free = ok(await give({ ...waived, version: 2 }, [1, 0]));
    expect(free.sale).toMatchObject({ consultation_fee: 0, grand_total: 1_500 });
    expect((await read(waived)).consultation_fee_status).toBe("WAIVED");

    const special = await prescribe();
    ok(await admin.patch(`/prescriptions/${special.id}/consultation-fee`, { expectedVersion: 1, amount: 20_000, reason: "Tarif keluarga" }));
    expect(ok(await give({ ...special, version: 2 }, [1, 0])).sale.consultation_fee).toBe(20_000);
    const late = { expectedVersion: 3, amount: 0, reason: "Terlambat" };
    expect((await admin.patch(`/prescriptions/${special.id}/consultation-fee`, late)).body.code).toBe("CONFLICT");
  });

  it("mengusulkan jumlah dan tagihan tanpa mengubah apa pun", async () => {
    const scarce = await stockedMedicine(pharmacist, 3);
    const rx = await createPrescription(doctor.session, {
      patientId: patient.id,
      items: [
        { medicineId: a.id, quantityPrescribed: 10 },
        { medicineId: scarce.id, quantityPrescribed: 5 },
        { medicineName: "Manual", unit: "Tab", quantityPrescribed: 1 },
      ],
    });
    const quote = ok(await cashier.post(`/prescriptions/${rx.id}/dispense-quote`, {}));
    expect(quote).toMatchObject({ version: 1, consultation_fee: FEE, subtotal: 19_500, grand_total: 69_500, can_checkout: true });
    expect(quote.items.map((item: any) => [item.prescription_item_id, item.qty])).toEqual([
      [rx.items[0].id, 10],
      [rx.items[1].id, 3],
    ]);
    expect(await read(rx)).toMatchObject({ status: "ACTIVE", version: 1 });
    const sold = ok(
      await cashier.submit(`/prescriptions/${rx.id}/dispense`, request(rx, [10, 3], { expectedTotal: quote.grand_total })),
    );
    expect(sold.sale.grand_total).toBe(quote.grand_total);
  });
});

describe("balapan penyerahan", () => {
  it("menyerahkan 5 sisa terakhir kepada tepat satu dari dua petugas (SDD §16.4)", async () => {
    const rx = await createPrescription(doctor.session, { patientId: patient.id, items: [{ medicineId: a.id, quantityPrescribed: 5 }] });
    const replies = await Promise.all([give(rx, [5]), give(rx, [5], pharmacist)]);
    expect(replies.map((reply) => reply.status).sort()).toEqual([201, 409]);
    expect(await read(rx)).toMatchObject({ status: "COMPLETED", items: [{ quantity_remaining: 0 }] });
    expect(ok(await cashier.get(`/dispensing-events?prescriptionId=${rx.id}`))).toHaveLength(1);
    expect(await stockOf(pharmacist, a.id)).toBe(95);
  });

  it("mencatat kiriman ulang jaringan sebagai satu penyerahan", async () => {
    const rx = await prescribe();
    const key = randomUUID();
    const replies = (await Promise.all([1, 2, 3].map(() => give(rx, [2, 0], cashier, key)))).map(ok);
    expect(new Set(replies.map((reply) => reply.dispensing_event_id)).size).toBe(1);
    expect(new Set(replies.map((reply) => reply.sale.receipt_no)).size).toBe(1);
    expect((await read(rx)).items[0].quantity_remaining).toBe(8);
    expect(await stockOf(pharmacist, a.id)).toBe(98);
    expect((await give(rx, [3, 0], cashier, key)).body.code).toBe("IDEMPOTENCY_CONFLICT");
  });

  it("tetap menagih konsultasi sekali saat banyak perangkat menyerahkan bersamaan", async () => {
    const rx = await prescribe();
    const attempt = async () => {
      for (;;) {
        const { version } = await read(rx);
        const reply = await give({ ...rx, version }, [1, 0]);
        if (reply.status === 201) return reply.body.data.sale.consultation_fee as number;
        expect(reply.body.code).toBe("VERSION_CONFLICT");
      }
    };
    const fees = await Promise.all([1, 2, 3, 4, 5].map(attempt));
    expect(fees.filter((fee) => fee === FEE)).toHaveLength(1);
    expect(fees.filter((fee) => fee === 0)).toHaveLength(4);
    expect((await read(rx)).items[0].quantity_remaining).toBe(5);
  });
});

describe("void penyerahan", () => {
  it("mengembalikan stok, sisa resep, status, dan biaya konsultasi; penyerahan berikutnya menagih lagi", async () => {
    const rx = await prescribe();
    const first = ok(await give(rx, [10, 4]));
    expect(first.prescription.status).toBe("COMPLETED");
    expect((await pharmacist.submit(`/sales/${first.sale.id}/void`, REASON)).status).toBe(403);
    ok(await admin.submit(`/sales/${first.sale.id}/void`, REASON));

    const restored = await read(rx);
    expect(restored).toMatchObject({
      status: "ACTIVE",
      version: 3,
      consultation_fee_status: "REVERSED",
      items: [{ quantity_remaining: 10 }, { quantity_remaining: 4 }],
    });
    expect([await stockOf(pharmacist, a.id), await stockOf(pharmacist, b.id)]).toEqual([100, 100]);
    expect(ok(await cashier.get(`/dispensing-events?prescriptionId=${rx.id}`))).toMatchObject([
      { status: "VOIDED", void_reason: REASON.reason, items: [{ qty_dispensed: 10 }, { qty_dispensed: 4 }] },
    ]);
    expect((await admin.submit(`/sales/${first.sale.id}/void`, REASON)).body.code).toBe("ALREADY_VOIDED");

    const again = ok(await give(restored, [1, 0]));
    expect(again).toMatchObject({ event_no: 2, sale: { consultation_fee: FEE } });
    expect((await read(rx)).consultation_fee_status).toBe("BILLED");
  });

  it("tidak mengutak-atik biaya konsultasi saat yang dibatalkan bukan penyerahan penagihnya", async () => {
    const rx = await prescribe();
    ok(await give(rx, [5, 0]));
    const second = ok(await give({ ...rx, version: 2 }, [5, 4]));
    ok(await admin.submit(`/sales/${second.sale.id}/void`, REASON));
    expect(await read(rx)).toMatchObject({
      status: "PARTIALLY_DISPENSED",
      consultation_fee_status: "BILLED",
      items: [{ quantity_remaining: 5 }, { quantity_remaining: 4 }],
    });
    expect(ok(await give({ ...rx, version: 4 }, [5, 0])).sale.consultation_fee).toBe(0);
  });

  it("membutuhkan izin void penjualan dan void penyerahan sekaligus", async () => {
    const { permissions } = ok(await admin.get("/roles")).find((role: any) => role.code === "PHARMACIST");
    ok(await admin.put("/roles/PHARMACIST/permissions", { permissions: [...permissions, "sales.void"] }));
    const dispensed = ok(await give(await prescribe(), [1, 0]));
    expect((await pharmacist.submit(`/sales/${dispensed.sale.id}/void`, REASON)).status).toBe(403);
    ok(await admin.put("/roles/PHARMACIST/permissions", { permissions: [...permissions, "sales.void", "dispensing.void"] }));
    expect((await pharmacist.submit(`/sales/${dispensed.sale.id}/void`, REASON)).status).toBe(200);
    ok(await admin.put("/roles/PHARMACIST/permissions", { permissions }));
  });

  it("tidak membuka kembali resep yang sudah diarsipkan", async () => {
    const rx = await prescribe();
    const sale = ok(await give(rx, [1, 0])).sale;
    ok(await pharmacist.post(`/prescriptions/${rx.id}/archive`));
    ok(await admin.submit(`/sales/${sale.id}/void`, REASON));
    expect(await read(rx)).toMatchObject({ status: "ARCHIVED", items: [{ quantity_remaining: 10 }, {}] });
  });

  it("menyelesaikan void dan penyerahan yang berebut resep yang sama tanpa macet", async () => {
    const rx = await prescribe();
    const first = ok(await give(rx, [5, 0]));
    const [voided, dispensed] = await Promise.all([
      admin.submit(`/sales/${first.sale.id}/void`, REASON),
      give({ ...rx, version: 2 }, [5, 0]),
    ]);
    expect(voided.status).toBe(200);
    expect([201, 409]).toContain(dispensed.status);
    const remaining = (await read(rx)).items[0].quantity_remaining;
    expect(remaining).toBe(dispensed.status === 201 ? 5 : 10);
    expect(await stockOf(pharmacist, a.id)).toBe(90 + remaining);
  });
});

describe("perubahan resep setelah penyerahan", () => {
  it("melindungi obat yang sudah keluar dan mewajibkan alasan", async () => {
    const rx = await prescribe();
    ok(await give(rx, [6, 0]));
    const [first, second] = rx.items;
    const edit = (items: unknown[] | undefined, extra: Record<string, unknown> = {}) =>
      doctor.session.patch(`/prescriptions/${rx.id}`, { expectedVersion: 2, reason: "Dosis disesuaikan", items, ...extra });
    const keepB = { id: second.id, medicineId: b.id, quantityPrescribed: 4 };

    expect((await edit(undefined, { reason: "", notes: "x" })).body.details.fields).toHaveProperty("reason");
    expect((await edit([keepB])).body.error).toMatch(/tidak bisa dihapus/);
    expect((await edit([{ id: first.id, medicineId: b.id, quantityPrescribed: 10 }, keepB])).body.error).toMatch(/tidak bisa diganti/);
    expect((await edit([{ id: first.id, medicineId: a.id, quantityPrescribed: 5 }, keepB])).body.error).toMatch(/sudah diserahkan \(6 Tab\)/);
    const stranger = await createPatient(pharmacist);
    expect((await edit(undefined, { patientId: stranger.id })).body.error).toMatch(/Pasien tidak bisa diganti/);
    expect((await doctor.session.post(`/prescriptions/${rx.id}/cancel`, REASON)).body.code).toBe("CONFLICT");

    // Dikurangi tepat ke jumlah yang sudah keluar dan item lain dicabut: resep menjadi selesai.
    const amended = ok(await edit([{ id: first.id, medicineId: a.id, quantityPrescribed: 6 }]));
    expect(amended).toMatchObject({ status: "COMPLETED", version: 3 });
    const [log] = ok(await admin.get(`/audit-logs?action=prescription.update&entityId=${rx.id}`));
    expect(log.reason).toBe("Dosis disesuaikan");
    expect(log.before.items).toHaveLength(2);
  });
});

describe("dokumen", () => {
  it("mencetak ulang salinan resep sesuai keadaan saat penyerahannya, dengan tanda void", async () => {
    const rx = await prescribe();
    const first = ok(await give(rx, [6, 0]));
    const path = `/dispensing-events/${first.dispensing_event_id}/apograph-data`;
    const original = ok(await cashier.get(path));
    expect(original).toMatchObject({
      prescription_no: rx.prescription_no,
      event_no: 1,
      is_voided: false,
      doctor: { name: doctor.name },
      patient: { name: patient.name },
      items: [
        { medicine_name: a.name, dosage_instruction: "3 x 1", quantity_prescribed: 10, quantity_dispensed_now: 6, quantity_dispensed_total: 6, quantity_remaining: 4 },
        { medicine_name: b.name, quantity_dispensed_now: 0, quantity_dispensed_total: 0, quantity_remaining: 4 },
      ],
    });
    const second = ok(await give({ ...rx, version: 2 }, [2, 4]));
    expect(ok(await cashier.get(path)).items).toEqual(original.items);
    const latest = ok(await cashier.get(`/dispensing-events/${second.dispensing_event_id}/apograph-data`));
    expect(latest.items).toMatchObject([
      { quantity_dispensed_now: 2, quantity_dispensed_total: 8, quantity_remaining: 2 },
      { quantity_dispensed_now: 4, quantity_dispensed_total: 4, quantity_remaining: 0 },
    ]);
    ok(await admin.submit(`/sales/${second.sale.id}/void`, REASON));
    const voided = ok(await cashier.get(`/dispensing-events/${second.dispensing_event_id}/apograph-data`));
    expect(voided).toMatchObject({ is_voided: true, void_reason: REASON.reason, items: [{ quantity_dispensed_now: 2 }, {}] });
    expect(JSON.stringify([original, latest, voided])).not.toMatch(/cost|profit|margin|markup|price|nik/);
  });

  it("menyaring riwayat penyerahan menurut pasien, tanggal WIB, dan status", async () => {
    const rx = await prescribe();
    ok(await give(rx, [1, 0]));
    t.setNow("2026-06-15T17:30:00Z");
    ok(await give({ ...rx, version: 2 }, [1, 0]));
    const events = async (filter: string) =>
      ok(await cashier.get(`/dispensing-events?patientId=${patient.id}&${filter}`)).map((event: any) => event.event_no);
    expect(await events("")).toEqual([2, 1]);
    expect(await events("dateFrom=2026-06-15&dateTo=2026-06-15")).toEqual([1]);
    expect(await events("dateFrom=2026-06-16")).toEqual([2]);
    expect(await events("status=VOIDED")).toEqual([]);
    expect((await doctor.session.get("/dispensing-events")).status).toBe(403);
  });
});

it("menjaga kuota resep, ledger, dan batch tetap cocok setelah semua skenario", async () => {
  expect(ok(await pharmacist.get("/inventory/reconciliation")).is_balanced).toBe(true);
  const { rows } = await t.owner.query(`
    select pi.id from prescription_items pi
    left join dispensing_event_items i on i.prescription_item_id = pi.id
    left join dispensing_events de on de.id = i.dispensing_event_id and de.status = 'COMPLETED'
    group by pi.id
    having pi.quantity_dispensed <> coalesce(sum(i.qty_dispensed) filter (where de.id is not null), 0)`);
  expect(rows).toEqual([]);
});
