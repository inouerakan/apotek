import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requirePermission, type Context } from "../../common/context.js";
import { defineRoutes } from "../../common/route.js";
import { uuid } from "../../common/validation.js";
import { documentPrints } from "../../db/schema/index.js";
import { apographData } from "../dispensing/dispensing.service.js";
import { printData } from "../prescriptions/prescriptions.service.js";
import { receiptData } from "../sales/sales.service.js";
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

export function documentRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Dokumen cetak");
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
