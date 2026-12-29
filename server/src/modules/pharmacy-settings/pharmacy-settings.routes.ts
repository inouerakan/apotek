import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { defineRoutes } from "../../common/route.js";
import { optionalText, requiredText, rupiah } from "../../common/validation.js";
import * as service from "./pharmacy-settings.service.js";

const profileBody = z.strictObject({
  pharmacyName: requiredText("Nama apotek", 120).optional(),
  address: optionalText("Alamat", 300),
  city: optionalText("Kota", 80),
  phone: optionalText("Telepon", 40),
  siaNo: optionalText("Nomor SIA", 80),
  pharmacistName: optionalText("Nama apoteker", 120),
  sipaNo: optionalText("Nomor SIPA", 80),
  receiptFooter: optionalText("Footer struk", 300),
  receiptPaperWidth: z.union([z.literal(58), z.literal(80)], "Lebar kertas harus 58 atau 80 mm.").optional(),
});
const feeBody = z.strictObject({ amount: rupiah("Biaya konsultasi") });

export function pharmacySettingsRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Pengaturan apotek");
  route({
    method: "GET",
    url: "/settings/pharmacy-profile",
    access: "authenticated",
    summary: "Profil apotek untuk kop dokumen",
    handler: ({ ctx }) => service.getProfile(ctx),
  });
  route({
    method: "PATCH",
    url: "/settings/pharmacy-profile",
    access: "settings.pharmacy.manage",
    summary: "Mengubah profil apotek dan format struk",
    body: profileBody,
    handler: ({ ctx, body }) => service.updateProfile(ctx, body),
  });
  route({
    method: "POST",
    url: "/settings/pharmacy-profile/verify-order-letters",
    access: "purchase_orders.approve",
    summary: "Menyatakan identitas apotek dan format surat pesanan sudah diperiksa apoteker",
    body: z.strictObject({ expectedUpdatedAt: z.iso.datetime("Waktu profil tidak valid.") }),
    handler: ({ ctx, body }) => service.verifyOrderLetters(ctx, body.expectedUpdatedAt),
  });
  route({
    method: "GET",
    url: "/settings/consultation-fee",
    access: "authenticated",
    summary: "Tarif konsultasi yang berlaku",
    handler: ({ ctx }) => service.getConsultationFee(ctx),
  });
  route({
    method: "PATCH",
    url: "/settings/consultation-fee",
    access: "settings.consultation_fee.manage",
    summary: "Mengubah tarif konsultasi untuk resep berikutnya",
    body: feeBody,
    handler: ({ ctx, body }) => service.updateConsultationFee(ctx, body.amount),
  });
}
