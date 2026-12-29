import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { requirePermission, type Context } from "../../common/context.js";
import { defineRoutes } from "../../common/route.js";
import { idParams, uuid } from "../../common/validation.js";
import { documentPrints } from "../../db/schema/index.js";
import { apographData } from "../dispensing/dispensing.service.js";
import { printData } from "../prescriptions/prescriptions.service.js";
import { receiptData } from "../sales/sales.service.js";
import { apographPdf, prescriptionPdf, receiptPdf } from "./document-pdf.js";
import { DOCUMENT_TYPES, type DocumentType } from "./document-prints.js";

/** Membaca datanya dulu: hanya dokumen yang boleh dibuka pengguna yang bisa dicatat sebagai tercetak. */
function readDocument(ctx: Context, type: DocumentType, id: string) {
  switch (type) {
    case "PRESCRIPTION":
      return printData(ctx, id);
    case "APOGRAPH":
      requirePermission(ctx, "dispensing.read");
      return apographData(ctx, id);
    case "RECEIPT":
      requirePermission(ctx, "sales.read");
      return receiptData(ctx, id);
  }
}

const sendPdf = (reply: FastifyReply, { fileName, content }: { fileName: string; content: Buffer }) =>
  reply.type("application/pdf").header("content-disposition", `attachment; filename="${fileName}"`).send(content);

export function documentRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Dokumen cetak");
  route({
    method: "GET",
    url: "/sales/:id/receipt-pdf",
    access: "sales.read",
    summary: "Struk sebagai PDF kertas gulung",
    params: idParams,
    handler: async ({ ctx, params, reply }) => sendPdf(reply, await receiptPdf(await receiptData(ctx, params.id))),
  });
  route({
    method: "GET",
    url: "/dispensing-events/:id/apograph-pdf",
    access: "dispensing.read",
    summary: "Salinan resep sebagai PDF A4",
    params: idParams,
    handler: async ({ ctx, params, reply }) => sendPdf(reply, await apographPdf(await apographData(ctx, params.id))),
  });
  route({
    method: "GET",
    url: "/prescriptions/:id/print-pdf",
    access: { anyOf: ["prescriptions.read.all", "prescriptions.read.own"] },
    summary: "Surat resep sebagai PDF A4",
    params: idParams,
    handler: async ({ ctx, params, reply }) => sendPdf(reply, await prescriptionPdf(await printData(ctx, params.id))),
  });
  route({
    method: "POST",
    url: "/document-prints",
    access: { anyOf: ["sales.read", "dispensing.read", "prescriptions.read.all", "prescriptions.read.own"] },
    summary: "Mencatat pencetakan dokumen, sebagai penanda cetak ulang",
    body: z.strictObject({ documentType: z.enum(DOCUMENT_TYPES), referenceId: uuid }),
    status: 201,
    handler: async ({ ctx, body }) => {
      const { previous_prints } = await readDocument(ctx, body.documentType, body.referenceId);
      await ctx.db.insert(documentPrints).values({ ...body, printedBy: ctx.actor.userId, printedAt: ctx.now });
      return { print_no: previous_prints + 1, is_reprint: previous_prints > 0, printed_at: ctx.now };
    },
  });
}
