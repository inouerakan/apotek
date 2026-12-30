import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { defineRoutes } from "../../common/route.js";
import { idParams, pagination } from "../../common/validation.js";
import { findPatient } from "../patients/patients.service.js";
import * as schemas from "./prescriptions.schemas.js";
import * as service from "./prescriptions.service.js";

/** Kasir (`dispensing.create`) ikut membaca, tetapi hanya resep yang siap diserahkan. */
const READ = { anyOf: ["prescriptions.read.all", "prescriptions.read.own", "dispensing.create"] } as const;
const READ_FULL = { anyOf: ["prescriptions.read.all", "prescriptions.read.own"] } as const;
const WRITE = { anyOf: ["prescriptions.update.any", "prescriptions.update.own"] } as const;

export function prescriptionRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Resep");
  route({
    method: "GET",
    url: "/prescriptions",
    access: READ,
    summary: "Daftar resep sesuai lingkup akses pengguna",
    query: schemas.listPrescriptionsQuery,
    handler: ({ ctx, query }) => service.listPrescriptions(ctx, query),
  });
  route({
    method: "GET",
    url: "/patients/:id/prescriptions",
    access: READ,
    summary: "Riwayat resep seorang pasien",
    params: idParams,
    query: z.strictObject(pagination),
    handler: async ({ ctx, params, query }) => {
      await findPatient(ctx.db, params.id);
      return service.listPrescriptions(ctx, { ...query, patientId: params.id });
    },
  });
  route({
    method: "GET",
    url: "/prescriptions/:id",
    access: READ,
    summary: "Detail resep",
    params: idParams,
    handler: ({ ctx, params }) => service.readPrescription(ctx, ctx.db, params.id),
  });
  route({
    method: "POST",
    url: "/prescriptions",
    access: "prescriptions.create",
    summary: "Membuat resep; stok tidak berubah",
    body: schemas.createPrescriptionBody,
    status: 201,
    handler: ({ ctx, body }) => service.createPrescription(ctx, body),
  });
  route({
    method: "PATCH",
    url: "/prescriptions/:id",
    access: WRITE,
    summary: "Mengubah resep dengan pemeriksaan versi",
    params: idParams,
    body: schemas.updatePrescriptionBody,
    handler: ({ ctx, params, body }) => service.updatePrescription(ctx, params.id, body),
  });
  route({
    method: "POST",
    url: "/prescriptions/:id/items/:itemId/link-medicine",
    access: "prescriptions.update.any",
    summary: "Menghubungkan obat yang ditulis manual ke master",
    params: schemas.itemParams,
    body: schemas.linkMedicineBody,
    handler: ({ ctx, params, body }) => service.linkMedicine(ctx, params.id, params.itemId, body),
  });
  route({
    method: "PATCH",
    url: "/prescriptions/:id/consultation-fee",
    access: "consultation_fee.waive",
    summary: "Mengubah atau membebaskan biaya konsultasi yang belum ditagih",
    params: idParams,
    body: schemas.consultationFeeBody,
    handler: ({ ctx, params, body }) => service.changeConsultationFee(ctx, params.id, body),
  });
  route({
    method: "POST",
    url: "/prescriptions/:id/archive",
    access: "prescriptions.archive",
    summary: "Mengarsipkan resep",
    params: idParams,
    handler: ({ ctx, params }) => service.archivePrescription(ctx, params.id),
  });
  route({
    method: "POST",
    url: "/prescriptions/:id/restore",
    access: "prescriptions.archive",
    summary: "Mengembalikan resep dari arsip",
    params: idParams,
    handler: ({ ctx, params }) => service.restorePrescription(ctx, params.id),
  });
  route({
    method: "POST",
    url: "/prescriptions/:id/cancel",
    access: "prescriptions.cancel",
    summary: "Membatalkan resep yang obatnya belum diserahkan",
    params: idParams,
    body: schemas.cancelBody,
    handler: ({ ctx, params, body }) => service.cancelPrescription(ctx, params.id, body.reason),
  });
  route({
    method: "GET",
    url: "/prescriptions/:id/print-data",
    access: READ_FULL,
    summary: "Data surat resep",
    params: idParams,
    handler: ({ ctx, params }) => service.printData(ctx, params.id),
  });
  route({
    method: "GET",
    url: "/prescriptions/:id/continuation-suggestions",
    access: "prescriptions.create",
    summary: "Bahan resep periode berikutnya; tidak membuat resep",
    params: idParams,
    handler: ({ ctx, params }) => service.continuationSuggestions(ctx, params.id),
  });
  route({
    method: "GET",
    url: "/dosage-instructions/suggestions",
    access: "prescriptions.create",
    summary: "Saran teks aturan pakai dari daftar global dan riwayat",
    query: schemas.suggestionsQuery,
    handler: ({ ctx, query }) => service.suggestInstructions(ctx, query.q),
  });
  route({
    method: "GET",
    url: "/dosage-instructions",
    access: { anyOf: ["medicines.read", "prescriptions.create"] },
    summary: "Daftar global aturan pakai",
    query: schemas.suggestionsQuery,
    handler: ({ ctx, query }) => service.listGlobalInstructions(ctx, query.q),
  });
  route({
    method: "POST",
    url: "/dosage-instructions",
    access: { anyOf: ["medicines.create", "medicines.update", "prescriptions.create"] },
    summary: "Menambahkan aturan pakai global",
    body: schemas.dosageInstructionBody,
    status: 201,
    handler: ({ ctx, body }) => service.createGlobalInstruction(ctx, body.instructionText),
  });
  route({
    method: "POST",
    url: "/dosage-instructions/:id/delete",
    access: { anyOf: ["medicines.create", "medicines.update"] },
    summary: "Menghapus aturan pakai global",
    params: idParams,
    handler: ({ ctx, params }) => service.deleteGlobalInstruction(ctx, params.id),
  });
}
