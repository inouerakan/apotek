import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestApp, type Reply, type Session, type TestApp } from "../helpers/app.js";
import { createPatient, createPrescription, linkedDoctor, ok, stockedMedicine } from "../helpers/fixtures.js";

let t: TestApp;
let pharmacist: Session;
let cashier: Session;
let paths: { receipt: string; apograph: string; prescription: string };
let numbers: { receipt: string; prescription: string };

beforeAll(async () => {
  t = await createTestApp();
  const admin = await t.as("ADMIN");
  [pharmacist, cashier] = [await t.as("PHARMACIST"), await t.as("CASHIER")];
  const doctor = await linkedDoctor(t, admin);
  const patient = await createPatient(pharmacist);
  const medicines = await Promise.all([1, 2].map(() => stockedMedicine(pharmacist, 100, { cost: 1_000, price: 1_500 })));
  const rx = await createPrescription(doctor.session, {
    patientId: patient.id,
    notes: "Kontrol ulang bila keluhan menetap.",
    items: medicines.map((medicine) => ({ medicineId: medicine.id, quantityPrescribed: 10, dosageInstruction: "3 x 1 sesudah makan" })),
  });
  const given = ok(
    await cashier.submit(`/prescriptions/${rx.id}/dispense`, {
      expectedVersion: rx.version,
      items: [{ prescriptionItemId: rx.items[0].id, quantity: 6 }],
      payments: [{ method: "CASH", amount: 100_000 }],
    }),
  );
  numbers = { receipt: given.sale.receipt_no, prescription: rx.prescription_no };
  paths = {
    receipt: `/sales/${given.sale.id}/receipt-pdf`,
    apograph: `/dispensing-events/${given.dispensing_event_id}/apograph-pdf`,
    prescription: `/prescriptions/${rx.id}/print-pdf`,
  };
});
afterAll(() => t.close());

/** Ukuran halaman pertama dalam mm. */
function pageOf(reply: Reply) {
  const [, width, height] = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(reply.raw.toString("latin1"))!;
  return [width, height].map((points) => Math.round((Number(points) * 25.4) / 72));
}

describe("dokumen PDF", () => {
  it("membuat struk selebar kertasnya, dan dua surat berukuran A4", async () => {
    const receipt = await cashier.get(paths.receipt);
    expect(receipt).toMatchObject({
      status: 200,
      headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="struk-${numbers.receipt}.pdf"` },
    });
    expect(receipt.raw.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pageOf(receipt)[0]).toBe(80);

    const apograph = await cashier.get(paths.apograph);
    expect(apograph.headers["content-disposition"]).toContain(`salinan-resep-${numbers.prescription}-1.pdf`);
    expect(pageOf(apograph)).toEqual([210, 297]);
    expect(pageOf(await pharmacist.get(paths.prescription))).toEqual([210, 297]);
  });

  it("memeriksa izin yang sama dengan datanya", async () => {
    expect((await cashier.get(paths.prescription)).status).toBe(403);
    const otherDoctor = await t.as("DOCTOR");
    for (const path of Object.values(paths)) expect((await otherDoctor.get(path)).status).not.toBe(200);
    expect((await pharmacist.get(`/sales/${randomUUID()}/receipt-pdf`)).status).toBe(404);
  });

  it("memakai logo yang sama dengan aplikasi", () => {
    const [server, app] = ["../../assets/logo.jpg", "../../../src/assets/images/logo.jpg"].map((path) => readFileSync(new URL(path, import.meta.url)));
    expect(server!.equals(app!)).toBe(true);
  });
});
