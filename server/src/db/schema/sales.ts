import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  index,
  integer,
  pgEnum,
  pgSequence,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, instant, qty, rupiah, updatedAt } from "../columns.js";
import { users } from "./identity.js";
import { medicines, patients } from "./master.js";
import { prescriptionItems, prescriptions } from "./prescriptions.js";

export const saleType = pgEnum("sale_type", ["RETAIL", "PRESCRIPTION", "MIXED"]);
export const saleStatus = pgEnum("sale_status", ["DRAFT", "PAID", "VOIDED", "REFUNDED"]);
export const paymentStatus = pgEnum("payment_status", ["PAID", "REVERSED"]);
export const paymentMethod = pgEnum("payment_method", ["CASH", "QRIS", "TRANSFER", "DEBIT", "OTHER"]);

export const receiptNoSeq = pgSequence("receipt_no_seq");

export const sales = pgTable(
  "sales",
  {
    id: id(),
    receiptNo: text("receipt_no").notNull().unique(),
    patientId: uuid("patient_id").references(() => patients.id),
    prescriptionId: uuid("prescription_id").references((): AnyPgColumn => prescriptions.id),
    patientNameSnapshot: text("patient_name_snapshot"),
    medicalRecordNoSnapshot: text("medical_record_no_snapshot"),
    saleType: saleType("sale_type").notNull(),
    status: saleStatus("status").notNull(),
    soldAt: instant("sold_at").notNull(),
    cashierUserId: uuid("cashier_user_id").notNull().references(() => users.id),
    cashierNameSnapshot: text("cashier_name_snapshot").notNull(),
    subtotal: rupiah("subtotal").notNull(),
    /** Diskon tingkat transaksi. Diskon baris sudah tercermin di subtotal. */
    discountTotal: rupiah("discount_total").notNull(),
    consultationFee: rupiah("consultation_fee").notNull(),
    grandTotal: rupiah("grand_total").notNull(),
    amountPaid: rupiah("amount_paid").notNull(),
    changeAmount: rupiah("change_amount").notNull(),
    paymentStatus: paymentStatus("payment_status").notNull(),
    notes: text("notes"),
    voidReason: text("void_reason"),
    voidedAt: instant("voided_at"),
    voidedBy: uuid("voided_by").references(() => users.id),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("sales_sold_at_idx").on(t.soldAt.desc()),
    index("sales_patient_idx").on(t.patientId),
    index("sales_prescription_idx").on(t.prescriptionId),
    index("sales_cashier_idx").on(t.cashierUserId, t.soldAt.desc()),
    check(
      "sales_totals",
      sql`${t.subtotal} >= 0 and ${t.consultationFee} >= 0
        and ${t.discountTotal} >= 0 and ${t.discountTotal} <= ${t.subtotal}
        and ${t.grandTotal} = ${t.subtotal} - ${t.discountTotal} + ${t.consultationFee}`,
    ),
    check("sales_payment", sql`${t.changeAmount} >= 0 and ${t.changeAmount} = ${t.amountPaid} - ${t.grandTotal}`),
    check("sales_prescription_link", sql`(${t.saleType} = 'RETAIL') = (${t.prescriptionId} is null)`),
  ],
);

export const saleItems = pgTable(
  "sale_items",
  {
    id: id(),
    saleId: uuid("sale_id").notNull().references(() => sales.id),
    medicineId: uuid("medicine_id").notNull().references(() => medicines.id),
    medicineNameSnapshot: text("medicine_name_snapshot").notNull(),
    skuSnapshot: text("sku_snapshot"),
    unitLabelSnapshot: text("unit_label_snapshot").notNull(),
    qty: qty("qty").notNull(),
    unitSellingPrice: rupiah("unit_selling_price").notNull(),
    /** Rata-rata tertimbang bila baris mengambil beberapa batch. Hanya untuk role keuangan. */
    unitCostSnapshot: rupiah("unit_cost_snapshot").notNull(),
    /** Total harga pokok dari batch yang benar-benar dipakai; dasar perhitungan laba. */
    costTotalSnapshot: rupiah("cost_total_snapshot").notNull(),
    lineDiscount: rupiah("line_discount").notNull(),
    lineTotal: rupiah("line_total").notNull(),
    sourcePrescriptionItemId: uuid("source_prescription_item_id").references((): AnyPgColumn => prescriptionItems.id),
    sortOrder: integer("sort_order").notNull(),
  },
  (t) => [
    index("sale_items_sale_idx").on(t.saleId),
    index("sale_items_medicine_idx").on(t.medicineId),
    check(
      "sale_items_amounts",
      sql`${t.qty} > 0 and ${t.unitSellingPrice} >= 0 and ${t.unitCostSnapshot} >= 0 and ${t.costTotalSnapshot} >= 0
        and ${t.lineDiscount} >= 0 and ${t.lineTotal} >= 0
        and ${t.lineTotal} = round(${t.qty} * ${t.unitSellingPrice}) - ${t.lineDiscount}`,
    ),
  ],
);

export const salePayments = pgTable(
  "sale_payments",
  {
    id: id(),
    saleId: uuid("sale_id").notNull().references(() => sales.id),
    method: paymentMethod("method").notNull(),
    /** Nilai yang diterima. Untuk CASH, kembalian tercatat di sales.change_amount. */
    amount: rupiah("amount").notNull(),
    referenceNo: text("reference_no"),
    paidAt: instant("paid_at").notNull(),
    createdBy: uuid("created_by").notNull().references(() => users.id),
  },
  (t) => [index("sale_payments_sale_idx").on(t.saleId), check("sale_payments_positive", sql`${t.amount} > 0`)],
);

export const saleVoids = pgTable("sale_voids", {
  id: id(),
  /** Unik: satu transaksi hanya bisa di-void sekali. */
  saleId: uuid("sale_id").notNull().unique().references(() => sales.id),
  reason: text("reason").notNull(),
  reversedAmount: rupiah("reversed_amount").notNull(),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: createdAt(),
});
