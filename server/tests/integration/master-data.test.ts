import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestApp, type Session, type TestApp } from "../helpers/app.js";
import { createDoctor, createMedicine, createPatient, ok, unitId } from "../helpers/fixtures.js";

let t: TestApp;
let admin: Session;
let pharmacist: Session;
let cashier: Session;
let doctor: Session;

beforeAll(async () => {
  t = await createTestApp();
  [admin, pharmacist, cashier, doctor] = [
    await t.as("ADMIN"),
    await t.as("PHARMACIST"),
    await t.as("CASHIER"),
    await t.as("DOCTOR"),
  ];
});
afterAll(() => t.close());

describe("pasien", () => {
  it("memberi No. RM berurutan bila dikosongkan dan melewati nomor yang sudah diketik manual", async () => {
    const manual = await createPatient(pharmacist, { medicalRecordNo: "rm-000002" });
    expect(manual.medical_record_no).toBe("RM-000002");
    const first = await createPatient(pharmacist);
    const second = await createPatient(pharmacist);
    expect([first.medical_record_no, second.medical_record_no]).toEqual(["RM-000001", "RM-000003"]);
  });

  it("tetap unik saat banyak pasien didaftarkan bersamaan", async () => {
    const created = await Promise.all(Array.from({ length: 12 }, () => createPatient(pharmacist)));
    expect(new Set(created.map((patient) => patient.medical_record_no)).size).toBe(12);
  });

  it("menolak No. RM ganda tanpa membedakan huruf besar-kecil", async () => {
    await createPatient(pharmacist, { medicalRecordNo: "A-77" });
    expect(await pharmacist.post("/patients", { name: "Pasien Uji Lain", medicalRecordNo: "a-77" })).toMatchObject({
      status: 409,
      body: { code: "DUPLICATE_MEDICAL_RECORD_NO", error: "No. RM sudah dipakai pasien lain." },
    });
  });

  it("tidak mewajibkan NIK, tetapi memeriksa format dan duplikatnya", async () => {
    expect((await createPatient(pharmacist)).nik).toBeNull();
    expect((await pharmacist.post("/patients", { name: "Uji", nik: "123" })).body.code).toBe("VALIDATION_ERROR");
    await createPatient(pharmacist, { nik: "3200000000000001" });
    expect((await pharmacist.post("/patients", { name: "Uji", nik: "3200000000000001" })).body.code).toBe("DUPLICATE_NIK");
  });

  it("menampilkan NIK lengkap hanya kepada pengelola data pasien", async () => {
    const patient = await createPatient(pharmacist, { nik: "3200000000009876", address: "Alamat Uji 1" });
    for (const session of [cashier, doctor]) {
      const seen = ok(await session.get(`/patients/${patient.id}`));
      expect(seen.nik_masked).toBe("••••••••••••9876");
      expect(seen).not.toHaveProperty("nik");
      expect(seen).not.toHaveProperty("address");
      // NIK juga tidak bisa ditebak lewat pencarian.
      expect(ok(await session.get("/patients?search=3200000000009876"))).toHaveLength(0);
    }
    expect(ok(await pharmacist.get("/patients?search=3200000000009876"))).toHaveLength(1);
  });

  it("mencari lewat No. RM, nama, dan telepon; kecocokan persis di urutan pertama", async () => {
    await createPatient(pharmacist, { medicalRecordNo: "KL-10", name: "Aaa Uji Pencarian", phone: "0800-111-222" });
    await createPatient(pharmacist, { medicalRecordNo: "KL-1", name: "Zzz Uji Pencarian" });
    expect(ok(await cashier.get("/patients?search=kl-1"))[0].medical_record_no).toBe("KL-1");
    expect(ok(await cashier.get("/patients?search=uji%20pencarian"))).toHaveLength(2);
    expect(ok(await cashier.get("/patients?search=0800-111"))).toHaveLength(1);
    // Karakter pola tidak diartikan sebagai wildcard.
    expect(ok(await cashier.get("/patients?search=%25"))).toHaveLength(0);
  });

  it("mengarsipkan alih-alih menghapus", async () => {
    const patient = await createPatient(pharmacist, { name: "Pasien Arsip Uji" });
    ok(await pharmacist.post(`/patients/${patient.id}/archive`));
    expect(ok(await pharmacist.get("/patients?search=pasien%20arsip"))).toHaveLength(0);
    expect(ok(await pharmacist.get("/patients?search=pasien%20arsip&archived=true"))).toHaveLength(1);
    expect(ok(await pharmacist.post(`/patients/${patient.id}/restore`)).is_archived).toBe(false);
  });

  it("membatasi ukuran halaman dan melaporkan total", async () => {
    const reply = await pharmacist.get("/patients?pageSize=5&page=2");
    expect(reply.body.data).toHaveLength(5);
    expect(reply.body.meta).toMatchObject({ page: 2, pageSize: 5 });
    expect(reply.body.meta.total).toBeGreaterThan(10);
    expect((await pharmacist.get("/patients?pageSize=101")).status).toBe(422);
  });
});

describe("obat", () => {
  const purchaseOrderType = "REGULAR";
  it("menolak obat kembar dan menghormati kekuatan yang berbeda", async () => {
    const baseUnitId = await unitId(pharmacist);
    const create = (strength: string) => pharmacist.post("/medicines", { name: "Obat Kembar", strength, baseUnitId, purchaseOrderType });
    expect((await create("500 mg")).status).toBe(201);
    expect((await create("500 MG")).body.code).toBe("CONFLICT");
    expect((await create("250 mg")).status).toBe(201);
  });

  it("mengurutkan menurut nama, kecuali barcode yang persis dicari", async () => {
    const baseUnitId = await unitId(pharmacist);
    ok(await pharmacist.post("/medicines", { name: "Urut Zeta", baseUnitId, purchaseOrderType }));
    ok(await pharmacist.post("/medicines", { name: "Urut Alfa", barcode: "8990000999001", baseUnitId, purchaseOrderType }));
    ok(await pharmacist.post("/medicines", { name: "Urut 8990000999002", baseUnitId, purchaseOrderType }));
    ok(await pharmacist.post("/medicines", { name: "Urut Beta", barcode: "8990000999002", baseUnitId, purchaseOrderType }));
    const names = async (search: string) => ok(await pharmacist.get(`/medicines?search=${search}`)).map((row: { name: string }) => row.name);
    expect(await names("urut")).toEqual(["Urut 8990000999002", "Urut Alfa", "Urut Beta", "Urut Zeta"]);
    expect(await names("8990000999002")).toEqual(["Urut Beta", "Urut 8990000999002"]);
  });

  it("tidak mengirim harga ke dokter dan tidak mengirim harga pokok ke kasir", async () => {
    const medicine = await createMedicine(pharmacist, { cost: 1_000, price: 1_500 });
    const internal = /purchase_cost|markup|profit|margin|unit_cost/;

    for (const path of [`/medicines/${medicine.id}`, `/medicines?search=${encodeURIComponent(medicine.name)}`]) {
      const forDoctor = JSON.stringify((await doctor.get(path)).body);
      expect(forDoctor).toContain(medicine.id);
      expect(forDoctor).not.toMatch(internal);
      expect(forDoctor).not.toContain("selling_price");
      const forCashier = JSON.stringify((await cashier.get(path)).body);
      expect(forCashier).toContain('"selling_price":1500');
      expect(forCashier).not.toMatch(internal);
    }
    for (const session of [doctor, cashier]) {
      expect((await session.get(`/medicines/${medicine.id}/pricing`)).status).toBe(403);
      expect((await session.get(`/medicines/${medicine.id}/price-history`)).status).toBe(403);
      expect((await session.post("/pricing/preview", {})).status).toBe(403);
      expect((await session.get("/medicines?availability=EXPIRED")).status).toBe(403);
    }
    expect(ok(await pharmacist.get(`/medicines/${medicine.id}`))).toMatchObject({
      purchase_cost: 1_000,
      selling_price: 1_500,
      profit_per_unit: 500,
      gross_margin_percent: 33.33,
    });
  });

  it("menyimpan konversi per obat, tidak berlaku global", async () => {
    const [box, strip] = [await unitId(pharmacist, "Box"), await unitId(pharmacist, "Strip")];
    const medicine = await createMedicine(pharmacist);
    const put = (conversions: unknown) => pharmacist.put(`/medicines/${medicine.id}/conversions`, { conversions });
    expect(ok(await put([{ unitId: strip, toBaseFactor: 10 }, { unitId: box, toBaseFactor: "100" }])).conversions).toMatchObject([
      { unit: "Strip", to_base_factor: 10 },
      { unit: "Box", to_base_factor: 100 },
    ]);
    expect(ok(await put([{ unitId: strip, toBaseFactor: 12 }])).conversions).toHaveLength(1);
    expect((await put([{ unitId: medicine.unit_id, toBaseFactor: 5 }])).status).toBe(422);
    const other = await createMedicine(pharmacist);
    expect(ok(await pharmacist.get(`/medicines/${other.id}`)).conversions).toEqual([]);
  });

  it("mengarsipkan dan mengembalikan obat", async () => {
    const medicine = await createMedicine(pharmacist, { name: "Obat Arsip Uji" });
    ok(await pharmacist.post(`/medicines/${medicine.id}/archive`));
    expect(ok(await pharmacist.get("/medicines?search=obat%20arsip"))).toHaveLength(0);
    expect(ok(await pharmacist.post(`/medicines/${medicine.id}/restore`)).is_active).toBe(true);
  });
});

describe("harga", () => {
  it("membuat versi baru tanpa mengubah riwayat", async () => {
    const medicine = await createMedicine(pharmacist);
    const set = (purchaseCost: number, markupMode: string, markupValue: number) =>
      pharmacist.patch(`/medicines/${medicine.id}/pricing`, { purchaseCost, markupMode, markupValue });
    expect(ok(await pharmacist.get(`/medicines/${medicine.id}/pricing`)).current).toBeNull();
    expect(ok(await set(10_000, "PERCENT", 20)).current).toMatchObject({ selling_price: 12_000, profit_per_unit: 2_000 });
    expect(ok(await set(10_000, "NOMINAL", 2_500)).current).toMatchObject({ selling_price: 12_500, markup_value: 2_500 });
    const history = ok(await pharmacist.get(`/medicines/${medicine.id}/price-history`));
    expect(history.map((row: { selling_price: number }) => row.selling_price)).toEqual([12_500, 12_000]);
    expect(history[1].effective_to).toBe(history[0].effective_from);
    expect(history[0].effective_to).toBeNull();
  });

  it("menolak markup yang tidak sah dan harga jual kiriman client", async () => {
    const medicine = await createMedicine(pharmacist);
    const patch = (body: object) => pharmacist.patch(`/medicines/${medicine.id}/pricing`, body);
    const base = { purchaseCost: 1_000, markupMode: "PERCENT", markupValue: 10 };
    for (const bad of [
      { ...base, markupValue: -5 },
      { ...base, markupValue: 10_000 },
      { ...base, markupValue: 1.23456 },
      { ...base, markupMode: "NOMINAL", markupValue: 100.5 },
      { ...base, purchaseCost: 10.5 },
      { ...base, sellingPrice: 1 },
    ]) {
      expect((await patch(bad)).status, JSON.stringify(bad)).toBe(422);
    }
  });

  it("tidak pernah memiliki dua harga aktif walau diubah bersamaan", async () => {
    const medicine = await createMedicine(pharmacist);
    await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        pharmacist.patch(`/medicines/${medicine.id}/pricing`, {
          purchaseCost: 1_000 + i,
          markupMode: "NOMINAL",
          markupValue: 100,
        }).then(ok),
      ),
    );
    const { rows } = await t.owner.query(
      "select count(*)::int as total, count(*) filter (where effective_to is null)::int as aktif from medicine_prices where medicine_id = $1",
      [medicine.id],
    );
    expect(rows[0]).toEqual({ total: 6, aktif: 1 });
    await expect(
      t.owner.query("update medicine_prices set selling_price = 1 where medicine_id = $1", [medicine.id]),
    ).rejects.toThrow(/tidak boleh diubah/);
  });
});

describe("dokter, supplier, dan pengaturan", () => {
  it("hanya menghubungkan akun ber-role Dokter, dan hanya oleh pengatur role", async () => {
    const profile = await createDoctor(pharmacist);
    const link = (session: Session, userId: string) => session.patch(`/doctors/${profile.id}`, { userId });
    expect((await link(pharmacist, doctor.userId)).status).toBe(403);
    expect((await link(admin, cashier.userId)).status).toBe(422);
    expect(ok(await link(admin, doctor.userId)).user_id).toBe(doctor.userId);
    const other = await createDoctor(admin);
    expect((await admin.patch(`/doctors/${other.id}`, { userId: doctor.userId })).status).toBe(409);
  });

  it("mengelola supplier", async () => {
    const supplier = ok(await pharmacist.post("/suppliers", { name: "PBF Uji Sentosa", email: "" }));
    expect(supplier.email).toBeNull();
    expect(ok(await pharmacist.patch(`/suppliers/${supplier.id}`, { isActive: false })).is_active).toBe(false);
    expect(ok(await pharmacist.get("/suppliers?active=true&search=uji%20sentosa"))).toHaveLength(0);
  });

  it("menandai profil apotek belum lengkap sampai identitas resmi diisi", async () => {
    expect(ok(await cashier.get("/settings/pharmacy-profile"))).toMatchObject({ is_complete: false, sia_no: null });
    expect((await pharmacist.patch("/settings/pharmacy-profile", { address: "x" })).status).toBe(403);
    const updated = ok(
      await admin.patch("/settings/pharmacy-profile", {
        address: "Jl. Uji No. 1",
        siaNo: "SIA-UJI",
        pharmacistName: "apt. Uji",
        sipaNo: "SIPA-UJI",
        receiptPaperWidth: 58,
      }),
    );
    expect(updated).toMatchObject({ is_complete: true, receipt_paper_width: 58 });
    expect((await admin.patch("/settings/pharmacy-profile", { receiptPaperWidth: 70 })).status).toBe(422);
  });

  it("mengubah tarif konsultasi dan mencatatnya di audit", async () => {
    expect(ok(await admin.patch("/settings/consultation-fee", { amount: 50_000 })).amount).toBe(50_000);
    expect((await pharmacist.patch("/settings/consultation-fee", { amount: 1 })).status).toBe(403);
    const logs = ok(await admin.get("/audit-logs?action=settings.consultation_fee_update"));
    expect(logs[0]).toMatchObject({ before: { defaultConsultationFee: "0" }, after: { defaultConsultationFee: "50000" } });
  });
});
