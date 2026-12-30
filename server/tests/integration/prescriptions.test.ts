import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, LONG_SESSION, type Session, type TestApp } from "../helpers/app.js";
import { createMedicine, createPatient, createPrescription, linkedDoctor, ok, unique } from "../helpers/fixtures.js";

let t: TestApp;
let admin: Session;
let pharmacist: Session;
let cashier: Session;
let doctor: { session: Session; id: string; name: string };
let other: typeof doctor;
let patient: { id: string; name: string; medical_record_no: string };
let medicine: { id: string; name: string };

const NOON = "2026-06-15T05:00:00Z";

beforeAll(async () => {
  t = await createTestApp(LONG_SESSION);
  t.setNow(NOON);
  [admin, pharmacist, cashier] = [await t.as("ADMIN"), await t.as("PHARMACIST"), await t.as("CASHIER")];
  [doctor, other] = [await linkedDoctor(t, admin), await linkedDoctor(t, admin)];
  medicine = await createMedicine(pharmacist);
});
afterAll(() => t.close());
beforeEach(async () => {
  t.setNow(NOON);
  patient = await createPatient(pharmacist);
});

const simple = (extra: Record<string, unknown> = {}) => ({
  patientId: patient.id,
  items: [{ medicineId: medicine.id, quantityPrescribed: 10, dosageInstruction: "3 x 1 sesudah makan" }],
  ...extra,
});
const monthly = (periodStart: string, periodEnd: string, extra: Record<string, unknown> = {}) =>
  simple({ repeatSchedule: "MONTHLY", periodStart, periodEnd, ...extra });

describe("pembuatan resep", () => {
  it("menyimpan tanggal mundur dari dokter dan waktu pencatatan dari server", async () => {
    const created = await createPrescription(doctor.session, simple({ prescriptionDate: "2026-05-20", notes: "Kontrol 2 minggu" }));
    expect(created.prescription_no).toMatch(/^RX-260615-\d{5}$/);
    expect(created).toMatchObject({
      medical_record_no: patient.medical_record_no,
      doctor_id: doctor.id,
      prescription_date: "2026-05-20",
      status: "ACTIVE",
      version: 1,
      notes: "Kontrol 2 minggu",
    });
    expect(created.recorded_at.slice(0, 19)).toBe("2026-06-15T05:00:00");
    expect(created.items).toMatchObject([
      { medicine_name: medicine.name, unit: "Tab", quantity_prescribed: 10, quantity_dispensed: 0, quantity_remaining: 10 },
    ]);
    const change = { expectedVersion: 1, prescriptionDate: "2026-05-21", recordedAt: "2020-01-01T00:00:00Z" };
    expect((await doctor.session.patch(`/prescriptions/${created.id}`, change)).status).toBe(422);
    expect((await doctor.session.post("/prescriptions", simple({ prescriptionDate: "2026-06-16" }))).status).toBe(422);
  });

  it("memakai tanggal hari ini WIB bila tidak diisi", async () => {
    t.setNow("2026-06-15T18:00:00Z");
    expect((await createPrescription(doctor.session, simple())).prescription_date).toBe("2026-06-16");
  });

  it("menyalin tarif konsultasi saat dibuat; perubahan tarif tidak mengubah resep lama", async () => {
    ok(await admin.patch("/settings/consultation-fee", { amount: 50_000 }));
    const before = await createPrescription(doctor.session, simple());
    ok(await admin.patch("/settings/consultation-fee", { amount: 75_000 }));
    const after = await createPrescription(doctor.session, simple());
    expect(before).toMatchObject({ consultation_fee: 50_000, consultation_fee_status: "UNBILLED" });
    expect(after.consultation_fee).toBe(75_000);
    expect(ok(await doctor.session.get(`/prescriptions/${before.id}`)).consultation_fee).toBe(50_000);
  });

  it("mewajibkan petugas apotek memilih dokter dan menolak pasien atau dokter nonaktif", async () => {
    expect((await pharmacist.post("/prescriptions", simple())).body.details.fields).toHaveProperty("doctorId");
    expect((await createPrescription(pharmacist, simple({ doctorId: doctor.id }))).doctor_name).toBe(doctor.name);

    const retired = await linkedDoctor(t, admin);
    ok(await admin.patch(`/doctors/${retired.id}`, { isActive: false }));
    expect((await pharmacist.post("/prescriptions", simple({ doctorId: retired.id }))).body.code).toBe("CONFLICT");
    ok(await pharmacist.post(`/patients/${patient.id}/archive`));
    expect((await doctor.session.post("/prescriptions", simple())).body.code).toBe("CONFLICT");
  });

  it("menolak isi yang tidak lengkap", async () => {
    const bad = async (item: Record<string, unknown>) =>
      (await doctor.session.post("/prescriptions", simple({ items: [item] }))).status;
    expect(await bad({ medicineId: medicine.id, quantityPrescribed: 0 })).toBe(422);
    expect(await bad({ medicineId: medicine.id, quantityPrescribed: 1.5 })).toBe(422);
    expect(await bad({ medicineName: "Obat Manual", quantityPrescribed: 1 })).toBe(422);
    expect((await doctor.session.post("/prescriptions", simple({ items: [] }))).status).toBe(422);
  });
});

describe("lingkup akses", () => {
  it("mengurung dokter pada resepnya sendiri di setiap jalur", async () => {
    const mine = await createPrescription(doctor.session, monthly("2026-06-01", "2026-06-30"));
    const path = `/prescriptions/${mine.id}`;
    const intruder = other.session;
    for (const url of [path, `${path}/print-data`, `${path}/continuation-suggestions`]) {
      expect((await intruder.get(url)).status, url).toBe(404);
    }
    expect((await intruder.patch(path, { expectedVersion: 1, notes: "x" })).status).toBe(404);
    expect((await intruder.post(`${path}/cancel`, { reason: "Bukan punya saya" })).status).toBe(404);
    expect(ok(await intruder.get(`/prescriptions?patientId=${patient.id}`))).toHaveLength(0);
    expect(ok(await intruder.get(`/prescriptions?doctorId=${doctor.id}`))).toHaveLength(0);
    expect(ok(await intruder.get(`/patients/${patient.id}/prescriptions`))).toHaveLength(0);
    expect((await intruder.post("/prescriptions", simple({ doctorId: doctor.id }))).status).toBe(403);
    const continued = monthly("2026-07-01", "2026-07-31", { parentPrescriptionId: mine.id });
    expect((await intruder.post("/prescriptions", continued)).status).toBe(404);
    expect(ok(await doctor.session.get(path)).version).toBe(1);
    expect(ok(await doctor.session.get(`/patients/${patient.id}/prescriptions`))).toHaveLength(1);
  });

  it("menghitung resep pasien sebatas yang boleh dilihat", async () => {
    await createPrescription(doctor.session, simple());
    await createPrescription(doctor.session, simple());
    await createPrescription(other.session, simple());
    const countFor = async (session: Session) =>
      ok(await session.get(`/patients?search=${patient.medical_record_no}`))[0].prescription_count;
    expect(await Promise.all([pharmacist, doctor.session, other.session, cashier].map(countFor))).toEqual([3, 2, 1, null]);
  });

  it("memberi tahu akun dokter yang belum terhubung ke profil", async () => {
    const unlinked = await t.as("DOCTOR");
    expect(await unlinked.get("/prescriptions")).toMatchObject({ status: 409, body: { error: /belum terhubung/ } });
    expect((await unlinked.post("/prescriptions", simple())).status).toBe(409);
  });

  it("memperlihatkan ke kasir hanya resep yang siap diserahkan, tanpa catatan dokter", async () => {
    const make = (extra: Record<string, unknown>) => createPrescription(doctor.session, simple({ notes: "Rahasia medis", ...extra }));
    const [active, draft, cancelled, expired] = [
      await make({}),
      await make({ status: "DRAFT" }),
      await make({}),
      await make({ prescriptionDate: "2026-06-01", validUntil: "2026-06-14" }),
    ];
    ok(await doctor.session.post(`/prescriptions/${cancelled.id}/cancel`, { reason: "Salah pasien" }));

    const seen = ok(await cashier.get(`/prescriptions?patientId=${patient.id}`));
    expect(seen.map((row: any) => row.id)).toEqual([active.id]);
    expect(JSON.stringify(seen)).not.toMatch(/Rahasia medis|"notes"/);
    for (const hidden of [draft, cancelled, expired]) {
      expect((await cashier.get(`/prescriptions/${hidden.id}`)).status).toBe(404);
    }
    expect((await cashier.get(`/prescriptions/${active.id}/print-data`)).status).toBe(403);
  });
});

describe("masa berlaku", () => {
  it("menghitung kedaluwarsa menurut hari WIB dan terbuka lagi bila masa berlakunya diperpanjang", async () => {
    const rx = await createPrescription(doctor.session, simple({ validUntil: "2026-06-20" }));
    const status = async (filter = "") =>
      ok(await doctor.session.get(`/prescriptions?patientId=${patient.id}${filter}`)).map((row: any) => row.status);
    t.setNow("2026-06-20T16:59:50Z");
    expect(await status("&status=OPEN")).toEqual(["ACTIVE"]);
    t.setNow("2026-06-20T17:00:00Z");
    expect(await status()).toEqual(["EXPIRED"]);
    expect(await status("&status=OPEN")).toEqual([]);
    expect(await status("&status=EXPIRED")).toEqual(["EXPIRED"]);
    const extended = ok(await doctor.session.patch(`/prescriptions/${rx.id}`, { expectedVersion: 1, validUntil: "2026-07-20" }));
    expect(extended.status).toBe("ACTIVE");
  });
});

describe("perubahan", () => {
  it("menambah, mengubah, dan mencabut item dengan versi baru dan jejak lengkap", async () => {
    const second = await createMedicine(pharmacist);
    const rx = await createPrescription(
      doctor.session,
      simple({ items: [{ medicineId: medicine.id, quantityPrescribed: 10 }, { medicineId: second.id, quantityPrescribed: 5 }] }),
    );
    const [first, dropped] = rx.items;
    const updated = ok(
      await doctor.session.patch(`/prescriptions/${rx.id}`, {
        expectedVersion: 1,
        items: [
          { id: first.id, medicineId: medicine.id, quantityPrescribed: 12, dosageInstruction: "1 x 1 malam" },
          { medicineName: "Salep racikan luar", unit: "Pot", quantityPrescribed: 1 },
        ],
      }),
    );
    expect(updated.version).toBe(2);
    expect(updated.items.map((item: any) => [item.medicine_name, item.quantity_prescribed])).toEqual([
      [medicine.name, 12],
      ["Salep racikan luar", 1],
    ]);
    const { rows } = await t.owner.query("select removed_at from prescription_items where id = $1", [dropped.id]);
    expect(rows[0].removed_at).not.toBeNull();

    const [log] = ok(await admin.get(`/audit-logs?action=prescription.update&entityId=${rx.id}`));
    expect(log.before.items).toHaveLength(2);
    expect(log.after.items[0].dosage_instruction).toBe("1 x 1 malam");
  });

  it("menerima satu dari dua perubahan yang berangkat dari versi yang sama", async () => {
    const rx = await createPrescription(doctor.session, simple());
    const replies = await Promise.all(
      ["Catatan A", "Catatan B"].map((notes) => doctor.session.patch(`/prescriptions/${rx.id}`, { expectedVersion: 1, notes })),
    );
    expect(replies.map((reply) => reply.status).sort()).toEqual([200, 409]);
    expect(replies.find((reply) => reply.status === 409)!.body.code).toBe("VERSION_CONFLICT");
  });

  it("menolak baris obat milik resep lain", async () => {
    const [a, b] = [await createPrescription(doctor.session, simple()), await createPrescription(doctor.session, simple())];
    const items = [{ id: b.items[0].id, medicineId: medicine.id, quantityPrescribed: 1 }];
    expect((await doctor.session.patch(`/prescriptions/${a.id}`, { expectedVersion: 1, items })).status).toBe(422);
  });

  it("mengesahkan draf dan mengunci resep yang dibatalkan", async () => {
    const draft = await createPrescription(doctor.session, simple({ status: "DRAFT" }));
    const kept = ok(await doctor.session.patch(`/prescriptions/${draft.id}`, { expectedVersion: 1, notes: "Tambah" }));
    expect(kept.status).toBe("DRAFT");
    const active = ok(await doctor.session.patch(`/prescriptions/${draft.id}`, { expectedVersion: 2, status: "ACTIVE" }));
    expect(active.status).toBe("ACTIVE");
    expect((await doctor.session.post(`/prescriptions/${draft.id}/cancel`, { reason: "no" })).status).toBe(422);
    const cancelled = ok(await doctor.session.post(`/prescriptions/${draft.id}/cancel`, { reason: "Pasien pindah" }));
    expect(cancelled).toMatchObject({ status: "CANCELLED", cancel_reason: "Pasien pindah" });
    const late = await doctor.session.patch(`/prescriptions/${draft.id}`, { expectedVersion: 4, notes: "x" });
    expect(late.body.code).toBe("PRESCRIPTION_LOCKED");
  });

  it("mengarsipkan dan mengembalikan resep hanya oleh petugas apotek", async () => {
    const rx = await createPrescription(doctor.session, simple());
    expect((await doctor.session.post(`/prescriptions/${rx.id}/archive`)).status).toBe(403);
    expect(ok(await pharmacist.post(`/prescriptions/${rx.id}/archive`)).status).toBe("ARCHIVED");
    expect((await pharmacist.post(`/prescriptions/${rx.id}/archive`)).status).toBe(409);
    expect((await doctor.session.patch(`/prescriptions/${rx.id}`, { expectedVersion: 2, notes: "x" })).status).toBe(409);
    expect(ok(await pharmacist.post(`/prescriptions/${rx.id}/restore`)).status).toBe("ACTIVE");
  });
});

describe("obat yang ditulis manual", () => {
  it("dihubungkan petugas apotek tanpa mengubah tulisan dokter, dan tanpa menebak konversi satuan", async () => {
    const rx = await createPrescription(
      doctor.session,
      simple({ items: [{ medicineName: "Obat tulisan tangan", unit: "Strip", quantityPrescribed: 2 }] }),
    );
    const [item] = rx.items;
    expect(item).toMatchObject({ medicine_id: null, catalog_name: null });
    const path = `/prescriptions/${rx.id}/items/${item.id}/link-medicine`;
    const body = { expectedVersion: 1, medicineId: medicine.id };
    expect((await doctor.session.post(path, body)).status).toBe(403);
    expect(await pharmacist.post(path, body)).toMatchObject({ status: 422, body: { error: /Dokter menulis 2 Strip/ } });
    const linked = ok(await pharmacist.post(path, { ...body, quantityPrescribed: 20 }));
    expect(linked.items[0]).toMatchObject({
      medicine_id: medicine.id,
      medicine_name: "Obat tulisan tangan",
      catalog_name: medicine.name,
      unit: "Tab",
      quantity_prescribed: 20,
    });
    expect((await pharmacist.post(path, { ...body, expectedVersion: 2, quantityPrescribed: 20 })).status).toBe(409);
  });
});

describe("jadwal bulanan", () => {
  it("menyimpan periode dan menolak periode lebih dari 31 hari", async () => {
    const rx = await createPrescription(doctor.session, monthly("2026-06-01", "2026-07-01"));
    expect(rx).toMatchObject({ repeat_schedule: "MONTHLY", period_start: "2026-06-01", period_end: "2026-07-01" });
    expect((await doctor.session.post("/prescriptions", monthly("2026-06-01", "2026-07-02"))).status).toBe(422);
    expect((await doctor.session.post("/prescriptions", simple({ repeatSchedule: "MONTHLY" }))).status).toBe(422);
  });

  it("hanya mengusulkan resep lanjutan; dokter yang membuatnya dan resep lama tertaut sebagai induk", async () => {
    const first = await createPrescription(doctor.session, monthly("2026-06-01", "2026-06-30"));
    const suggestion = ok(await doctor.session.get(`/prescriptions/${first.id}/continuation-suggestions`));
    expect(suggestion.next).toMatchObject({
      parent_prescription_id: first.id,
      period_start: "2026-07-01",
      period_end: "2026-07-31",
      already_continued: false,
      items: [{ medicine_id: medicine.id, quantity_prescribed: 10, dosage_instruction: "3 x 1 sesudah makan" }],
    });
    const total = async () => (await doctor.session.get(`/prescriptions?patientId=${patient.id}`)).body.meta.total;
    expect(await total()).toBe(1);

    const due = async () =>
      ok(await doctor.session.get(`/prescriptions?patientId=${patient.id}&needsContinuation=true&periodEndTo=2026-07-05`)).length;
    expect(await due()).toBe(1);
    const second = await createPrescription(doctor.session, monthly("2026-07-01", "2026-07-31", { parentPrescriptionId: first.id }));
    expect(second).toMatchObject({ parent_prescription_id: first.id, parent_prescription_no: first.prescription_no });
    expect(await due()).toBe(0);
    expect(ok(await doctor.session.get(`/prescriptions/${first.id}`)).has_continuation).toBe(true);
    const { history } = ok(await doctor.session.get(`/prescriptions/${second.id}/continuation-suggestions`));
    expect(history.map((row: any) => row.id)).toEqual([second.id, first.id]);
  });

  it("menolak induk yang bukan resep bulanan pasien itu", async () => {
    const once = await createPrescription(doctor.session, simple());
    const first = await createPrescription(doctor.session, monthly("2026-06-01", "2026-06-30"));
    const send = async (extra: Record<string, unknown>) =>
      (await doctor.session.post("/prescriptions", monthly("2026-07-01", "2026-07-31", extra))).status;
    expect(await send({ parentPrescriptionId: once.id })).toBe(422);
    expect(await send({ parentPrescriptionId: first.id, periodStart: "2026-06-01", periodEnd: "2026-06-30" })).toBe(422);
    const stranger = await createPatient(pharmacist);
    expect(await send({ parentPrescriptionId: first.id, patientId: stranger.id })).toBe(422);
    expect(await send({ parentPrescriptionId: first.id })).toBe(201);
  });
});

describe("riwayat aturan pakai", () => {
  it("menyimpan teks persis dan mendahulukan milik dokter sendiri, lalu yang paling sering dipakai", async () => {
    const tag = unique("uji").toLowerCase();
    const write = (who: typeof doctor, text: string) =>
      createPrescription(who.session, simple({ items: [{ medicineId: medicine.id, quantityPrescribed: 1, dosageInstruction: text }] }));
    await write(other, `Punya lain ${tag}`);
    await write(other, `Punya lain ${tag}`);
    await write(other, `Punya lain ${tag}`);
    await write(doctor, `Jarang ${tag}`);
    await write(doctor, `Sering ${tag}`);
    const rx = await write(doctor, `sering   ${tag.toUpperCase()}`);
    expect(rx.items[0].dosage_instruction).toBe(`sering   ${tag.toUpperCase()}`);

    const suggestions = ok(await doctor.session.get(`/dosage-instructions/suggestions?q=${encodeURIComponent(tag)}`));
    expect(suggestions).toEqual([
      { instruction_text: `sering   ${tag.toUpperCase()}`, is_own: true },
      { instruction_text: `Jarang ${tag}`, is_own: true },
      { instruction_text: `Punya lain ${tag}`, is_own: false },
    ]);
    const { rows } = await t.owner.query("select * from dosage_instruction_history limit 1");
    expect(Object.keys(rows[0]).some((column) => /patient|prescription/.test(column))).toBe(false);
    expect((await cashier.get("/dosage-instructions/suggestions?q=a")).status).toBe(403);
  });

  it("tidak saling mengunci saat banyak resep disimpan bersamaan", async () => {
    const texts = ["Pagi uji", "Siang uji", "Malam uji"];
    const items = (order: string[]) =>
      order.map((dosageInstruction) => ({ medicineId: medicine.id, quantityPrescribed: 1, dosageInstruction }));
    const replies = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        doctor.session.post("/prescriptions", simple({ items: items(i % 2 ? texts : texts.toReversed()) })),
      ),
    );
    expect(replies.map((reply) => reply.status)).toEqual(Array(10).fill(201));
    const { rows } = await t.owner.query(
      "select use_count from dosage_instruction_history where doctor_id = $1 and normalized_text like '% uji' and normalized_text ~ '^(pagi|siang|malam)'",
      [doctor.id],
    );
    expect(rows.map((row) => row.use_count)).toEqual([10, 10, 10]);
  });

  it("menyimpan daftar global yang dipakai bersama, dan mencatat penambahan serta penghapusannya", async () => {
    const tag = unique("global").toLowerCase();
    const list = async (session: Session) =>
      (ok(await session.get(`/dosage-instructions?q=${encodeURIComponent(tag)}`)) as { id: string; instruction_text: string }[]).map((row) => row.instruction_text);
    const created = ok(await doctor.session.post("/dosage-instructions", { instructionText: `2 x 1 ${tag}` }));
    expect(ok(await pharmacist.post("/dosage-instructions", { instructionText: `2 X 1  ${tag}` })).id).toBe(created.id);
    expect([await list(doctor.session), await list(cashier)]).toEqual([[`2 X 1  ${tag}`], [`2 X 1  ${tag}`]]);

    const remove = (session: Session) => session.post(`/dosage-instructions/${created.id}/delete`);
    expect((await cashier.post("/dosage-instructions", { instructionText: tag })).status).toBe(403);
    expect([(await remove(cashier)).status, (await remove(doctor.session)).status]).toEqual([403, 403]);
    expect((await remove(pharmacist)).status).toBe(200);
    expect((await remove(pharmacist)).status).toBe(404);
    expect(await list(pharmacist)).toEqual([]);
    const { rows } = await t.owner.query("select action from audit_logs where entity_id = $1 order by created_at, id", [created.id]);
    expect(rows.map((row) => row.action).sort()).toEqual(["dosage_instruction.create", "dosage_instruction.create", "dosage_instruction.delete"]);
  });

  it("tidak memasukkan tulisan dari resep ke daftar global", async () => {
    const text = `Dari resep ${unique("uji")}`;
    await createPrescription(pharmacist, simple({ doctorId: doctor.id, items: [{ medicineId: medicine.id, quantityPrescribed: 1, dosageInstruction: text }] }));
    expect(ok(await pharmacist.get(`/dosage-instructions?q=${encodeURIComponent(text)}`))).toEqual([]);
  });
});

describe("biaya konsultasi per resep", () => {
  it("diubah atau dibebaskan hanya oleh yang berhak dan dengan alasan", async () => {
    ok(await admin.patch("/settings/consultation-fee", { amount: 40_000 }));
    const rx = await createPrescription(doctor.session, simple());
    const path = `/prescriptions/${rx.id}/consultation-fee`;
    const body = { expectedVersion: 1, amount: 25_000, reason: "Kontrol ulang" };
    for (const session of [doctor.session, pharmacist, cashier]) expect((await session.patch(path, body)).status).toBe(403);
    expect((await admin.patch(path, { ...body, reason: "" })).status).toBe(422);
    expect((await admin.patch(path, { ...body, waive: true })).status).toBe(422);
    expect(ok(await admin.patch(path, body))).toMatchObject({ consultation_fee: 25_000, consultation_fee_status: "UNBILLED" });
    const waived = ok(await admin.patch(path, { expectedVersion: 2, waive: true, reason: "Pasien kurang mampu" }));
    expect(waived.consultation_fee_status).toBe("WAIVED");
    const [log] = ok(await admin.get(`/audit-logs?action=prescription.consultation_fee.waive&entityId=${rx.id}`));
    expect(log.reason).toBe("Pasien kurang mampu");
  });
});

describe("surat resep", () => {
  it("memakai identitas saat resep ditulis walau data pasien diperbaiki kemudian", async () => {
    const rx = await createPrescription(doctor.session, simple());
    ok(await pharmacist.patch(`/patients/${patient.id}`, { name: "Nama Setelah Koreksi" }));
    const data = ok(await doctor.session.get(`/prescriptions/${rx.id}/print-data`));
    expect(data.patient).toMatchObject({ name: patient.name, medical_record_no: patient.medical_record_no });
    expect(data.doctor).toEqual({ name: doctor.name, license_no: "SIP-UJI-001" });
    expect(data.prescription.items[0].dosage_instruction).toBe("3 x 1 sesudah makan");
    expect(data.previous_prints).toBe(0);
    expect(data.pharmacy.pharmacy_name).toBe("Apotek Mandala Medika");
    expect(JSON.stringify(data)).not.toMatch(/cost|profit|margin|nik/);
  });
});
