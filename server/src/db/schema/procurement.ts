import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSequence,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, instant, qty, updatedAt, zero } from "../columns.js";
import { users } from "./identity.js";
import { medicines, purchaseOrderType, suppliers, units } from "./master.js";

export const purchaseOrderSource = pgEnum("purchase_order_source", ["DIGITAL", "MANUAL"]);
export const purchaseOrderStatus = pgEnum("purchase_order_status", [
  "DRAFT",
  "IN_REVIEW",
  "APPROVED",
  "RECORDED",
  "VERIFIED",
  "ORDERED",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
  "CANCELLED",
]);

export const orderRegularNoSeq = pgSequence("order_regular_no_seq");
export const orderPsychotropicNoSeq = pgSequence("order_psychotropic_no_seq");
export const orderOotNoSeq = pgSequence("order_oot_no_seq");
export const orderPrecursorNoSeq = pgSequence("order_precursor_no_seq");

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

/** Surat pesanan. Isinya hanya bisa diubah saat DRAFT atau RECORDED; sesudahnya dijaga trigger database. */
export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    id: id(),
    orderNo: text("order_no").notNull(),
    orderType: purchaseOrderType("order_type").notNull(),
    source: purchaseOrderSource("source").notNull(),
    status: purchaseOrderStatus("status").notNull(),
    supplierId: uuid("supplier_id").notNull().references(() => suppliers.id),
    orderDate: date("order_date").notNull(),
    notes: text("notes"),
    /** 0 = surat asli; bertambah setiap kali surat yang sudah disahkan dibuka lagi. */
    revision: integer("revision").notNull().default(0),
    version: integer("version").notNull().default(1),
    /** Pengesahan surat digital atau verifikasi surat manual untuk revisi yang berlaku. */
    approvedAt: instant("approved_at"),
    approvedBy: uuid("approved_by").references(() => users.id),
    orderedAt: instant("ordered_at"),
    orderedBy: uuid("ordered_by").references(() => users.id),
    cancelReason: text("cancel_reason"),
    cancelledAt: instant("cancelled_at"),
    cancelledBy: uuid("cancelled_by").references(() => users.id),
    createdAt: createdAt(),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    updatedAt: updatedAt(),
    updatedBy: uuid("updated_by").references(() => users.id),
  },
  (t) => [
    // Nomor unik per jenis surat dan tahun. Surat yang dibatalkan melepas nomornya supaya salah catat bisa diulang.
    uniqueIndex("purchase_orders_no_uq")
      .on(t.orderType, sql`extract(year from ${t.orderDate})`, sql`upper(${t.orderNo})`)
      .where(sql`${t.status} <> 'CANCELLED'`),
    index("purchase_orders_date_idx").on(t.orderDate),
    index("purchase_orders_supplier_idx").on(t.supplierId, t.status),
    check(
      "purchase_orders_status_source",
      sql`case ${t.source}
        when 'DIGITAL' then ${t.status} not in ('RECORDED', 'VERIFIED')
        else ${t.status} not in ('DRAFT', 'IN_REVIEW', 'APPROVED')
      end`,
    ),
    check(
      "purchase_orders_approved",
      sql`${t.status} in ('DRAFT', 'IN_REVIEW', 'RECORDED', 'CANCELLED') or (${t.approvedAt} is not null and ${t.approvedBy} is not null)`,
    ),
    check("purchase_orders_cancelled", sql`(${t.status} = 'CANCELLED') = (${t.cancelReason} is not null)`),
    check("purchase_orders_revision_nonneg", sql`${t.revision} >= 0`),
  ],
);

export const purchaseOrderItems = pgTable(
  "purchase_order_items",
  {
    id: id(),
    purchaseOrderId: uuid("purchase_order_id").notNull().references(() => purchaseOrders.id),
    medicineId: uuid("medicine_id").notNull().references(() => medicines.id),
    medicineNameSnapshot: text("medicine_name_snapshot").notNull(),
    activeSubstanceSnapshot: text("active_substance_snapshot"),
    dosageFormSnapshot: text("dosage_form_snapshot"),
    strengthSnapshot: text("strength_snapshot"),
    unitId: uuid("unit_id").notNull().references(() => units.id),
    unitLabelSnapshot: text("unit_label_snapshot").notNull(),
    baseUnitLabelSnapshot: text("base_unit_label_snapshot").notNull(),
    qty: qty("qty").notNull(),
    toBaseFactor: qty("to_base_factor").notNull(),
    baseQty: qty("base_qty").notNull(),
    /** Jumlah dari faktur terposting yang ditautkan. Berubah hanya bersama posting, void, atau tautan faktur. */
    receivedBaseQty: qty("received_base_qty").notNull().default(zero),
    notes: text("notes"),
    sortOrder: integer("sort_order").notNull(),
  },
  (t) => [
    uniqueIndex("purchase_order_items_medicine_uq").on(t.purchaseOrderId, t.medicineId),
    index("purchase_order_items_medicine_idx").on(t.medicineId),
    check("purchase_order_items_positive", sql`${t.qty} > 0 and ${t.baseQty} > 0 and ${t.toBaseFactor} > 0`),
    check(
      "purchase_order_items_received_range",
      sql`${t.receivedBaseQty} >= 0 and ${t.receivedBaseQty} <= ${t.baseQty}`,
    ),
  ],
);

/** Isi surat pada saat disahkan, satu baris per revisi. Append-only. */
export const purchaseOrderDocuments = pgTable(
  "purchase_order_documents",
  {
    id: id(),
    purchaseOrderId: uuid("purchase_order_id").notNull().references(() => purchaseOrders.id),
    revision: integer("revision").notNull(),
    contentJson: jsonb("content_json").notNull(),
    /** Identitas apotek dan format surat belum diverifikasi apoteker saat surat ini disahkan. */
    isSample: boolean("is_sample").notNull(),
    approvedAt: instant("approved_at").notNull(),
    approvedBy: uuid("approved_by").notNull().references(() => users.id),
  },
  (t) => [uniqueIndex("purchase_order_documents_revision_uq").on(t.purchaseOrderId, t.revision)],
);

/**
 * Berkas asli tanpa diubah, disimpan di database supaya ikut backup dan restore yang sudah ada.
 * shortcut: setiap backup memuat semua lampiran, pindahkan ke penyimpanan berkas bila totalnya mencapai beberapa GB.
 */
export const purchaseOrderAttachments = pgTable(
  "purchase_order_attachments",
  {
    id: id(),
    purchaseOrderId: uuid("purchase_order_id").notNull().references(() => purchaseOrders.id),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    content: bytea("content").notNull(),
    description: text("description"),
    uploadedAt: instant("uploaded_at").notNull(),
    uploadedBy: uuid("uploaded_by").notNull().references(() => users.id),
    removedAt: instant("removed_at"),
    removedBy: uuid("removed_by").references(() => users.id),
    removeReason: text("remove_reason"),
  },
  (t) => [
    uniqueIndex("purchase_order_attachments_content_uq")
      .on(t.purchaseOrderId, t.sha256)
      .where(sql`${t.removedAt} is null`),
    check("purchase_order_attachments_type", sql`${t.mimeType} in ('image/jpeg', 'image/png', 'application/pdf')`),
    check("purchase_order_attachments_size", sql`${t.sizeBytes} = octet_length(${t.content}) and ${t.sizeBytes} > 0`),
  ],
);
