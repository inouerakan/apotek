import { fail, ok } from "../services/config";
import { session } from "../services/session";
import { getWibTodayISO, monthPeriodEnd, shiftISODate } from "../utils/dates";
import { multiplyQty } from "../utils/money";
import { CATEGORIES, UNITS, buildSeed } from "./seed";

/**
 * Server tiruan untuk `VITE_DATA_DRIVER=MOCK npm run dev`, supaya tampilan bisa didemokan tanpa backend. Tidak ikut
 * build production. Bentuk jawabannya mengikuti docs/DATA_CONTRACT.md untuk resep, pasien, obat, histori, dan
 * ringkasan; aturannya disederhanakan. Yang berwenang tetap server. Seluruh isinya fiktif.
 */
const STORAGE_KEY = "apotek_demo_v3";
const USER = {
  id: "mock-pengguna",
  username: "demo",
  display_name: "Petugas Demo",
  roles: ["PHARMACIST"],
  doctor_id: null,
  must_change_password: false,
  permissions: [
    "dashboard.read",
    "patients.read",
    "patients.create",
    "patients.update",
    "patients.archive",
    "medicines.read",
    "prescriptions.read.all",
    "prescriptions.create",
    "prescriptions.update.any",
    "prescriptions.archive",
    "prescriptions.cancel",
    "dispensing.create",
    "dispensing.read",
    "sales.read",
  ],
};
const PHARMACY = {
  pharmacy_name: "Apotek Mandala Medika",
  address: "Jl. Contoh No. 1, Kota Contoh",
  phone: "0800-0000-0000",
  sia_no: "SIA-DATA-UJI",
  pharmacist_name: "apt. Apoteker Contoh",
  sipa_no: "SIPA-DATA-UJI",
  receipt_footer: "Dokumen demo, bukan bukti transaksi.",
  receipt_paper_width: 80,
  is_complete: true,
  updated_at: "2026-01-01T00:00:00Z",
};
const CONSULTATION_FEE = 25_000;

class Refusal extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
const refuse = (code, message) => {
  throw new Refusal(code, message);
};

let db = null;

function load() {
  if (db) return db;
  try {
    db = JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    db = null;
  }
  if (!db) seed();
  return db;
}

const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(db));

function seed() {
  const { data, prescriptions, dispensings, retail, dayTime } = buildSeed();
  db = structuredClone(data);
  const created = prescriptions.map(({ body, at }) => createPrescription(body, at));
  for (const [index, offset, time, quantities] of dispensings) {
    const rx = created[index];
    const items = rx.items.map((item, position) => ({ prescriptionItemId: item.id, quantity: quantities[position] }));
    const { grand_total: amount } = quoteDispense(rx.id, { items });
    dispense(rx.id, { expectedVersion: rx.version, items, payments: [{ method: "CASH", amount }] }, dayTime(offset, time));
  }
  for (const { at, medicineId, qty, method } of retail) {
    const line = priceLine(find(db.medicines, medicineId, "Obat"), qty);
    recordSale({ at, items: [line], payments: [{ method, amount: line.line_total }] });
  }
  save();
}

/** Daftar awalnya diambil dari resep contoh; yang dihapus hanya ditandai supaya nomor ID tidak terpakai ulang. */
const dosages = () =>
  (db.dosages ??= [...new Set(db.prescriptions.flatMap((rx) => rx.items.map((item) => item.dosage_instruction)).filter(Boolean))].map(
    (instruction_text, index) => ({ id: `mock-aturan-pakai-${index + 1}`, instruction_text })
  ));
const find = (rows, id, label) => rows.find((row) => row.id === id) ?? refuse("NOT_FOUND", `${label} tidak ditemukan.`);
const nextId = (prefix, rows) => `mock-${prefix}-${rows.length + 1}`;
const numberFor = (prefix, date, rows) => `${prefix}-${date.slice(2).replaceAll("-", "")}-${String(rows.length + 1).padStart(5, "0")}`;
const matches = (search, ...values) => {
  const words = (search ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const text = values.filter(Boolean).join(" ").toLowerCase();
  return words.every((word) => text.includes(word));
};
const inDates = (value, { dateFrom, dateTo }) => {
  const date = getWibTodayISO(value);
  return (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
};
const newestFirst = (key) => (left, right) => Date.parse(right[key]) - Date.parse(left[key]);

function paged(rows, { page = 1, pageSize = 20 }) {
  const total = rows.length;
  const start = (page - 1) * pageSize;
  return ok(rows.slice(start, start + Number(pageSize)), {
    meta: { page: Number(page), pageSize: Number(pageSize), total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  });
}

/* Pasien dan obat */

const patientDto = ({ nik, ...patient }, full = true) => ({
  ...patient,
  nik_masked: nik && `${"•".repeat(12)}${nik.slice(-4)}`,
  ...(full ? { nik } : {}),
  prescription_count: db.prescriptions.filter((rx) => rx.patient_id === patient.id).length,
});

function savePatient(patient, body) {
  const fields = { name: "name", nik: "nik", birthDate: "birth_date", gender: "gender", phone: "phone", address: "address", notes: "notes" };
  for (const [key, column] of Object.entries(fields)) if (key in body) patient[column] = body[key] || null;
  if (patient.nik && db.patients.some((other) => other !== patient && other.nik === patient.nik)) refuse("CONFLICT", "NIK sudah terdaftar.");
  patient.updated_at = new Date().toISOString();
  return patient;
}

function medicineDto(medicine) {
  const isLow = medicine.stock_qty <= medicine.min_stock;
  return { ...medicine, is_low_stock: isLow, availability: medicine.stock_qty <= 0 ? "OUT_OF_STOCK" : isLow ? "LOW_STOCK" : "AVAILABLE", conversions: [] };
}

/* Resep */

const OPEN = ["ACTIVE", "PARTIALLY_DISPENSED"];

function statusOf(rx) {
  if (rx.status !== "ACTIVE") return rx.status;
  if (rx.items.every((item) => item.quantity_dispensed >= item.quantity_prescribed)) return "COMPLETED";
  if (rx.valid_until && rx.valid_until < getWibTodayISO()) return "EXPIRED";
  return rx.items.some((item) => item.quantity_dispensed > 0) ? "PARTIALLY_DISPENSED" : "ACTIVE";
}

function prescriptionDto(rx) {
  const parent = db.prescriptions.find((other) => other.id === rx.parent_prescription_id);
  return {
    ...rx,
    status: statusOf(rx),
    parent_prescription_no: parent?.prescription_no ?? null,
    has_continuation: db.prescriptions.some((other) => other.parent_prescription_id === rx.id && other.status !== "CANCELLED"),
    items: rx.items.map((item) => ({ ...item, quantity_remaining: item.quantity_prescribed - item.quantity_dispensed })),
  };
}

function prescriptionItem(input, id, dispensed = 0) {
  const medicine = input.medicineId ? find(db.medicines, input.medicineId, "Obat") : null;
  const name = medicine && [medicine.name, medicine.strength].filter(Boolean).join(" ");
  return {
    id,
    medicine_id: medicine?.id ?? null,
    medicine_name: name ?? input.medicineName,
    catalog_name: name,
    unit: medicine?.unit ?? input.unit,
    unit_precision: medicine?.unit_precision ?? null,
    dosage_instruction: input.dosageInstruction || null,
    quantity_prescribed: Number(input.quantityPrescribed),
    quantity_dispensed: dispensed,
    notes: input.notes || null,
  };
}

function createPrescription(body, at = new Date().toISOString()) {
  const patient = find(db.patients, body.patientId, "Pasien");
  const doctor = db.doctors.find((row) => row.id === body.doctorId) ?? refuse("VALIDATION_ERROR", "Pilih dokter penulis resep.");
  const id = nextId("resep", db.prescriptions);
  const date = body.prescriptionDate ?? getWibTodayISO();
  const rx = {
    id,
    prescription_no: numberFor("RX", date, db.prescriptions),
    patient_id: patient.id,
    patient_name: patient.name,
    medical_record_no: patient.medical_record_no,
    doctor_id: doctor.id,
    doctor_name: doctor.name,
    prescription_date: date,
    recorded_at: at,
    valid_until: body.validUntil || null,
    repeat_schedule: body.repeatSchedule ?? "ONCE",
    period_start: body.periodStart || null,
    period_end: body.periodEnd || null,
    parent_prescription_id: body.parentPrescriptionId ?? null,
    consultation_fee: CONSULTATION_FEE,
    consultation_fee_status: "UNBILLED",
    status: body.status ?? "ACTIVE",
    version: 1,
    created_by_name: USER.display_name,
    updated_at: at,
    notes: body.notes || null,
    cancel_reason: null,
    items: body.items.map((item, index) => prescriptionItem(item, `${id}-obat-${index + 1}`)),
  };
  db.prescriptions.push(rx);
  return prescriptionDto(rx);
}

function changePrescription(id, body, apply) {
  const rx = find(db.prescriptions, id, "Resep");
  if (body.expectedVersion && body.expectedVersion !== rx.version) refuse("CONFLICT", "Resep sudah diubah. Muat ulang lalu coba lagi.");
  apply(rx);
  rx.version += 1;
  rx.updated_at = new Date().toISOString();
  return prescriptionDto(rx);
}

function updatePrescription(id, body) {
  return changePrescription(id, body, (rx) => {
    const items = body.items?.map((input, index) => {
      const old = rx.items.find((item) => item.id === input.id);
      if (old && Number(input.quantityPrescribed) < old.quantity_dispensed) refuse("CONFLICT", "Jumlah tidak boleh di bawah yang sudah diserahkan.");
      return prescriptionItem(input, old?.id ?? `${id}-obat-${rx.version}-${index}`, old?.quantity_dispensed);
    });
    const patient = body.patientId ? find(db.patients, body.patientId, "Pasien") : null;
    Object.assign(rx, {
      ...(patient && { patient_id: patient.id, patient_name: patient.name, medical_record_no: patient.medical_record_no }),
      prescription_date: body.prescriptionDate ?? rx.prescription_date,
      valid_until: body.validUntil || null,
      repeat_schedule: body.repeatSchedule ?? rx.repeat_schedule,
      period_start: body.periodStart || null,
      period_end: body.periodEnd || null,
      notes: body.notes || null,
      status: body.status ?? rx.status,
      items: items ?? rx.items,
    });
  });
}

function listPrescriptions(query) {
  const rows = db.prescriptions
    .map(prescriptionDto)
    .filter(
      (rx) =>
        (!query.status || (query.status === "OPEN" ? OPEN.includes(rx.status) : rx.status === query.status)) &&
        (!query.patientId || rx.patient_id === query.patientId) &&
        (!query.needsContinuation || (rx.repeat_schedule === "MONTHLY" && !rx.has_continuation && !["DRAFT", "CANCELLED"].includes(rx.status))) &&
        (!query.periodEndFrom || rx.period_end >= query.periodEndFrom) &&
        (!query.periodEndTo || rx.period_end <= query.periodEndTo) &&
        matches(query.search, rx.patient_name, rx.medical_record_no, rx.doctor_name, rx.prescription_no, ...rx.items.map((item) => item.medicine_name))
    )
    .sort(newestFirst("recorded_at"));
  return paged(rows, query);
}

function continuation(id) {
  const rx = prescriptionDto(find(db.prescriptions, id, "Resep"));
  const chain = [];
  for (let current = rx; current; current = db.prescriptions.find((other) => other.id === current.parent_prescription_id)) chain.push(prescriptionDto(current));
  const start = shiftISODate(rx.period_end ?? getWibTodayISO(), 1);
  return {
    next: {
      parent_prescription_id: rx.id,
      patient_id: rx.patient_id,
      repeat_schedule: "MONTHLY",
      period_start: start,
      period_end: monthPeriodEnd(start),
      already_continued: rx.has_continuation,
      items: rx.items,
    },
    history: chain,
  };
}

/* Penyerahan dan penjualan */

function priceLine(medicine, qty, extra = {}) {
  const issue = medicine.selling_price === null ? "PRICE_NOT_SET" : medicine.stock_qty < qty ? "INSUFFICIENT_STOCK" : null;
  return {
    medicine_id: medicine.id,
    medicine_name: `${medicine.name} ${medicine.strength}`,
    unit: medicine.unit,
    qty,
    unit_selling_price: medicine.selling_price,
    line_discount: 0,
    line_total: multiplyQty(qty, medicine.selling_price ?? 0),
    stock_qty: medicine.stock_qty,
    issue,
    message: issue && `Stok ${medicine.name} tersisa ${medicine.stock_qty} ${medicine.unit}.`,
    ...extra,
  };
}

function quoteDispense(id, body) {
  const rx = prescriptionDto(find(db.prescriptions, id, "Resep"));
  const wanted =
    body.items ??
    rx.items
      .filter((item) => item.medicine_id)
      .map((item) => ({ prescriptionItemId: item.id, quantity: Math.min(item.quantity_remaining, find(db.medicines, item.medicine_id, "Obat").stock_qty) }))
      .filter((item) => item.quantity > 0);
  const items = wanted.map(({ prescriptionItemId, quantity }) => {
    const item = find(rx.items, prescriptionItemId, "Baris resep");
    if (quantity > item.quantity_remaining) refuse("QUOTA_EXCEEDED", `Sisa ${item.medicine_name} hanya ${item.quantity_remaining} ${item.unit}.`);
    return priceLine(find(db.medicines, item.medicine_id, "Obat"), quantity, { prescription_item_id: item.id });
  });
  const subtotal = items.reduce((sum, line) => sum + line.line_total, 0);
  const fee = rx.consultation_fee_status === "UNBILLED" ? rx.consultation_fee : 0;
  return {
    version: rx.version,
    items,
    subtotal,
    discount_total: 0,
    consultation_fee: fee,
    grand_total: subtotal + fee,
    can_checkout: items.length > 0 && items.every((line) => !line.issue),
  };
}

function recordSale({ at, items, payments, rx = null, fee = 0, notes }) {
  const subtotal = items.reduce((sum, line) => sum + line.line_total, 0);
  const paid = payments.reduce((sum, payment) => sum + payment.amount, 0);
  const total = subtotal + fee;
  if (paid < total) refuse("PAYMENT_INSUFFICIENT", "Pembayaran kurang dari total.");
  for (const line of items) find(db.medicines, line.medicine_id, "Obat").stock_qty -= line.qty;
  const sale = {
    id: nextId("penjualan", db.sales),
    receipt_no: numberFor("TRX", getWibTodayISO(at), db.sales),
    sale_type: rx ? "PRESCRIPTION" : "RETAIL",
    status: "PAID",
    sold_at: at,
    cashier_id: USER.id,
    cashier_name: USER.display_name,
    patient_id: rx?.patient_id ?? null,
    patient_name: rx?.patient_name ?? null,
    medical_record_no: rx?.medical_record_no ?? null,
    prescription_id: rx?.id ?? null,
    prescription_no: rx?.prescription_no ?? null,
    dispensing_event_id: null,
    dispensing_event_no: null,
    subtotal,
    discount_total: 0,
    consultation_fee: fee,
    grand_total: total,
    amount_paid: paid,
    change_amount: paid - total,
    notes: notes || null,
    void_reason: null,
    voided_at: null,
    voided_by_name: null,
    items,
    payments: payments.map(({ method, amount, referenceNo }) => ({ method, amount, reference_no: referenceNo || null })),
  };
  db.sales.push(sale);
  return sale;
}

function dispense(id, body, at = new Date().toISOString()) {
  const quote = quoteDispense(id, body);
  if (!quote.can_checkout) refuse("INSUFFICIENT_STOCK", "Stok tidak mencukupi.");
  const rx = find(db.prescriptions, id, "Resep");
  if (body.expectedVersion !== rx.version) refuse("CONFLICT", "Resep sudah diubah. Muat ulang lalu coba lagi.");
  const sale = recordSale({ at, items: quote.items, payments: body.payments, rx, fee: quote.consultation_fee, notes: body.notes });
  const event = {
    id: nextId("penyerahan", db.events),
    event_no: db.events.filter((row) => row.prescription_id === id).length + 1,
    prescription_id: id,
    prescription_no: rx.prescription_no,
    sale_id: sale.id,
    receipt_no: sale.receipt_no,
    patient_id: rx.patient_id,
    patient_name: rx.patient_name,
    medical_record_no: rx.medical_record_no,
    doctor_name: rx.doctor_name,
    dispensed_at: at,
    dispensed_by_name: USER.display_name,
    consultation_fee_billed: quote.consultation_fee,
    grand_total: sale.grand_total,
    notes: body.notes || null,
    status: "COMPLETED",
    void_reason: null,
    voided_at: null,
    voided_by_name: null,
    items: quote.items.map((line) => {
      const item = rx.items.find((row) => row.id === line.prescription_item_id);
      item.quantity_dispensed += line.qty;
      return {
        prescription_item_id: item.id,
        medicine_name: item.medicine_name,
        unit: item.unit,
        qty_dispensed: line.qty,
        remaining_after: item.quantity_prescribed - item.quantity_dispensed,
      };
    }),
  };
  db.events.push(event);
  Object.assign(sale, { dispensing_event_id: event.id, dispensing_event_no: event.event_no });
  if (quote.consultation_fee > 0) rx.consultation_fee_status = "BILLED";
  rx.version += 1;
  return { dispensing_event_id: event.id, event_no: event.event_no, prescription: prescriptionDto(rx), sale };
}

const document = (row, extra) => ({
  pharmacy: PHARMACY,
  is_voided: row.status === "VOIDED",
  void_reason: null,
  voided_at: null,
  previous_prints: 0,
  printed_at: new Date().toISOString(),
  ...extra,
});

function apograph(id) {
  const event = find(db.events, id, "Penyerahan");
  const rx = prescriptionDto(find(db.prescriptions, event.prescription_id, "Resep"));
  const doctor = find(db.doctors, rx.doctor_id, "Dokter");
  return document(event, {
    ...event,
    ...rx,
    doctor,
    patient: { name: rx.patient_name, medical_record_no: rx.medical_record_no },
    items: rx.items.map((item) => {
      const given = event.items.find((row) => row.prescription_item_id === item.id);
      const remaining = given?.remaining_after ?? item.quantity_remaining;
      return {
        ...item,
        quantity_dispensed_now: given?.qty_dispensed ?? 0,
        quantity_dispensed_total: item.quantity_prescribed - remaining,
        quantity_remaining: remaining,
      };
    }),
  });
}

/* Ringkasan */

const RANGE_DAYS = { "7d": 7, "30d": 30 };
const datesOf = (range) => Array.from({ length: RANGE_DAYS[range] }, (_, index) => shiftISODate(getWibTodayISO(), index - RANGE_DAYS[range] + 1));
const sum = (rows, pick) => rows.reduce((total, row) => total + pick(row), 0);
const unitsOf = (sale) => sum(sale.items, (item) => item.qty);

function salesTotals(rows) {
  const payments = {};
  for (const sale of rows) for (const { method, amount } of sale.payments) payments[method] = (payments[method] ?? 0) + amount - (method === "CASH" ? sale.change_amount : 0);
  return {
    transaction_count: rows.length,
    subtotal: sum(rows, (sale) => sale.subtotal),
    discount_total: 0,
    consultation_fee: sum(rows, (sale) => sale.consultation_fee),
    grand_total: sum(rows, (sale) => sale.grand_total),
    voided_count: 0,
    voided_total: 0,
    units: sum(rows, unitsOf),
    dispensing_count: rows.filter((sale) => sale.prescription_id).length,
    payments: Object.entries(payments).map(([method, amount]) => ({ method, amount })),
  };
}

function dashboard(range) {
  const dates = datesOf(range);
  const today = getWibTodayISO();
  const prescriptions = db.prescriptions.map(prescriptionDto);
  const countOf = (status) => prescriptions.filter((rx) => rx.status === status).length;
  const attention = prescriptions.filter(
    (rx) =>
      rx.repeat_schedule === "MONTHLY" && !rx.has_continuation && rx.period_end >= shiftISODate(today, -7) && rx.period_end <= shiftISODate(today, 7)
  );
  const soldOn = (date) => db.sales.filter((sale) => getWibTodayISO(sale.sold_at) === date);
  const medicines = db.medicines.map(medicineDto);
  return {
    range,
    date_from: dates[0],
    date_to: today,
    trend: dates.map((date) => {
      const rows = soldOn(date);
      const { transaction_count, grand_total, units, dispensing_count } = salesTotals(rows);
      return { date, transactions: transaction_count, grand_total, units, dispensing_count, voided: 0, prescriptions: prescriptions.filter((rx) => rx.prescription_date === date).length };
    }),
    prescriptions: {
      total: prescriptions.length,
      draft: countOf("DRAFT"),
      active: countOf("ACTIVE"),
      partially_dispensed: countOf("PARTIALLY_DISPENSED"),
      completed: countOf("COMPLETED"),
      expired: countOf("EXPIRED"),
      cancelled: countOf("CANCELLED"),
      archived: countOf("ARCHIVED"),
      needs_attention: attention.length,
    },
    attention_prescriptions: attention.slice(0, 5),
    sales: { scope: "ALL", today: salesTotals(soldOn(today)), period: salesTotals(dates.flatMap(soldOn)) },
    recent_sales: [...db.sales].sort(newestFirst("sold_at")).slice(0, 6),
    medicines: {
      total: medicines.length,
      available: medicines.filter((row) => row.stock_qty > 0).length,
      out_of_stock: medicines.filter((row) => row.stock_qty <= 0).length,
      low_stock: medicines.filter((row) => row.availability === "LOW_STOCK").length,
    },
    patients: { total: db.patients.filter((row) => !row.is_archived).length },
  };
}

function medicineTrend(range) {
  const dates = datesOf(range);
  const series = db.medicines
    .map((medicine) => {
      const data = dates.map((date) =>
        sum(
          db.sales.filter((sale) => getWibTodayISO(sale.sold_at) === date),
          (sale) => sum(sale.items.filter((item) => item.medicine_id === medicine.id), (item) => item.qty)
        )
      );
      return { medicine_id: medicine.id, medicine_name: `${medicine.name} ${medicine.strength}`, unit: medicine.unit, total_units: sum(data, Number), data };
    })
    .filter((row) => row.total_units > 0)
    .sort((left, right) => right.total_units - left.total_units);
  return { range, date_from: dates[0], date_to: dates.at(-1), dates, available_medicines: series.map(({ data: _, ...row }) => row), series };
}

/* Rute */

const inHistory = (query, dateKey, ...names) => (row) =>
  inDates(row[dateKey], query) &&
  (!query.status || row.status === query.status) &&
  (!query.prescriptionId || row.prescription_id === query.prescriptionId) &&
  (!query.saleType || row.sale_type === query.saleType) &&
  (!query.paymentMethod || row.payments.some((payment) => payment.method === query.paymentMethod)) &&
  matches(query.search, ...names.map((name) => row[name]), ...row.items.map((item) => item.medicine_name));
const setArchived = (id, isArchived) => ok(patientDto(Object.assign(find(db.patients, id, "Pasien"), { is_archived: isArchived })));

const ROUTES = {
  "GET /auth/me": () => ok(USER),
  "GET /settings/pharmacy-profile": () => ok(PHARMACY),
  "GET /settings/consultation-fee": () => ok({ amount: CONSULTATION_FEE, updated_at: PHARMACY.updated_at }),
  "GET /units": () => ok(UNITS),
  "GET /medicine-categories": () => ok(CATEGORIES),
  "GET /doctors": ({ query }) => paged(db.doctors.filter((doctor) => matches(query.search, doctor.name, doctor.license_no)), query),

  "GET /patients": ({ query }) =>
    paged(
      db.patients
        .filter((row) => row.is_archived === (query.archived === "true") && matches(query.search, row.name, row.medical_record_no, row.phone))
        .map((row) => patientDto(row, false)),
      query
    ),
  "GET /patients/:id": ({ id }) => ok(patientDto(find(db.patients, id, "Pasien"))),
  "GET /patients/:id/prescriptions": ({ id, query }) => listPrescriptions({ ...query, patientId: id }),
  "POST /patients": ({ body }) => {
    const no = db.patients.length + 1;
    const patient = savePatient({ id: `mock-pasien-${no}`, medical_record_no: `RM-${String(no).padStart(6, "0")}`, is_archived: false }, body);
    db.patients.push(patient);
    return ok(patientDto(patient));
  },
  "PATCH /patients/:id": ({ id, body }) => ok(patientDto(savePatient(find(db.patients, id, "Pasien"), body))),
  "POST /patients/:id/archive": ({ id }) => setArchived(id, true),
  "POST /patients/:id/restore": ({ id }) => setArchived(id, false),

  "GET /medicines": ({ query }) =>
    paged(
      db.medicines
        .map(medicineDto)
        .filter(
          (row) =>
            (!query.availability || query.availability === "ALL" || (query.availability === "AVAILABLE" ? row.stock_qty > 0 : row.availability === query.availability)) &&
            (!query.categoryId || row.category_id === query.categoryId) &&
            matches(query.search, row.name, row.strength, row.sku)
        ),
      query
    ),
  "GET /medicines/:id": ({ id }) => ok(medicineDto(find(db.medicines, id, "Obat"))),

  "GET /prescriptions": ({ query }) => listPrescriptions(query),
  "POST /prescriptions": ({ body }) => ok(createPrescription(body)),
  "GET /prescriptions/:id": ({ id }) => ok(prescriptionDto(find(db.prescriptions, id, "Resep"))),
  "PATCH /prescriptions/:id": ({ id, body }) => ok(updatePrescription(id, body)),
  "POST /prescriptions/:id/cancel": ({ id, body }) =>
    ok(changePrescription(id, {}, (rx) => Object.assign(rx, { status: "CANCELLED", cancel_reason: body.reason }))),
  "POST /prescriptions/:id/archive": ({ id }) => ok(changePrescription(id, {}, (rx) => Object.assign(rx, { status: "ARCHIVED" }))),
  "POST /prescriptions/:id/restore": ({ id }) => ok(changePrescription(id, {}, (rx) => Object.assign(rx, { status: "ACTIVE" }))),
  "GET /prescriptions/:id/continuation-suggestions": ({ id }) => ok(continuation(id)),
  "GET /dosage-instructions": ({ query }) => ok(dosages().filter((row) => !row.removed && matches(query.q, row.instruction_text))),
  "POST /dosage-instructions": ({ body }) => {
    const known = dosages().find((row) => row.instruction_text.toLowerCase() === body.instructionText.toLowerCase());
    if (known) return ok(Object.assign(known, { removed: false }));
    const created = { id: nextId("aturan-pakai", dosages()), instruction_text: body.instructionText };
    db.dosages.push(created);
    return ok(created);
  },
  "POST /dosage-instructions/:id/delete": ({ id }) => {
    find(dosages(), id, "Aturan pakai").removed = true;
    return ok({ id });
  },
  "GET /dosage-instructions/suggestions": ({ query }) => {
    const known = new Map();
    for (const item of db.prescriptions.flatMap((rx) => rx.items)) if (item.dosage_instruction) known.set(item.dosage_instruction, (known.get(item.dosage_instruction) ?? 0) + 1);
    return ok([...known].filter(([text]) => matches(query.q, text)).map(([instruction_text, usage_count]) => ({ instruction_text, usage_count })));
  },
  "POST /prescriptions/:id/dispense-quote": ({ id, body }) => ok(quoteDispense(id, body)),
  "POST /prescriptions/:id/dispense": ({ id, body }) => ok(dispense(id, body)),

  "GET /dispensing-events": ({ query }) =>
    paged(db.events.filter(inHistory(query, "dispensed_at", "patient_name", "medical_record_no", "prescription_no", "receipt_no")).sort(newestFirst("dispensed_at")), query),
  "GET /sales": ({ query }) =>
    paged(db.sales.filter(inHistory(query, "sold_at", "receipt_no", "patient_name", "prescription_no")).sort(newestFirst("sold_at")), query),
  "GET /sales/:id/receipt-data": ({ id }) => {
    const sale = find(db.sales, id, "Transaksi");
    return ok(document(sale, sale));
  },
  "GET /dispensing-events/:id/apograph-data": ({ id }) => ok(apograph(id)),
  "GET /prescriptions/:id/print-data": ({ id }) => {
    const prescription = prescriptionDto(find(db.prescriptions, id, "Resep"));
    return ok(document(prescription, { doctor: find(db.doctors, prescription.doctor_id, "Dokter"), patient: find(db.patients, prescription.patient_id, "Pasien"), prescription }));
  },
  "POST /document-prints": () => ok({ previous_prints: 0 }),

  "GET /dashboard/summary": ({ query }) => ok(dashboard(query.range ?? "7d")),
  "GET /dashboard/medicine-trend": ({ query }) => ok(medicineTrend(query.range ?? "7d")),
};

const PATTERNS = Object.entries(ROUTES).map(([route, handle]) => ({ pattern: new RegExp(`^${route.replace(":id", "([^/]+)")}$`), handle }));

export async function mockRequest({ method = "GET", path, query = {}, body = {} }) {
  load();
  for (const { pattern, handle } of PATTERNS) {
    const match = pattern.exec(`${method} ${path}`);
    if (!match) continue;
    const before = JSON.stringify(db);
    try {
      const result = handle({ id: match[1], query: query ?? {}, body: body ?? {} });
      if (method !== "GET") save();
      // Salinan, seperti jawaban server: layar tidak boleh ikut mengubah isi "database".
      return structuredClone(result);
    } catch (error) {
      db = JSON.parse(before);
      if (error instanceof Refusal) return fail(error.code, error.message, { status: 409 });
      throw error;
    }
  }
  return fail("NOT_IN_DEMO", "Bagian ini tidak ada di mode demo. Jalankan aplikasi dengan server untuk memakainya.");
}

export function resetMock() {
  localStorage.removeItem(STORAGE_KEY);
  db = null;
  load();
}

export function startMockSession() {
  load();
  session.startDemo(USER);
}
