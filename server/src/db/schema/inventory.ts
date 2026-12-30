import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgSequence,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, instant, qty, rupiah, updatedAt, zero } from "../columns.js";
import { users } from "./identity.js";
import { medicines, suppliers, units } from "./master.js";
import { purchaseOrderItems } from "./procurement.js";

export const purchaseStatus = pgEnum("purchase_status", ["DRAFT", "POSTED", "VOIDED"]);
export const batchStatus = pgEnum("batch_status", ["ACTIVE", "QUARANTINED", "VOIDED"]);
export const batchSource = pgEnum("batch_source", ["PURCHASE", "OPENING_BALANCE", "ADJUSTMENT", "RETURN"]);
export const movementType = pgEnum("movement_type", [
  "PURCHASE_IN",
  "SALE_OUT",
  "DISPENSE_OUT",
  "RETURN_IN",
  "ADJUSTMENT_IN",
  "ADJUSTMENT_OUT",
  "VOID_REVERSAL",
  "OPENING_BALANCE",
]);
export const movementReference = pgEnum("movement_reference", ["PURCHASE_INVOICE", "SALE", "ADJUSTMENT"]);
export const adjustmentType = pgEnum("adjustment_type", ["CORRECTION", "OPENING_BALANCE"]);
export const adjustmentStatus = pgEnum("adjustment_status", ["DRAFT", "POSTED", "CANCELLED"]);

export const purchaseNoSeq = pgSequence("purchase_no_seq");
export const adjustmentNoSeq = pgSequence("adjustment_no_seq");

export const purchaseInvoices = pgTable(
  "purchase_invoices",
  {
    id: id(),
    invoiceNo: text("invoice_no").notNull().unique(),
    supplierId: uuid("supplier_id").references(() => suppliers.id),
    supplierInvoiceNo: text("supplier_invoice_no"),
    purchaseDate: date("purchase_date").notNull(),
    receivedAt: instant("received_at"),
    status: purchaseStatus("status").notNull().default("DRAFT"),
    subtotalCost: rupiah("subtotal_cost").notNull(),
    discountAmount: rupiah("discount_amount").notNull().default(zero),
    grandTotalCost: rupiah("grand_total_cost").notNull(),
    notes: text("notes"),
    version: integer("version").notNull().default(1),
    postedAt: instant("posted_at"),
    postedBy: uuid("posted_by").references(() => users.id),
    voidReason: text("void_reason"),
    voidedAt: instant("voided_at"),
    voidedBy: uuid("voided_by").references(() => users.id),
    createdAt: createdAt(),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    updatedAt: updatedAt(),
    updatedBy: uuid("updated_by").references(() => users.id),
  },
  (t) => [
    uniqueIndex("purchase_invoices_supplier_no_uq")
      .on(t.supplierId, sql`upper(${t.supplierInvoiceNo})`)
      .where(sql`${t.status} <> 'VOIDED'`),
    index("purchase_invoices_date_idx").on(t.purchaseDate),
    check(
      "purchase_invoices_totals",
      sql`${t.discountAmount} >= 0 and ${t.discountAmount} <= ${t.subtotalCost} and ${t.grandTotalCost} = ${t.subtotalCost} - ${t.discountAmount}`,
    ),
  ],
);

export const purchaseInvoiceItems = pgTable(
  "purchase_invoice_items",
  {
    id: id(),
    purchaseInvoiceId: uuid("purchase_invoice_id").notNull().references(() => purchaseInvoices.id),
    medicineId: uuid("medicine_id").notNull().references(() => medicines.id),
    medicineNameSnapshot: text("medicine_name_snapshot").notNull(),
    unitId: uuid("unit_id").notNull().references(() => units.id),
    unitLabelSnapshot: text("unit_label_snapshot").notNull(),
    qty: qty("qty").notNull(),
    unitCost: rupiah("unit_cost").notNull(),
    lineDiscount: rupiah("line_discount").notNull().default(zero),
    lineTotal: rupiah("line_total").notNull(),
    /** Faktor konversi yang berlaku saat faktur ditulis, dan hasilnya dalam satuan dasar. */
    toBaseFactor: qty("to_base_factor").notNull(),
    baseQty: qty("base_qty").notNull(),
    batchNo: text("batch_no"),
    expiryDate: date("expiry_date"),
    /** Baris surat pesanan yang dipenuhi baris faktur ini, bila ditautkan. */
    purchaseOrderItemId: uuid("purchase_order_item_id").references(() => purchaseOrderItems.id),
    sortOrder: integer("sort_order").notNull(),
  },
  (t) => [
    index("purchase_invoice_items_invoice_idx").on(t.purchaseInvoiceId),
    index("purchase_invoice_items_medicine_idx").on(t.medicineId),
    index("purchase_invoice_items_order_item_idx").on(t.purchaseOrderItemId),
    check("purchase_invoice_items_positive", sql`${t.qty} > 0 and ${t.baseQty} > 0 and ${t.unitCost} >= 0`),
    check("purchase_invoice_items_totals", sql`${t.lineDiscount} >= 0 and ${t.lineTotal} >= 0`),
  ],
);

export const inventoryBatches = pgTable(
  "inventory_batches",
  {
    id: id(),
    medicineId: uuid("medicine_id").notNull().references(() => medicines.id),
    purchaseInvoiceItemId: uuid("purchase_invoice_item_id").references(() => purchaseInvoiceItems.id),
    source: batchSource("source").notNull(),
    /** Batch asal bila batch ini lahir dari penyesuaian atau pengembalian. */
    sourceBatchId: uuid("source_batch_id").references((): AnyPgColumn => inventoryBatches.id),
    batchNo: text("batch_no"),
    expiryDate: date("expiry_date"),
    receivedQty: qty("received_qty").notNull(),
    remainingQty: qty("remaining_qty").notNull(),
    unitCost: rupiah("unit_cost").notNull(),
    status: batchStatus("status").notNull().default("ACTIVE"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("inventory_batches_fefo_idx").on(t.medicineId, t.expiryDate, t.id).where(sql`${t.remainingQty} > 0`),
    index("inventory_batches_expiry_idx").on(t.expiryDate).where(sql`${t.remainingQty} > 0`),
    index("inventory_batches_purchase_item_idx").on(t.purchaseInvoiceItemId),
    check("inventory_batches_remaining_range", sql`${t.remainingQty} >= 0 and ${t.remainingQty} <= ${t.receivedQty}`),
    check("inventory_batches_cost_nonneg", sql`${t.unitCost} >= 0`),
  ],
);

/** Ledger append-only. Trigger database menolak UPDATE dan DELETE. */
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: id(),
    medicineId: uuid("medicine_id").notNull().references(() => medicines.id),
    batchId: uuid("batch_id").references(() => inventoryBatches.id),
    movementType: movementType("movement_type").notNull(),
    quantityDelta: qty("quantity_delta").notNull(),
    unitCostSnapshot: rupiah("unit_cost_snapshot").notNull(),
    referenceType: movementReference("reference_type").notNull(),
    referenceId: uuid("reference_id").notNull(),
    referenceLineId: uuid("reference_line_id"),
    /** Mutasi yang dibalik. Unik, sehingga satu mutasi tidak bisa dibalik dua kali. */
    reversalOfId: uuid("reversal_of_id").unique().references((): AnyPgColumn => stockMovements.id),
    reason: text("reason"),
    actorUserId: uuid("actor_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("stock_movements_medicine_idx").on(t.medicineId, t.createdAt),
    index("stock_movements_batch_idx").on(t.batchId),
    index("stock_movements_reference_idx").on(t.referenceType, t.referenceId),
    index("stock_movements_created_idx").on(t.createdAt),
    // Satu baris faktur hanya bisa masuk stok satu kali.
    uniqueIndex("stock_movements_receipt_uq").on(t.referenceLineId).where(sql`${t.movementType} = 'PURCHASE_IN'`),
    check("stock_movements_nonzero", sql`${t.quantityDelta} <> 0`),
    check(
      "stock_movements_direction",
      sql`case
        when ${t.movementType} in ('PURCHASE_IN', 'RETURN_IN', 'ADJUSTMENT_IN', 'OPENING_BALANCE') then ${t.quantityDelta} > 0
        when ${t.movementType} in ('SALE_OUT', 'DISPENSE_OUT', 'ADJUSTMENT_OUT') then ${t.quantityDelta} < 0
        else ${t.reversalOfId} is not null
      end`,
    ),
  ],
);

export const inventoryAdjustments = pgTable("inventory_adjustments", {
  id: id(),
  adjustmentNo: text("adjustment_no").notNull().unique(),
  adjustmentType: adjustmentType("adjustment_type").notNull().default("CORRECTION"),
  status: adjustmentStatus("status").notNull().default("DRAFT"),
  reason: text("reason").notNull(),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: createdAt(),
  postedBy: uuid("posted_by").references(() => users.id),
  postedAt: instant("posted_at"),
  updatedAt: updatedAt(),
});

export const inventoryAdjustmentItems = pgTable(
  "inventory_adjustment_items",
  {
    id: id(),
    adjustmentId: uuid("adjustment_id").notNull().references(() => inventoryAdjustments.id),
    medicineId: uuid("medicine_id").notNull().references(() => medicines.id),
    /** Null berarti stok baru yang belum punya batch. */
    batchId: uuid("batch_id").references(() => inventoryBatches.id),
    systemQty: qty("system_qty").notNull(),
    countedQty: qty("counted_qty").notNull(),
    deltaQty: qty("delta_qty").notNull(),
    newBatchNo: text("new_batch_no"),
    newExpiryDate: date("new_expiry_date"),
    newUnitCost: rupiah("new_unit_cost"),
  },
  (t) => [
    index("inventory_adjustment_items_adjustment_idx").on(t.adjustmentId),
    uniqueIndex("inventory_adjustment_items_batch_uq").on(t.adjustmentId, t.batchId),
    check(
      "inventory_adjustment_items_delta",
      sql`${t.countedQty} >= 0 and ${t.systemQty} >= 0 and ${t.deltaQty} = ${t.countedQty} - ${t.systemQty}`,
    ),
    check(
      "inventory_adjustment_items_new_batch",
      sql`${t.batchId} is not null or (${t.systemQty} = 0 and ${t.countedQty} > 0 and ${t.newUnitCost} >= 0)`,
    ),
  ],
);
