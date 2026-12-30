/**
 * Data contoh untuk pengembangan, tes E2E, dan staging. Seluruhnya fiktif.
 *
 *   npm run db:seed                       kata sandi akun dibuat acak dan dicetak sekali
 *   SEED_PASSWORD=... npm run db:seed     memakai kata sandi sendiri (untuk tes otomatis)
 *
 * Hanya mau berjalan pada database yang namanya memuat dev, demo, staging, uat, atau e2e, dan masih kosong.
 * Semua transaksi dibuat lewat API dengan jam yang dimajukan, jadi stok, ledger, dan audit-nya konsisten.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { buildApp } from "../app.js";
import { addDays, toWibDate } from "../common/dates.js";
import type { RoleCode } from "../common/permissions.js";
import { loadConfig } from "../config/env.js";
import { hashPassword, newPassword } from "../modules/auth/passwords.js";
import { createDatabase } from "./client.js";
import { roles, userRoles, users } from "./schema/index.js";

const DAYS = 30;

const ACCOUNTS: { username: string; name: string; role: RoleCode }[] = [
  { username: "admin.demo", name: "Admin Contoh", role: "ADMIN" },
  { username: "apoteker.demo", name: "apt. Apoteker Contoh", role: "PHARMACIST" },
  { username: "kasir.demo", name: "Kasir Contoh", role: "CASHIER" },
  { username: "dokter.demo", name: "dr. Contoh Satu", role: "DOCTOR" },
  { username: "dokter2.demo", name: "dr. Contoh Dua", role: "DOCTOR" },
];

interface MedicineSeed {
  name: string;
  strength?: string;
  form: string;
  unit: string;
  category: string;
  cost: number;
  markup: number;
  minStock: number;
  /** Stok awal; 0 berarti belum pernah dibeli. */
  stock: number;
  /** Hari sampai kedaluwarsa, dihitung dari hari ini. */
  expiry: number;
  /** Bungkus yang bisa dibeli: [satuan, isi]. */
  pack?: [string, number];
}

const MEDICINES: MedicineSeed[] = [
  { name: "Paracetamol", strength: "500 mg", form: "Tablet", unit: "Tab", category: "Analgesik", cost: 250, markup: 100, minStock: 100, stock: 2000, expiry: 700, pack: ["Box", 100] },
  { name: "Ibuprofen", strength: "400 mg", form: "Tablet", unit: "Tab", category: "Analgesik", cost: 600, markup: 60, minStock: 50, stock: 600, expiry: 500, pack: ["Box", 100] },
  { name: "Asam Mefenamat", strength: "500 mg", form: "Kaplet", unit: "Tab", category: "Analgesik", cost: 450, markup: 70, minStock: 50, stock: 500, expiry: 40, pack: ["Box", 100] },
  { name: "Amoxicillin", strength: "500 mg", form: "Kapsul", unit: "Kap", category: "Antibiotik", cost: 700, markup: 50, minStock: 100, stock: 900, expiry: 400, pack: ["Box", 100] },
  { name: "Cefixime", strength: "100 mg", form: "Kapsul", unit: "Kap", category: "Antibiotik", cost: 2800, markup: 40, minStock: 30, stock: 300, expiry: 365 },
  { name: "Ciprofloxacin", strength: "500 mg", form: "Tablet", unit: "Tab", category: "Antibiotik", cost: 900, markup: 50, minStock: 40, stock: 60, expiry: 300 },
  { name: "Amlodipine", strength: "5 mg", form: "Tablet", unit: "Tab", category: "Kardiovaskular", cost: 400, markup: 75, minStock: 100, stock: 1500, expiry: 600, pack: ["Box", 100] },
  { name: "Captopril", strength: "25 mg", form: "Tablet", unit: "Tab", category: "Kardiovaskular", cost: 300, markup: 80, minStock: 100, stock: 800, expiry: 450 },
  { name: "Simvastatin", strength: "20 mg", form: "Tablet", unit: "Tab", category: "Kardiovaskular", cost: 550, markup: 60, minStock: 60, stock: 600, expiry: 420 },
  { name: "Metformin", strength: "500 mg", form: "Tablet", unit: "Tab", category: "Antidiabetes", cost: 350, markup: 70, minStock: 120, stock: 1800, expiry: 550, pack: ["Box", 100] },
  { name: "Glimepiride", strength: "2 mg", form: "Tablet", unit: "Tab", category: "Antidiabetes", cost: 800, markup: 60, minStock: 60, stock: 500, expiry: 480 },
  { name: "Omeprazole", strength: "20 mg", form: "Kapsul", unit: "Kap", category: "Saluran cerna", cost: 650, markup: 60, minStock: 60, stock: 700, expiry: 380 },
  { name: "Antasida", form: "Suspensi 60 mL", unit: "Btl", category: "Saluran cerna", cost: 7500, markup: 35, minStock: 10, stock: 40, expiry: 280 },
  { name: "Oralit", form: "Serbuk", unit: "Sach", category: "Saluran cerna", cost: 600, markup: 65, minStock: 50, stock: 300, expiry: 620 },
  { name: "Cetirizine", strength: "10 mg", form: "Tablet", unit: "Tab", category: "Antihistamin", cost: 400, markup: 75, minStock: 50, stock: 600, expiry: 510 },
  { name: "Loratadine", strength: "10 mg", form: "Tablet", unit: "Tab", category: "Antihistamin", cost: 700, markup: 60, minStock: 40, stock: 45, expiry: 260 },
  { name: "Ambroxol", strength: "30 mg", form: "Tablet", unit: "Tab", category: "Saluran napas", cost: 350, markup: 70, minStock: 50, stock: 500, expiry: 460 },
  { name: "Salbutamol", strength: "2 mg", form: "Tablet", unit: "Tab", category: "Saluran napas", cost: 250, markup: 80, minStock: 50, stock: 400, expiry: 430 },
  { name: "Obat Batuk Hitam", form: "Sirup 100 mL", unit: "Btl", category: "Saluran napas", cost: 9000, markup: 30, minStock: 10, stock: 24, expiry: -3 },
  { name: "Vitamin C", strength: "500 mg", form: "Tablet", unit: "Tab", category: "Vitamin", cost: 500, markup: 80, minStock: 60, stock: 900, expiry: 340 },
  { name: "Vitamin B Kompleks", form: "Tablet", unit: "Tab", category: "Vitamin", cost: 200, markup: 100, minStock: 60, stock: 1000, expiry: 520 },
  { name: "Salep Hidrokortison", strength: "2,5%", form: "Krim 5 g", unit: "Tube", category: "Kulit", cost: 6500, markup: 40, minStock: 20, stock: 25, expiry: 640 },
  { name: "Povidone Iodine", strength: "10%", form: "Larutan 30 mL", unit: "Btl", category: "Kulit", cost: 5500, markup: 45, minStock: 8, stock: 0, expiry: 600 },
  { name: "Kasa Steril", form: "16 x 16 cm", unit: "Box", category: "Alat kesehatan", cost: 8500, markup: 40, minStock: 6, stock: 30, expiry: 900 },
];

/**
 * Obat fiktif untuk mencoba keempat jenis surat pesanan. Golongan wajib diisi, jadi obat bernama sungguhan di atas
 * memakai REGULAR sebagai nilai contoh saja. Untuk obat apotek, golongan ditetapkan apoteker.
 */
const ORDER_SAMPLES = { REGULAR: "Reguler", PSYCHOTROPIC: "Psikotropika", OOT: "OOT", PRECURSOR: "Prekursor" } as const;

const GIVEN = ["Adi", "Bela", "Candra", "Dewi", "Eko", "Fitri", "Galih", "Hana", "Indra", "Joko", "Kirana", "Lukman", "Mira", "Nanda"];
const DOSAGES = [
  "3 x 1 sesudah makan",
  "2 x 1 sesudah makan",
  "1 x 1 malam hari",
  "1 x 1 pagi hari sebelum makan",
  "3 x 1 bila perlu",
];

/** Bilangan acak yang sama di setiap putaran, supaya tes mendapat data yang sama. */
function randomizer(seed: number) {
  let state = seed;
  const next = () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return state / 4_294_967_296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  return { next, int, pick: <T>(items: readonly T[]) => items[int(0, items.length - 1)]! };
}

type Json = Record<string, unknown>;
interface Row extends Json {
  id: string;
}

export async function seedDemo(source: NodeJS.ProcessEnv, password: string) {
  const config = loadConfig({ ...source, LOG_LEVEL: "silent", ACCESS_TOKEN_TTL: "90d", REFRESH_TOKEN_TTL: "90d", SCHEDULER_ENABLED: "false" });
  const databaseName = new URL(config.DATABASE_URL).pathname.slice(1);
  if (!/(dev|demo|staging|uat|e2e)/i.test(databaseName)) {
    throw new Error(`Database "${databaseName}" bukan database dev, demo, staging, uat, atau e2e. Data contoh tidak dimasukkan.`);
  }
  const database = createDatabase(config.DATABASE_URL, { max: 4 });
  const realNow = new Date();
  const today = toWibDate(realNow);
  let clock = realNow;
  const app = await buildApp({ config, database, clock: () => (clock = new Date(clock.getTime() + 1)) });

  try {
    const filled = await database.db.execute<{ filled: boolean }>(sql`
      select exists (select 1 from patients) or exists (select 1 from medicines) or exists (select 1 from sales) as filled
    `);
    if (filled.rows[0]?.filled) throw new Error(`Database "${databaseName}" sudah berisi data. Data contoh tidak dimasukkan.`);

    const { int, pick } = randomizer(20_261_228);
    /** Pukul sekian WIB pada hari ke-n; hari ini tidak pernah melewati jam sebenarnya. */
    const setTime = (day: number, hour: number, minute = int(0, 59)) => {
      const at = new Date(`${addDays(today, day)}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+07:00`);
      clock = at < realNow ? at : new Date(realNow.getTime() - 60_000);
    };

    let calls = 0;
    const call = async <T = Row>(token: string, method: "GET" | "POST" | "PATCH", path: string, payload?: Json): Promise<T> => {
      calls += 1;
      const response = await app.inject({
        method,
        url: `${config.API_PREFIX}${path}`,
        // Batas jumlah permintaan dihitung per alamat; seed bukan satu perangkat yang membanjiri server.
        remoteAddress: `127.0.${Math.floor(calls / 250) % 250}.${calls % 250}`,
        headers: { authorization: `Bearer ${token}`, "idempotency-key": randomUUID() },
        ...(payload ? { payload } : {}),
      });
      const body = response.json<{ ok: boolean; data: T; error?: string }>();
      if (!body.ok) throw new Error(`${method} ${path} gagal: ${body.error}`);
      return body.data;
    };

    // Akun ---------------------------------------------------------------------------------------------------------
    setTime(-DAYS - 5, 8);
    const passwordHash = await hashPassword(password);
    const session = new Map<string, { id: string; token: string }>();
    for (const account of ACCOUNTS) {
      const [user] = await database.db
        .insert(users)
        .values({ username: account.username, displayName: account.name, passwordHash })
        .returning({ id: users.id });
      const [role] = await database.db.select({ id: roles.id }).from(roles).where(eq(roles.code, account.role));
      await database.db.insert(userRoles).values({ userId: user!.id, roleId: role!.id });
      const login = await app.inject({
        method: "POST",
        url: `${config.API_PREFIX}/auth/login`,
        headers: { "x-client-type": "native" },
        payload: { username: account.username, password },
      });
      session.set(account.username, { id: user!.id, token: login.json<{ data: { access_token: string } }>().data.access_token });
    }
    const admin = session.get("admin.demo")!.token;
    const pharmacist = session.get("apoteker.demo")!.token;
    const cashier = session.get("kasir.demo")!.token;

    // Pengaturan dan data master -----------------------------------------------------------------------------------
    await call(admin, "PATCH", "/settings/pharmacy-profile", {
      pharmacyName: "Apotek Mandala Medika",
      address: "Jl. Contoh No. 1, Kota Contoh (data uji)",
      city: "Kota Contoh",
      phone: "0800-0000-0000",
      siaNo: "SIA-DATA-UJI",
      pharmacistName: "apt. Apoteker Contoh",
      sipaNo: "SIPA-DATA-UJI",
      receiptFooter: "Terima kasih. Semoga lekas sembuh.",
      receiptPaperWidth: 80,
    });
    await call(admin, "PATCH", "/settings/consultation-fee", { amount: 25_000 });

    const doctors: { token: string }[] = [];
    for (const [index, username] of ["dokter.demo", "dokter2.demo"].entries()) {
      const { id, token } = session.get(username)!;
      const { name } = ACCOUNTS.find((account) => account.username === username)!;
      await call(admin, "POST", "/doctors", { name, licenseNo: `SIP-DATA-UJI-${index + 1}`, userId: id });
      doctors.push({ token });
    }

    const units = new Map((await call<Row[]>(admin, "GET", "/units")).map((unit) => [unit["code"] as string, unit.id]));
    const categories = new Map<string, string>();
    for (const name of new Set(MEDICINES.map((medicine) => medicine.category))) {
      categories.set(name, (await call(admin, "POST", "/medicine-categories", { name })).id);
    }
    const setPack = (medicineId: string, [unit, toBaseFactor]: [string, number]) =>
      app.inject({
        method: "PUT",
        url: `${config.API_PREFIX}/medicines/${medicineId}/conversions`,
        headers: { authorization: `Bearer ${pharmacist}` },
        payload: { conversions: [{ unitId: units.get(unit), toBaseFactor }] },
      });
    const catalog: (MedicineSeed & { id: string })[] = [];
    for (const [index, medicine] of MEDICINES.entries()) {
      const { id } = await call(pharmacist, "POST", "/medicines", {
        name: medicine.name,
        strength: medicine.strength,
        dosageForm: medicine.form,
        baseUnitId: units.get(medicine.unit),
        categoryId: categories.get(medicine.category),
        sku: `OBT-${String(index + 1).padStart(4, "0")}`,
        barcode: `899000000${String(index + 1).padStart(4, "0")}`,
        minStock: medicine.minStock,
        purchaseOrderType: "REGULAR",
      });
      if (medicine.pack) await setPack(id, medicine.pack);
      await call(pharmacist, "PATCH", `/medicines/${id}/pricing`, {
        purchaseCost: medicine.cost,
        markupMode: "PERCENT",
        markupValue: medicine.markup,
      });
      catalog.push({ ...medicine, id });
    }
    // Satu obat sengaja belum berharga supaya peringatannya bisa dicoba.
    await call(pharmacist, "POST", "/medicines", { name: "Masker Medis", dosageForm: "3 lapis", baseUnitId: units.get("Pcs"), purchaseOrderType: "REGULAR" });
    for (const [purchaseOrderType, name] of Object.entries(ORDER_SAMPLES)) {
      for (const strength of ["10 mg", "25 mg"]) {
        const { id } = await call(pharmacist, "POST", "/medicines", {
          name: `Obat Contoh ${name}`,
          strength,
          genericName: `Zat Contoh ${name}`,
          dosageForm: "Tablet",
          baseUnitId: units.get("Tab"),
          purchaseOrderType,
        });
        await setPack(id, ["Box", 100]);
        await call(pharmacist, "PATCH", `/medicines/${id}/pricing`, { purchaseCost: 500, markupMode: "PERCENT", markupValue: 60 });
      }
    }

    // Pembelian ----------------------------------------------------------------------------------------------------
    const suppliers: string[] = [];
    for (const name of ["PT Contoh Farma Utama", "CV Distribusi Contoh Sehat"]) {
      const address = `Jl. Contoh No. ${suppliers.length + 2}, Kota Contoh (data uji)`;
      suppliers.push((await call(pharmacist, "POST", "/suppliers", { name, phone: "0800-0000-0100", address })).id);
    }
    const stocked = catalog.filter((medicine) => medicine.stock > 0);
    /** Faktur selalu berasal dari satu surat pesanan yang sudah dipesan. */
    const invoiceFor = async (supplierId: string, lines: { medicine: (typeof catalog)[number]; quantity: number; expiry: number }[], suffix: string) => {
      const draft = await call<Row & { version: number }>(pharmacist, "POST", "/purchase-orders", {
        source: "DIGITAL",
        orderType: "REGULAR",
        supplierId,
        orderDate: toWibDate(clock),
        items: lines.map(({ medicine, quantity }) => ({ medicineId: medicine.id, quantity })),
      });
      const order = await call<{ items: { id: string; medicine_id: string }[] }>(pharmacist, "POST", `/purchase-orders/${draft.id}/order`, {
        expectedVersion: draft.version,
      });
      const ordered = new Map(order.items.map((item) => [item.medicine_id, item.id]));
      return {
        supplierId,
        purchaseDate: toWibDate(clock),
        items: lines.map(({ medicine, quantity, expiry }) => ({
          medicineId: medicine.id,
          quantity,
          unitCost: medicine.cost,
          batchNo: `${medicine.name.slice(0, 3).toUpperCase()}${suffix}`,
          expiryDate: addDays(today, expiry),
          purchaseOrderItemId: ordered.get(medicine.id),
        })),
      };
    };
    for (let part = 0; part < 3; part += 1) {
      const lines = stocked.filter((_, index) => index % 3 === part);
      const draft = await call(pharmacist, "POST", "/purchase-invoices", {
        ...(await invoiceFor(
          suppliers[part % suppliers.length]!,
          lines.map((medicine) => ({ medicine, quantity: medicine.stock, expiry: medicine.expiry })),
          "-A1",
        )),
        supplierInvoiceNo: `FKT-UJI-00${part + 1}`,
      });
      await call(pharmacist, "POST", `/purchase-invoices/${draft.id}/post`);
    }

    // Pasien -------------------------------------------------------------------------------------------------------
    const patients: string[] = [];
    for (let index = 0; index < 28; index += 1) {
      const created = await call(pharmacist, "POST", "/patients", {
        name: `${GIVEN[index % GIVEN.length]} Contoh ${String(index + 1).padStart(2, "0")}`,
        gender: index % 2 === 0 ? "MALE" : "FEMALE",
        birthDate: `${1950 + ((index * 7) % 60)}-${String((index % 12) + 1).padStart(2, "0")}-15`,
        phone: `0800-0000-${String(1001 + index)}`,
        ...(index % 3 === 0 ? { nik: `99999999${String(index + 1).padStart(8, "0")}` } : {}),
        address: "Alamat contoh",
      });
      patients.push(created.id);
    }

    // Kegiatan harian ----------------------------------------------------------------------------------------------
    const sellable = stocked.filter((medicine) => medicine.expiry > 0);
    const roundUp = (amount: number) => Math.ceil(amount / 5_000) * 5_000;
    const pay = (total: number) => {
      const method = pick(["CASH", "CASH", "CASH", "QRIS", "DEBIT", "TRANSFER"] as const);
      return [{ method, amount: method === "CASH" ? roundUp(total) : total }];
    };
    const sale = async (token: string) => {
      const chosen = [...new Set(Array.from({ length: int(1, 3) }, () => pick(sellable)))];
      const items = chosen.map((medicine) => ({
        medicineId: medicine.id,
        quantity: medicine.cost > 5_000 ? 1 : int(1, 2) * 5,
      }));
      const quote = await call<{ grand_total: number; can_checkout: boolean }>(token, "POST", "/sales/quote", { items });
      if (!quote.can_checkout) return null;
      return call(token, "POST", "/sales", { items, payments: pay(quote.grand_total), expectedTotal: quote.grand_total });
    };
    const prescribe = (doctor: { token: string }, patient: string, extra: Json = {}, count = int(1, 3)) => {
      const chosen = [...new Set(Array.from({ length: count }, () => pick(sellable.filter((item) => item.cost < 5_000))))];
      return call(doctor.token, "POST", "/prescriptions", {
        patientId: patient,
        items: chosen.map((medicine) => ({
          medicineId: medicine.id,
          quantityPrescribed: int(2, 6) * 5,
          dosageInstruction: pick(DOSAGES),
        })),
        ...extra,
      });
    };
    /** `share` 1 = habis sekali ambil, 0,5 = diambil separuh. */
    const dispense = async (token: string, prescriptionId: string, share: number) => {
      const quote = await call<{ version: number; items: { prescription_item_id: string; qty: number }[] }>(
        token,
        "POST",
        `/prescriptions/${prescriptionId}/dispense-quote`,
        {},
      );
      const items = quote.items.map((item) => ({
        prescriptionItemId: item.prescription_item_id,
        quantity: Math.max(1, Math.floor(item.qty * share)),
      }));
      const priced = await call<{ grand_total: number; can_checkout: boolean }>(
        token,
        "POST",
        `/prescriptions/${prescriptionId}/dispense-quote`,
        { items },
      );
      if (!priced.can_checkout) return;
      await call(token, "POST", `/prescriptions/${prescriptionId}/dispense`, {
        expectedVersion: quote.version,
        items,
        payments: pay(priced.grand_total),
        expectedTotal: priced.grand_total,
      });
    };

    for (let day = -DAYS; day <= 0; day += 1) {
      const sales = int(2, 5);
      for (let index = 0; index < sales; index += 1) {
        setTime(day, 8 + index * 2);
        await sale(index % 3 === 0 ? pharmacist : cashier);
      }
      if (day % 2 === 0) {
        setTime(day, 17);
        const { id } = await prescribe(pick(doctors), pick(patients));
        setTime(day, 18);
        if (day < -2) await dispense(cashier, id, pick([1, 1, 0.5]));
      }
    }

    // Keadaan khusus yang perlu bisa dilihat di layar ----------------------------------------------------------------
    const [doctor, otherDoctor] = doctors as [{ token: string }, { token: string }];
    const monthly = { repeatSchedule: "MONTHLY" };
    setTime(-27, 9);
    const recurring = await prescribe(doctor, patients[0]!, {
      ...monthly,
      periodStart: addDays(today, -27),
      periodEnd: addDays(today, 2),
      notes: "Kontrol ulang sebelum resep berikutnya.",
    }, 2);
    setTime(-27, 10);
    await dispense(cashier, recurring.id, 1);
    setTime(-6, 9);
    await prescribe(otherDoctor, patients[1]!, { ...monthly, periodStart: addDays(today, -6), periodEnd: addDays(today, 23) }, 2);
    setTime(-12, 9);
    await prescribe(doctor, patients[2]!, { validUntil: addDays(today, -3) });
    setTime(-4, 9);
    const cancelled = await prescribe(doctor, patients[3]!);
    await call(doctor.token, "POST", `/prescriptions/${cancelled.id}/cancel`, { reason: "Salah memilih pasien (contoh)" });
    setTime(-1, 9);
    await call(doctor.token, "POST", "/prescriptions", {
      patientId: patients[4],
      items: [
        { medicineId: sellable[0]!.id, quantityPrescribed: 10, dosageInstruction: "3 x 1 bila perlu" },
        { medicineName: "Obat Racikan Contoh", unit: "Bungkus", quantityPrescribed: 12, dosageInstruction: "3 x 1 bungkus" },
      ],
    });
    await prescribe(doctor, patients[5]!, { status: "DRAFT" });

    setTime(-3, 20, 30);
    const mistaken = await sale(cashier);
    if (mistaken) await call(admin, "POST", `/sales/${mistaken.id}/void`, { reason: "Salah input jumlah (contoh)" });

    setTime(-1, 14);
    await call(pharmacist, "POST", "/purchase-invoices", {
      ...(await invoiceFor(
        suppliers[0]!,
        stocked.slice(0, 4).map((medicine) => ({ medicine, quantity: 200, expiry: 800 })),
        "-B2",
      )),
      supplierInvoiceNo: "FKT-UJI-004",
      notes: "Menunggu pemeriksaan barang.",
    });
    return { calls, accounts: ACCOUNTS };
  } finally {
    await app.close();
    await database.close();
  }
}

if (import.meta.main) {
  try {
    const given = process.env["SEED_PASSWORD"];
    const password = given ?? `Uji-${randomBytes(9).toString("base64url")}`;
    newPassword.parse(password);
    const { accounts } = await seedDemo(process.env, password);
    console.log("Data contoh dimasukkan. Akun:");
    for (const account of accounts) console.log(`  ${account.username.padEnd(16)} ${account.role}`);
    console.log(given ? "Kata sandi: sesuai SEED_PASSWORD." : `Kata sandi semua akun (tampil sekali): ${password}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
