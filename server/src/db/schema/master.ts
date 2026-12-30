import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  pgEnum,
  pgSequence,
  pgTable,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, instant, qty, rate, rupiah, updatedAt, zero } from "../columns.js";
import { users } from "./identity.js";

export const gender = pgEnum("gender", ["MALE", "FEMALE"]);
export const markupMode = pgEnum("markup_mode", ["PERCENT", "NOMINAL"]);
export const purchaseOrderType = pgEnum("purchase_order_type", ["REGULAR", "PSYCHOTROPIC", "OOT", "PRECURSOR"]);

export const medicalRecordNoSeq = pgSequence("medical_record_no_seq");

export const patients = pgTable(
  "patients",
  {
    id: id(),
    medicalRecordNo: text("medical_record_no").notNull(),
    name: text("name").notNull(),
    nik: text("nik"),
    birthDate: date("birth_date"),
    gender: gender("gender"),
    phone: text("phone"),
    address: text("address"),
    notes: text("notes"),
    isArchived: boolean("is_archived").notNull().default(false),
    createdAt: createdAt(),
    createdBy: uuid("created_by").references(() => users.id),
    updatedAt: updatedAt(),
    updatedBy: uuid("updated_by").references(() => users.id),
  },
  (t) => [
    uniqueIndex("patients_medical_record_no_uq").on(sql`upper(${t.medicalRecordNo})`),
    uniqueIndex("patients_nik_uq").on(t.nik),
    index("patients_name_trgm").using("gin", sql`${t.name} gin_trgm_ops`),
    check("patients_nik_format", sql`${t.nik} ~ '^[0-9]{16}$'`),
  ],
);

export const doctors = pgTable("doctors", {
  id: id(),
  userId: uuid("user_id").unique().references(() => users.id),
  name: text("name").notNull(),
  licenseNo: text("license_no"),
  phone: text("phone"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const medicineCategories = pgTable(
  "medicine_categories",
  {
    id: id(),
    name: text("name").notNull(),
    isActive: boolean("is_active").notNull().default(true),
  },
  (t) => [uniqueIndex("medicine_categories_name_uq").on(sql`lower(${t.name})`)],
);

export const units = pgTable(
  "units",
  {
    id: id(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    /** Jumlah desimal yang diizinkan; 0 = hanya bilangan bulat. */
    precisionScale: smallint("precision_scale").notNull().default(0),
  },
  (t) => [
    uniqueIndex("units_code_uq").on(sql`lower(${t.code})`),
    check("units_precision_range", sql`${t.precisionScale} between 0 and 3`),
  ],
);

export const medicines = pgTable(
  "medicines",
  {
    id: id(),
    sku: text("sku"),
    name: text("name").notNull(),
    genericName: text("generic_name"),
    brandName: text("brand_name"),
    categoryId: uuid("category_id").references(() => medicineCategories.id),
    dosageForm: text("dosage_form"),
    strength: text("strength"),
    baseUnitId: uuid("base_unit_id").notNull().references(() => units.id),
    barcode: text("barcode"),
    /** Jenis surat pesanan untuk obat ini. Null = belum ditetapkan apoteker; tidak pernah ditebak. */
    purchaseOrderType: purchaseOrderType("purchase_order_type"),
    minStock: qty("min_stock").notNull().default(zero),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("medicines_sku_uq").on(sql`upper(${t.sku})`),
    uniqueIndex("medicines_barcode_uq").on(t.barcode).where(sql`${t.isActive}`),
    // Mencegah satu obat tercatat dua kali sehingga stoknya terpecah.
    uniqueIndex("medicines_identity_uq")
      .on(
        sql`lower(${t.name})`,
        sql`lower(coalesce(${t.strength}, ''))`,
        sql`lower(coalesce(${t.dosageForm}, ''))`,
        t.baseUnitId,
      )
      .where(sql`${t.isActive}`),
    index("medicines_name_trgm").using("gin", sql`${t.name} gin_trgm_ops`),
    check("medicines_min_stock_nonneg", sql`${t.minStock} >= 0`),
  ],
);

export const medicineUnitConversions = pgTable(
  "medicine_unit_conversions",
  {
    id: id(),
    medicineId: uuid("medicine_id").notNull().references(() => medicines.id),
    fromUnitId: uuid("from_unit_id").notNull().references(() => units.id),
    toBaseFactor: qty("to_base_factor").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("medicine_unit_conversions_active_uq").on(t.medicineId, t.fromUnitId).where(sql`${t.isActive}`),
    check("medicine_unit_conversions_factor_pos", sql`${t.toBaseFactor} > 0`),
  ],
);

/** Versi harga. Baris tidak pernah ditimpa; hanya effective_to yang ditutup saat ada versi baru. */
export const medicinePrices = pgTable(
  "medicine_prices",
  {
    id: id(),
    medicineId: uuid("medicine_id").notNull().references(() => medicines.id),
    purchaseCost: rupiah("purchase_cost").notNull(),
    sellingPrice: rupiah("selling_price").notNull(),
    markupMode: markupMode("markup_mode").notNull(),
    markupValue: rate("markup_value").notNull(),
    effectiveFrom: instant("effective_from").notNull(),
    effectiveTo: instant("effective_to"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("medicine_prices_history_idx").on(t.medicineId, t.effectiveFrom),
    uniqueIndex("medicine_prices_current_uq").on(t.medicineId).where(sql`${t.effectiveTo} is null`),
    check("medicine_prices_nonneg", sql`${t.purchaseCost} >= 0 and ${t.sellingPrice} >= 0 and ${t.markupValue} >= 0`),
    check(
      "medicine_prices_markup_range",
      sql`case ${t.markupMode} when 'PERCENT' then ${t.markupValue} <= 9999.9999 else ${t.markupValue} = trunc(${t.markupValue}) end`,
    ),
    check("medicine_prices_period", sql`${t.effectiveTo} is null or ${t.effectiveTo} > ${t.effectiveFrom}`),
  ],
);

export const suppliers = pgTable("suppliers", {
  id: id(),
  name: text("name").notNull(),
  phone: text("phone"),
  email: text("email"),
  address: text("address"),
  taxId: text("tax_id"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const pharmacySettings = pgTable(
  "pharmacy_settings",
  {
    id: id(),
    isActive: boolean("is_active").notNull().default(true),
    pharmacyName: text("pharmacy_name").notNull(),
    address: text("address"),
    /** Tempat penandatanganan pada surat pesanan. */
    city: text("city"),
    phone: text("phone"),
    siaNo: text("sia_no"),
    pharmacistName: text("pharmacist_name"),
    sipaNo: text("sipa_no"),
    receiptFooter: text("receipt_footer"),
    receiptPaperWidth: smallint("receipt_paper_width").notNull().default(80),
    defaultConsultationFee: rupiah("default_consultation_fee").notNull().default(zero),
    currency: text("currency").notNull().default("IDR"),
    /** Apoteker sudah memeriksa identitas di atas dan format surat pesanan. Kosong lagi bila identitasnya berubah. */
    orderLettersVerifiedAt: instant("order_letters_verified_at"),
    orderLettersVerifiedBy: uuid("order_letters_verified_by").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: uuid("updated_by").references(() => users.id),
  },
  (t) => [
    uniqueIndex("pharmacy_settings_active_uq").on(t.isActive).where(sql`${t.isActive}`),
    check("pharmacy_settings_paper_width", sql`${t.receiptPaperWidth} in (58, 80)`),
    check("pharmacy_settings_fee_nonneg", sql`${t.defaultConsultationFee} >= 0`),
  ],
);
