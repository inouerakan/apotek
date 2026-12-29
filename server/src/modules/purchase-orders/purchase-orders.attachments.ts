import { createHash } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { audit } from "../../common/audit.js";
import type { Context } from "../../common/context.js";
import { AppError, invalid, notFound } from "../../common/errors.js";
import { inTransaction, type Tx } from "../../db/client.js";
import { purchaseOrderAttachments, purchaseOrders } from "../../db/schema/index.js";
import { EXTENSIONS, inspectAttachment, type AttachmentType } from "./attachment-check.js";
import type { AttachmentInput } from "./purchase-orders.schemas.js";
import { lockOrder, readOrder } from "./purchase-orders.service.js";

const MAX_PER_ORDER = 10;
const a = purchaseOrderAttachments;

const activeOf = (orderId: string) => and(eq(a.purchaseOrderId, orderId), isNull(a.removedAt));

/** Nama berkas hanya keterangan; jalur dan karakter kendali dari perangkat pengirim dibuang. */
const cleanName = (name: string) =>
  name
    .split(/[\\/]/)
    .pop()!
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .trim() || "lampiran";

function decode(contentBase64: string) {
  const content = Buffer.from(contentBase64, "base64");
  if (content.toString("base64") !== contentBase64) throw invalid("Isi berkas tidak terkirim utuh. Coba unggah lagi.");
  return content;
}

/**
 * Menyimpan berkas asli apa adanya. Boleh kapan saja, termasuk surat balasan PBF setelah surat dibatalkan.
 * Berkas yang isinya sama tidak disimpan dua kali, jadi pengiriman ulang aman.
 */
export async function addAttachment(ctx: Context, orderId: string, input: AttachmentInput) {
  const content = decode(input.contentBase64);
  const mimeType = inspectAttachment(content);
  const sha256 = createHash("sha256").update(content).digest("hex");
  return inTransaction(ctx.db, async (tx) => {
    await lockOrder(tx, orderId);
    const existing = await tx.select({ sha256: a.sha256 }).from(a).where(activeOf(orderId));
    if (existing.some((attachment) => attachment.sha256 === sha256)) return readOrder(tx, orderId);
    if (existing.length >= MAX_PER_ORDER) throw invalid(`Maksimal ${MAX_PER_ORDER} lampiran per surat.`);
    const fileName = cleanName(input.fileName);
    await tx.insert(a).values({
      purchaseOrderId: orderId,
      fileName,
      mimeType,
      sizeBytes: content.length,
      sha256,
      content,
      description: input.description ?? null,
      uploadedAt: ctx.now,
      uploadedBy: ctx.actor.userId,
    });
    await audit(tx, ctx, {
      action: "purchase_order.attach",
      entityType: "purchase_order",
      entityId: orderId,
      after: { file_name: fileName, mime_type: mimeType, size_bytes: content.length, sha256 },
    });
    return readOrder(tx, orderId);
  });
}

async function findAttachment(tx: Tx, orderId: string, attachmentId: string) {
  const [attachment] = await tx
    .select({ id: a.id, fileName: a.fileName, sha256: a.sha256, uploadedAt: a.uploadedAt })
    .from(a)
    .where(and(activeOf(orderId), eq(a.id, attachmentId)));
  if (!attachment) throw notFound("Lampiran");
  return attachment;
}

/** Melepas lampiran yang salah unggah. Isinya tetap tersimpan, hanya tidak ditampilkan lagi. */
export async function removeAttachment(ctx: Context, orderId: string, attachmentId: string, reason: string) {
  return inTransaction(ctx.db, async (tx) => {
    const order = await lockOrder(tx, orderId);
    const attachment = await findAttachment(tx, orderId, attachmentId);
    if (order.status === "CANCELLED") throw new AppError("CONFLICT", "Arsip surat yang dibatalkan tidak bisa diubah.");
    if (order.approvedAt && attachment.uploadedAt <= order.approvedAt) {
      throw new AppError("CONFLICT", "Lampiran ini menjadi dasar pengesahan, jadi tidak bisa dilepas.");
    }
    await tx
      .update(a)
      .set({ removedAt: ctx.now, removedBy: ctx.actor.userId, removeReason: reason })
      .where(eq(a.id, attachmentId));
    await audit(tx, ctx, {
      action: "purchase_order.detach",
      entityType: "purchase_order",
      entityId: orderId,
      after: { file_name: attachment.fileName, sha256: attachment.sha256 },
      reason,
    });
    return readOrder(tx, orderId);
  });
}

export async function readAttachment(ctx: Context, orderId: string, attachmentId: string) {
  const [row] = await ctx.db
    .select({ orderNo: purchaseOrders.orderNo, mimeType: a.mimeType, sha256: a.sha256, content: a.content })
    .from(a)
    .innerJoin(purchaseOrders, eq(purchaseOrders.id, a.purchaseOrderId))
    .where(and(activeOf(orderId), eq(a.id, attachmentId)));
  if (!row) throw notFound("Lampiran");
  const orderNo = row.orderNo.replace(/[^\w.-]+/g, "-");
  const extension = EXTENSIONS[row.mimeType as AttachmentType];
  return { mimeType: row.mimeType, content: row.content, fileName: `lampiran-${orderNo}-${row.sha256.slice(0, 8)}.${extension}` };
}
