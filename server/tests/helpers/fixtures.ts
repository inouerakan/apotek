import { randomBytes } from "node:crypto";
import type { Reply, Session, TestApp } from "./app.js";

/** Semua data di sini fiktif dan dibuat ulang untuk setiap tes. */
export const unique = (label: string) => `${label} ${randomBytes(3).toString("hex").toUpperCase()}`;

export function ok(reply: Reply): any {
  if (!reply.body?.ok) throw new Error(`Respons gagal ${reply.status}: ${JSON.stringify(reply.body)}`);
  return reply.body.data;
}

export async function unitId(session: Session, code = "Tab"): Promise<string> {
  const units = ok(await session.get("/units")) as { id: string; code: string }[];
  return units.find((unit) => unit.code === code)!.id;
}

export const createPatient = async (session: Session, input: Record<string, unknown> = {}) =>
  ok(await session.post("/patients", { name: unique("Pasien Uji"), ...input }));

export const createDoctor = async (session: Session, input: Record<string, unknown> = {}) =>
  ok(await session.post("/doctors", { name: unique("dr. Uji"), licenseNo: "SIP-UJI-001", ...input }));

export async function createMedicine(
  session: Session,
  options: { price?: number; cost?: number; unit?: string; name?: string; minStock?: number } = {},
) {
  const medicine = ok(
    await session.post("/medicines", {
      name: options.name ?? unique("Obat Uji"),
      baseUnitId: await unitId(session, options.unit),
      minStock: options.minStock ?? 0,
      purchaseOrderType: "REGULAR",
    }),
  );
  if (options.price !== undefined) {
    const cost = options.cost ?? 0;
    ok(
      await session.patch(`/medicines/${medicine.id}/pricing`, {
        purchaseCost: cost,
        markupMode: "NOMINAL",
        markupValue: options.price - cost,
      }),
    );
  }
  return medicine;
}

export interface StockInput {
  medicineId: string;
  qty: number | string;
  cost?: number;
  expiry?: string | null;
  batchNo?: string;
}

/** Tanggal yang tidak pernah terlewati jam tes. */
export const FAR_EXPIRY = "2035-12-31";

/** Surat pesanan yang sudah dikirim, cukup untuk semua `lines`. Hasilnya: ID baris surat untuk setiap obat. */
export async function orderedItems(session: Session, supplierId: string, lines: { medicineId: string; unitId?: string; qty: number | string }[]) {
  const totals = new Map<string, { medicineId: string; unitId?: string; quantity: number }>();
  for (const { medicineId, unitId, qty } of lines) {
    const line = totals.get(medicineId) ?? { medicineId, unitId, quantity: 0 };
    totals.set(medicineId, { ...line, quantity: line.quantity + Number(qty) });
  }
  const items = [...totals.values()];
  const draft = ok(
    await session.submit("/purchase-orders", { source: "DIGITAL", orderType: "REGULAR", supplierId, orderDate: "2026-06-01", items }),
  );
  const order = ok(await session.post(`/purchase-orders/${draft.id}/order`, { expectedVersion: draft.version }));
  return new Map<string, string>(order.items.map((item: { id: string; medicine_id: string }) => [item.medicine_id, item.id]));
}

export const createSupplier = async (session: Session, name = unique("PBF Uji")): Promise<string> =>
  ok(await session.post("/suppliers", { name })).id;

/** Faktur draf beserta surat pesanan yang mendasarinya. */
export async function draftInvoice(session: Session, items: StockInput[], extra: Record<string, unknown> = {}) {
  const supplierId = await createSupplier(session);
  const ordered = await orderedItems(session, supplierId, items);
  return ok(
    await session.post("/purchase-invoices", {
      purchaseDate: "2026-06-15",
      supplierId,
      items: items.map(({ medicineId, qty, cost = 1_000, expiry, batchNo }) => ({
        medicineId,
        quantity: qty,
        unitCost: cost,
        expiryDate: expiry ?? FAR_EXPIRY,
        batchNo,
        purchaseOrderItemId: ordered.get(medicineId),
      })),
      ...extra,
    }),
  );
}

/** Stok masuk lewat jalur yang sama dengan pengguna: faktur dibuat lalu diposting. */
export async function receiveStock(session: Session, ...items: StockInput[]) {
  const draft = await draftInvoice(session, items);
  return ok(await session.submit(`/purchase-invoices/${draft.id}/post`));
}

export const stockOf = async (session: Session, medicineId: string): Promise<number> =>
  ok(await session.get(`/medicines/${medicineId}`)).stock_qty;

export const batchesOf = async (session: Session, medicineId: string): Promise<any[]> =>
  ok(await session.get(`/inventory/batches?medicineId=${medicineId}&pageSize=100`));

/** Akun dokter yang sudah terhubung ke profil dokternya. */
export async function linkedDoctor(t: TestApp, admin: Session) {
  const session = await t.as("DOCTOR");
  const profile = await createDoctor(admin, { userId: session.userId });
  return { session, id: profile.id as string, name: profile.name as string };
}

export const createPrescription = async (session: Session, input: Record<string, unknown>) =>
  ok(await session.post("/prescriptions", input));

export interface CartLine {
  medicineId: string;
  quantity: number | string;
  discountAmount?: number;
}

/** Penjualan retail tunai; uang diterima dilebihkan supaya selalu cukup kecuali tes menentukannya sendiri. */
export const cashSale = (items: CartLine[], extra: Record<string, unknown> = {}) => ({
  items,
  payments: [{ method: "CASH", amount: 10_000_000 }],
  ...extra,
});

export const sell = async (session: Session, items: CartLine[], extra?: Record<string, unknown>) =>
  ok(await session.submit("/sales", cashSale(items, extra)));

/** Obat siap jual: sudah berharga dan berstok. */
export async function stockedMedicine(session: Session, qty: number, options: Parameters<typeof createMedicine>[1] = {}) {
  const medicine = await createMedicine(session, { cost: 1_000, price: 1_500, ...options });
  await receiveStock(session, { medicineId: medicine.id, qty, cost: options.cost ?? 1_000 });
  return medicine;
}
