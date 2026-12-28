import { randomBytes } from "node:crypto";
import type { Reply, Session } from "./app.js";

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
