import type { FastifyInstance, FastifyReply } from "fastify";
import { defineRoutes } from "../../common/route.js";
import { idParams } from "../../common/validation.js";
import { activeSettings } from "../pharmacy-settings/pharmacy-settings.service.js";
import { MAX_ATTACHMENT_BYTES } from "./attachment-check.js";
import { orderLetterPdf } from "./order-letter-pdf.js";
import { sampleLetter } from "./order-letter.js";
import * as attachments from "./purchase-orders.attachments.js";
import * as schemas from "./purchase-orders.schemas.js";
import * as service from "./purchase-orders.service.js";

const sendFile = (reply: FastifyReply, type: string, fileName: string, content: Buffer) =>
  reply.type(type).header("content-disposition", `attachment; filename="${fileName}"`).send(content);

export function purchaseOrderRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Surat pesanan");
  route({
    method: "GET",
    url: "/purchase-orders",
    access: "purchase_orders.read",
    summary: "Daftar surat pesanan digital dan manual",
    query: schemas.listOrdersQuery,
    handler: ({ ctx, query }) => service.listOrders(ctx, query),
  });
  route({
    method: "GET",
    url: "/purchase-orders/:id",
    access: "purchase_orders.read",
    summary: "Detail surat: baris, jumlah diterima, lampiran, revisi, dan faktur yang ditautkan",
    params: idParams,
    handler: ({ ctx, params }) => service.readOrder(ctx.db, params.id),
  });
  route({
    method: "GET",
    url: "/purchase-orders/:id/history",
    access: "purchase_orders.read",
    summary: "Riwayat perubahan satu surat",
    params: idParams,
    handler: ({ ctx, params }) => service.orderHistory(ctx, params.id),
  });
  route({
    method: "POST",
    url: "/purchase-orders",
    access: "purchase_orders.create",
    summary: "Membuat draf surat digital, atau mencatat surat manual; stok tidak berubah",
    body: schemas.createOrderBody,
    status: 201,
    idempotent: true,
    handler: ({ ctx, body, idempotency }) => service.createOrder(ctx, body, idempotency),
  });
  route({
    method: "PATCH",
    url: "/purchase-orders/:id",
    access: "purchase_orders.create",
    summary: "Mengganti isi surat yang belum diajukan atau belum diverifikasi",
    params: idParams,
    body: schemas.updateOrderBody,
    handler: ({ ctx, params, body }) => service.updateOrder(ctx, params.id, body),
  });
  route({
    method: "POST",
    url: "/purchase-orders/:id/submit",
    access: "purchase_orders.create",
    summary: "Mengajukan draf untuk disahkan; isinya terkunci",
    params: idParams,
    body: schemas.transitionBody,
    handler: ({ ctx, params, body }) => service.submitOrder(ctx, params.id, body.expectedVersion),
  });
  route({
    method: "POST",
    url: "/purchase-orders/:id/return",
    access: { anyOf: ["purchase_orders.create", "purchase_orders.approve"] },
    summary: "Mengembalikan surat yang diajukan menjadi draf",
    params: idParams,
    body: schemas.reasonedBody,
    handler: ({ ctx, params, body }) => service.returnOrder(ctx, params.id, body.expectedVersion, body.reason),
  });
  route({
    method: "POST",
    url: "/purchase-orders/:id/approve",
    access: "purchase_orders.approve",
    summary: "Mengesahkan surat digital, atau memverifikasi surat manual terhadap lampirannya",
    params: idParams,
    body: schemas.transitionBody,
    handler: ({ ctx, params, body }) => service.approveOrder(ctx, params.id, body.expectedVersion),
  });
  route({
    method: "POST",
    url: "/purchase-orders/:id/order",
    access: "purchase_orders.create",
    summary: "Menandai surat sudah dikirim ke PBF",
    params: idParams,
    body: schemas.transitionBody,
    handler: ({ ctx, params, body }) => service.markOrdered(ctx, params.id, body.expectedVersion),
  });
  route({
    method: "POST",
    url: "/purchase-orders/:id/revise",
    access: "purchase_orders.approve",
    summary: "Membuka surat yang sudah disahkan sebagai revisi baru; isi lama tetap tersimpan",
    params: idParams,
    body: schemas.reasonedBody,
    handler: ({ ctx, params, body }) => service.reviseOrder(ctx, params.id, body.expectedVersion, body.reason),
  });
  route({
    method: "POST",
    url: "/purchase-orders/:id/cancel",
    access: { anyOf: ["purchase_orders.create", "purchase_orders.approve"] },
    summary: "Membatalkan surat yang belum menerima barang; surat yang sudah disahkan butuh hak mengesahkan",
    params: idParams,
    body: schemas.reasonedBody,
    handler: ({ ctx, params, body }) => service.cancelOrder(ctx, params.id, body.expectedVersion, body.reason),
  });
  route({
    method: "GET",
    url: "/purchase-orders/:id/letter",
    access: "purchase_orders.read",
    summary: "Isi surat digital untuk pratinjau dan cetak",
    params: idParams,
    query: schemas.letterQuery,
    handler: ({ ctx, params, query }) => service.orderLetter(ctx, params.id, query.revision),
  });
  route({
    method: "GET",
    url: "/purchase-orders/:id/letter-pdf",
    access: "purchase_orders.read",
    summary: "Surat digital sebagai PDF A4",
    params: idParams,
    query: schemas.letterQuery,
    handler: async ({ ctx, params, query, reply }) => {
      const { fileName, content } = await orderLetterPdf(await service.orderLetter(ctx, params.id, query.revision));
      return sendFile(reply, "application/pdf", fileName, content);
    },
  });
  route({
    method: "POST",
    url: "/purchase-orders/:id/attachments",
    access: "purchase_orders.create",
    summary: "Mengunggah foto atau PDF surat; berkas asli disimpan tanpa diubah",
    params: idParams,
    body: schemas.attachmentBody,
    status: 201,
    // Base64 memperbesar isi sepertiganya.
    bodyLimit: Math.ceil(MAX_ATTACHMENT_BYTES / 3) * 4 + 4096,
    handler: ({ ctx, params, body }) => attachments.addAttachment(ctx, params.id, body),
  });
  route({
    method: "GET",
    url: "/purchase-orders/:id/attachments/:attachmentId",
    access: "purchase_orders.read",
    summary: "Mengunduh berkas asli sebuah lampiran",
    params: schemas.attachmentParams,
    handler: async ({ ctx, params, reply }) => {
      const { mimeType, fileName, content } = await attachments.readAttachment(ctx, params.id, params.attachmentId);
      return sendFile(reply, mimeType, fileName, content);
    },
  });
  route({
    method: "POST",
    url: "/purchase-orders/:id/attachments/:attachmentId/remove",
    access: "purchase_orders.create",
    summary: "Melepas lampiran yang salah unggah; isinya tetap tersimpan",
    params: schemas.attachmentParams,
    body: schemas.removeAttachmentBody,
    handler: ({ ctx, params, body }) => attachments.removeAttachment(ctx, params.id, params.attachmentId, body.reason),
  });
  route({
    method: "GET",
    url: "/purchase-order-templates/:type",
    access: "purchase_orders.read",
    summary: "Contoh satu format surat dengan identitas apotek dan data fiktif",
    params: schemas.templateParams,
    handler: async ({ ctx, params }) => sampleLetter(await activeSettings(ctx.db), params.type, ctx.today),
  });
  route({
    method: "GET",
    url: "/purchase-order-templates/:type/pdf",
    access: "purchase_orders.read",
    summary: "Contoh format surat sebagai PDF bertanda SAMPLE",
    params: schemas.templateParams,
    handler: async ({ ctx, params, reply }) => {
      const { fileName, content } = await orderLetterPdf(sampleLetter(await activeSettings(ctx.db), params.type, ctx.today));
      return sendFile(reply, "application/pdf", fileName, content);
    },
  });
}
