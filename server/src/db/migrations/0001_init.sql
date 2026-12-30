CREATE TYPE "public"."gender" AS ENUM('MALE', 'FEMALE');--> statement-breakpoint
CREATE TYPE "public"."markup_mode" AS ENUM('PERCENT', 'NOMINAL');--> statement-breakpoint
CREATE TYPE "public"."adjustment_status" AS ENUM('DRAFT', 'POSTED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."adjustment_type" AS ENUM('CORRECTION', 'OPENING_BALANCE');--> statement-breakpoint
CREATE TYPE "public"."batch_source" AS ENUM('PURCHASE', 'OPENING_BALANCE', 'ADJUSTMENT', 'RETURN');--> statement-breakpoint
CREATE TYPE "public"."batch_status" AS ENUM('ACTIVE', 'QUARANTINED', 'VOIDED');--> statement-breakpoint
CREATE TYPE "public"."movement_reference" AS ENUM('PURCHASE_INVOICE', 'SALE', 'ADJUSTMENT');--> statement-breakpoint
CREATE TYPE "public"."movement_type" AS ENUM('PURCHASE_IN', 'SALE_OUT', 'DISPENSE_OUT', 'RETURN_IN', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'VOID_REVERSAL', 'OPENING_BALANCE');--> statement-breakpoint
CREATE TYPE "public"."purchase_status" AS ENUM('DRAFT', 'POSTED', 'VOIDED');--> statement-breakpoint
CREATE TYPE "public"."consultation_fee_status" AS ENUM('UNBILLED', 'BILLED', 'REVERSED', 'WAIVED');--> statement-breakpoint
CREATE TYPE "public"."dispensing_status" AS ENUM('COMPLETED', 'VOIDED');--> statement-breakpoint
CREATE TYPE "public"."prescription_status" AS ENUM('DRAFT', 'ACTIVE', 'PARTIALLY_DISPENSED', 'COMPLETED', 'ARCHIVED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."repeat_schedule" AS ENUM('ONCE', 'MONTHLY');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('CASH', 'QRIS', 'TRANSFER', 'DEBIT', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('PAID', 'REVERSED');--> statement-breakpoint
CREATE TYPE "public"."sale_status" AS ENUM('DRAFT', 'PAID', 'VOIDED', 'REFUNDED');--> statement-breakpoint
CREATE TYPE "public"."sale_type" AS ENUM('RETAIL', 'PRESCRIPTION', 'MIXED');--> statement-breakpoint
CREATE TYPE "public"."backup_type" AS ENUM('DAILY', 'WEEKLY', 'QUARTERLY', 'MANUAL');--> statement-breakpoint
CREATE TYPE "public"."export_format" AS ENUM('PDF', 'XLSX', 'CSV');--> statement-breakpoint
CREATE TYPE "public"."job_status" AS ENUM('PENDING', 'RUNNING', 'SUCCESS', 'FAILED', 'EXPIRED');--> statement-breakpoint
CREATE TYPE "public"."offsite_status" AS ENUM('DISABLED', 'PENDING', 'UPLOADED', 'FAILED');--> statement-breakpoint
CREATE SEQUENCE "public"."medical_record_no_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "public"."adjustment_no_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "public"."purchase_no_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "public"."prescription_no_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "public"."receipt_no_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"before_json" jsonb,
	"after_json" jsonb,
	"reason" text,
	"request_id" text,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"description" text NOT NULL,
	CONSTRAINT "permissions_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "refresh_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"device_label" text,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	CONSTRAINT "refresh_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "role_permissions" (
	"role_id" uuid NOT NULL,
	"permission_id" uuid NOT NULL,
	CONSTRAINT "role_permissions_role_id_permission_id_pk" PRIMARY KEY("role_id","permission_id")
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "roles_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "user_roles" (
	"user_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	CONSTRAINT "user_roles_user_id_role_id_pk" PRIMARY KEY("user_id","role_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"username" text NOT NULL,
	"email" text,
	"password_hash" text NOT NULL,
	"display_name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"must_change_password" boolean DEFAULT false NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "doctors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"name" text NOT NULL,
	"license_no" text,
	"phone" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "doctors_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "medicine_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "medicine_prices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"medicine_id" uuid NOT NULL,
	"purchase_cost" bigint NOT NULL,
	"selling_price" bigint NOT NULL,
	"markup_mode" "markup_mode" NOT NULL,
	"markup_value" numeric(18, 4) NOT NULL,
	"effective_from" timestamp with time zone NOT NULL,
	"effective_to" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "medicine_prices_nonneg" CHECK ("medicine_prices"."purchase_cost" >= 0 and "medicine_prices"."selling_price" >= 0 and "medicine_prices"."markup_value" >= 0),
	CONSTRAINT "medicine_prices_markup_range" CHECK (case "medicine_prices"."markup_mode" when 'PERCENT' then "medicine_prices"."markup_value" <= 9999.9999 else "medicine_prices"."markup_value" = trunc("medicine_prices"."markup_value") end),
	CONSTRAINT "medicine_prices_period" CHECK ("medicine_prices"."effective_to" is null or "medicine_prices"."effective_to" > "medicine_prices"."effective_from")
);
--> statement-breakpoint
CREATE TABLE "medicine_unit_conversions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"medicine_id" uuid NOT NULL,
	"from_unit_id" uuid NOT NULL,
	"to_base_factor" numeric(18, 3) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "medicine_unit_conversions_factor_pos" CHECK ("medicine_unit_conversions"."to_base_factor" > 0)
);
--> statement-breakpoint
CREATE TABLE "medicines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sku" text,
	"name" text NOT NULL,
	"generic_name" text,
	"brand_name" text,
	"category_id" uuid,
	"dosage_form" text,
	"strength" text,
	"base_unit_id" uuid NOT NULL,
	"barcode" text,
	"min_stock" numeric(18, 3) DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "medicines_min_stock_nonneg" CHECK ("medicines"."min_stock" >= 0)
);
--> statement-breakpoint
CREATE TABLE "patients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"medical_record_no" text NOT NULL,
	"name" text NOT NULL,
	"nik" text,
	"birth_date" date,
	"gender" "gender",
	"phone" text,
	"address" text,
	"notes" text,
	"is_archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "patients_nik_format" CHECK ("patients"."nik" ~ '^[0-9]{16}$')
);
--> statement-breakpoint
CREATE TABLE "pharmacy_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"pharmacy_name" text NOT NULL,
	"address" text,
	"phone" text,
	"sia_no" text,
	"pharmacist_name" text,
	"sipa_no" text,
	"receipt_footer" text,
	"receipt_paper_width" smallint DEFAULT 80 NOT NULL,
	"default_consultation_fee" bigint DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'IDR' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "pharmacy_settings_paper_width" CHECK ("pharmacy_settings"."receipt_paper_width" in (58, 80)),
	CONSTRAINT "pharmacy_settings_fee_nonneg" CHECK ("pharmacy_settings"."default_consultation_fee" >= 0)
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"email" text,
	"address" text,
	"tax_id" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "units" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"precision_scale" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "units_precision_range" CHECK ("units"."precision_scale" between 0 and 3)
);
--> statement-breakpoint
CREATE TABLE "inventory_adjustment_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"adjustment_id" uuid NOT NULL,
	"medicine_id" uuid NOT NULL,
	"batch_id" uuid,
	"system_qty" numeric(18, 3) NOT NULL,
	"counted_qty" numeric(18, 3) NOT NULL,
	"delta_qty" numeric(18, 3) NOT NULL,
	"new_batch_no" text,
	"new_expiry_date" date,
	"new_unit_cost" bigint,
	CONSTRAINT "inventory_adjustment_items_delta" CHECK ("inventory_adjustment_items"."counted_qty" >= 0 and "inventory_adjustment_items"."system_qty" >= 0 and "inventory_adjustment_items"."delta_qty" = "inventory_adjustment_items"."counted_qty" - "inventory_adjustment_items"."system_qty"),
	CONSTRAINT "inventory_adjustment_items_new_batch" CHECK ("inventory_adjustment_items"."batch_id" is not null or ("inventory_adjustment_items"."system_qty" = 0 and "inventory_adjustment_items"."counted_qty" > 0 and "inventory_adjustment_items"."new_unit_cost" >= 0))
);
--> statement-breakpoint
CREATE TABLE "inventory_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"adjustment_no" text NOT NULL,
	"adjustment_type" "adjustment_type" DEFAULT 'CORRECTION' NOT NULL,
	"status" "adjustment_status" DEFAULT 'DRAFT' NOT NULL,
	"reason" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"posted_by" uuid,
	"posted_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_adjustments_adjustment_no_unique" UNIQUE("adjustment_no")
);
--> statement-breakpoint
CREATE TABLE "inventory_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"medicine_id" uuid NOT NULL,
	"purchase_invoice_item_id" uuid,
	"source" "batch_source" NOT NULL,
	"source_batch_id" uuid,
	"batch_no" text,
	"expiry_date" date,
	"received_qty" numeric(18, 3) NOT NULL,
	"remaining_qty" numeric(18, 3) NOT NULL,
	"unit_cost" bigint NOT NULL,
	"status" "batch_status" DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_batches_remaining_range" CHECK ("inventory_batches"."remaining_qty" >= 0 and "inventory_batches"."remaining_qty" <= "inventory_batches"."received_qty"),
	CONSTRAINT "inventory_batches_cost_nonneg" CHECK ("inventory_batches"."unit_cost" >= 0)
);
--> statement-breakpoint
CREATE TABLE "purchase_invoice_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purchase_invoice_id" uuid NOT NULL,
	"medicine_id" uuid NOT NULL,
	"medicine_name_snapshot" text NOT NULL,
	"unit_id" uuid NOT NULL,
	"unit_label_snapshot" text NOT NULL,
	"qty" numeric(18, 3) NOT NULL,
	"unit_cost" bigint NOT NULL,
	"line_discount" bigint DEFAULT 0 NOT NULL,
	"line_total" bigint NOT NULL,
	"to_base_factor" numeric(18, 3) NOT NULL,
	"base_qty" numeric(18, 3) NOT NULL,
	"batch_no" text,
	"expiry_date" date,
	"sort_order" integer NOT NULL,
	CONSTRAINT "purchase_invoice_items_positive" CHECK ("purchase_invoice_items"."qty" > 0 and "purchase_invoice_items"."base_qty" > 0 and "purchase_invoice_items"."unit_cost" >= 0),
	CONSTRAINT "purchase_invoice_items_totals" CHECK ("purchase_invoice_items"."line_discount" >= 0 and "purchase_invoice_items"."line_total" >= 0)
);
--> statement-breakpoint
CREATE TABLE "purchase_invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_no" text NOT NULL,
	"supplier_id" uuid,
	"supplier_invoice_no" text,
	"purchase_date" date NOT NULL,
	"received_at" timestamp with time zone,
	"status" "purchase_status" DEFAULT 'DRAFT' NOT NULL,
	"subtotal_cost" bigint NOT NULL,
	"discount_amount" bigint DEFAULT 0 NOT NULL,
	"grand_total_cost" bigint NOT NULL,
	"notes" text,
	"version" integer DEFAULT 1 NOT NULL,
	"posted_at" timestamp with time zone,
	"posted_by" uuid,
	"void_reason" text,
	"voided_at" timestamp with time zone,
	"voided_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "purchase_invoices_invoice_no_unique" UNIQUE("invoice_no"),
	CONSTRAINT "purchase_invoices_totals" CHECK ("purchase_invoices"."discount_amount" >= 0 and "purchase_invoices"."discount_amount" <= "purchase_invoices"."subtotal_cost" and "purchase_invoices"."grand_total_cost" = "purchase_invoices"."subtotal_cost" - "purchase_invoices"."discount_amount")
);
--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"medicine_id" uuid NOT NULL,
	"batch_id" uuid,
	"movement_type" "movement_type" NOT NULL,
	"quantity_delta" numeric(18, 3) NOT NULL,
	"unit_cost_snapshot" bigint NOT NULL,
	"reference_type" "movement_reference" NOT NULL,
	"reference_id" uuid NOT NULL,
	"reference_line_id" uuid,
	"reversal_of_id" uuid,
	"reason" text,
	"actor_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_movements_reversal_of_id_unique" UNIQUE("reversal_of_id"),
	CONSTRAINT "stock_movements_nonzero" CHECK ("stock_movements"."quantity_delta" <> 0),
	CONSTRAINT "stock_movements_direction" CHECK (case
        when "stock_movements"."movement_type" in ('PURCHASE_IN', 'RETURN_IN', 'ADJUSTMENT_IN', 'OPENING_BALANCE') then "stock_movements"."quantity_delta" > 0
        when "stock_movements"."movement_type" in ('SALE_OUT', 'DISPENSE_OUT', 'ADJUSTMENT_OUT') then "stock_movements"."quantity_delta" < 0
        else "stock_movements"."reversal_of_id" is not null
      end)
);
--> statement-breakpoint
CREATE TABLE "dispensing_event_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dispensing_event_id" uuid NOT NULL,
	"prescription_item_id" uuid NOT NULL,
	"medicine_id" uuid,
	"medicine_name_snapshot" text NOT NULL,
	"unit_label_snapshot" text NOT NULL,
	"qty_dispensed" numeric(18, 3) NOT NULL,
	"remaining_after" numeric(18, 3) NOT NULL,
	CONSTRAINT "dispensing_event_items_line_uq" UNIQUE("dispensing_event_id","prescription_item_id"),
	CONSTRAINT "dispensing_event_items_positive" CHECK ("dispensing_event_items"."qty_dispensed" > 0 and "dispensing_event_items"."remaining_after" >= 0)
);
--> statement-breakpoint
CREATE TABLE "dispensing_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"prescription_id" uuid NOT NULL,
	"sale_id" uuid NOT NULL,
	"event_no" integer NOT NULL,
	"dispensed_at" timestamp with time zone NOT NULL,
	"dispensed_by" uuid NOT NULL,
	"dispensed_by_name" text NOT NULL,
	"consultation_fee_billed" boolean NOT NULL,
	"notes" text,
	"status" "dispensing_status" DEFAULT 'COMPLETED' NOT NULL,
	"void_reason" text,
	"voided_at" timestamp with time zone,
	"voided_by" uuid,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dispensing_events_sale_id_unique" UNIQUE("sale_id"),
	CONSTRAINT "dispensing_events_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "dispensing_events_no_uq" UNIQUE("prescription_id","event_no")
);
--> statement-breakpoint
CREATE TABLE "dosage_instruction_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"doctor_id" uuid,
	"instruction_text" text NOT NULL,
	"normalized_text" text NOT NULL,
	"use_count" integer DEFAULT 1 NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dosage_instruction_history_doctor_text_uq" UNIQUE NULLS NOT DISTINCT("doctor_id","normalized_text")
);
--> statement-breakpoint
CREATE TABLE "prescription_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"prescription_id" uuid NOT NULL,
	"medicine_id" uuid,
	"medicine_name_snapshot" text NOT NULL,
	"unit_id" uuid,
	"unit_label_snapshot" text NOT NULL,
	"dosage_instruction" text,
	"quantity_prescribed" numeric(18, 3) NOT NULL,
	"quantity_dispensed" numeric(18, 3) DEFAULT 0 NOT NULL,
	"quantity_remaining" numeric(18, 3) GENERATED ALWAYS AS (quantity_prescribed - quantity_dispensed) STORED NOT NULL,
	"notes" text,
	"sort_order" integer NOT NULL,
	"removed_at" timestamp with time zone,
	CONSTRAINT "prescription_items_quantity" CHECK ("prescription_items"."quantity_prescribed" > 0 and "prescription_items"."quantity_dispensed" >= 0 and "prescription_items"."quantity_dispensed" <= "prescription_items"."quantity_prescribed"),
	CONSTRAINT "prescription_items_removed_unused" CHECK ("prescription_items"."removed_at" is null or "prescription_items"."quantity_dispensed" = 0)
);
--> statement-breakpoint
CREATE TABLE "prescriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"prescription_no" text NOT NULL,
	"patient_id" uuid NOT NULL,
	"doctor_id" uuid NOT NULL,
	"patient_name_snapshot" text NOT NULL,
	"medical_record_no_snapshot" text NOT NULL,
	"doctor_name_snapshot" text NOT NULL,
	"doctor_license_snapshot" text,
	"prescription_date" date NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"valid_until" date,
	"repeat_schedule" "repeat_schedule" DEFAULT 'ONCE' NOT NULL,
	"period_start" date,
	"period_end" date,
	"parent_prescription_id" uuid,
	"consultation_fee_snapshot" bigint DEFAULT 0 NOT NULL,
	"consultation_fee_status" "consultation_fee_status" DEFAULT 'UNBILLED' NOT NULL,
	"consultation_fee_reason" text,
	"notes" text,
	"status" "prescription_status" DEFAULT 'ACTIVE' NOT NULL,
	"cancel_reason" text,
	"cancelled_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "prescriptions_prescription_no_unique" UNIQUE("prescription_no"),
	CONSTRAINT "prescriptions_fee_nonneg" CHECK ("prescriptions"."consultation_fee_snapshot" >= 0),
	CONSTRAINT "prescriptions_validity" CHECK ("prescriptions"."valid_until" >= "prescriptions"."prescription_date"),
	CONSTRAINT "prescriptions_period" CHECK (case "prescriptions"."repeat_schedule"
        when 'MONTHLY' then "prescriptions"."period_start" is not null and "prescriptions"."period_end" is not null
          and "prescriptions"."period_end" >= "prescriptions"."period_start" and "prescriptions"."period_end" - "prescriptions"."period_start" <= 30
        else "prescriptions"."period_start" is null and "prescriptions"."period_end" is null
      end),
	CONSTRAINT "prescriptions_not_own_parent" CHECK ("prescriptions"."parent_prescription_id" <> "prescriptions"."id")
);
--> statement-breakpoint
CREATE TABLE "sale_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sale_id" uuid NOT NULL,
	"medicine_id" uuid NOT NULL,
	"medicine_name_snapshot" text NOT NULL,
	"sku_snapshot" text,
	"unit_label_snapshot" text NOT NULL,
	"qty" numeric(18, 3) NOT NULL,
	"unit_selling_price" bigint NOT NULL,
	"unit_cost_snapshot" bigint NOT NULL,
	"cost_total_snapshot" bigint NOT NULL,
	"line_discount" bigint NOT NULL,
	"line_total" bigint NOT NULL,
	"source_prescription_item_id" uuid,
	"sort_order" integer NOT NULL,
	CONSTRAINT "sale_items_amounts" CHECK ("sale_items"."qty" > 0 and "sale_items"."unit_selling_price" >= 0 and "sale_items"."unit_cost_snapshot" >= 0 and "sale_items"."cost_total_snapshot" >= 0
        and "sale_items"."line_discount" >= 0 and "sale_items"."line_total" >= 0
        and "sale_items"."line_total" = round("sale_items"."qty" * "sale_items"."unit_selling_price") - "sale_items"."line_discount")
);
--> statement-breakpoint
CREATE TABLE "sale_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sale_id" uuid NOT NULL,
	"method" "payment_method" NOT NULL,
	"amount" bigint NOT NULL,
	"reference_no" text,
	"paid_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "sale_payments_positive" CHECK ("sale_payments"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "sale_voids" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sale_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"reversed_amount" bigint NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sale_voids_sale_id_unique" UNIQUE("sale_id")
);
--> statement-breakpoint
CREATE TABLE "sales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"receipt_no" text NOT NULL,
	"patient_id" uuid,
	"prescription_id" uuid,
	"patient_name_snapshot" text,
	"medical_record_no_snapshot" text,
	"sale_type" "sale_type" NOT NULL,
	"status" "sale_status" NOT NULL,
	"sold_at" timestamp with time zone NOT NULL,
	"cashier_user_id" uuid NOT NULL,
	"cashier_name_snapshot" text NOT NULL,
	"subtotal" bigint NOT NULL,
	"discount_total" bigint NOT NULL,
	"consultation_fee" bigint NOT NULL,
	"grand_total" bigint NOT NULL,
	"amount_paid" bigint NOT NULL,
	"change_amount" bigint NOT NULL,
	"payment_status" "payment_status" NOT NULL,
	"notes" text,
	"void_reason" text,
	"voided_at" timestamp with time zone,
	"voided_by" uuid,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_receipt_no_unique" UNIQUE("receipt_no"),
	CONSTRAINT "sales_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "sales_totals" CHECK ("sales"."subtotal" >= 0 and "sales"."consultation_fee" >= 0
        and "sales"."discount_total" >= 0 and "sales"."discount_total" <= "sales"."subtotal"
        and "sales"."grand_total" = "sales"."subtotal" - "sales"."discount_total" + "sales"."consultation_fee"),
	CONSTRAINT "sales_payment" CHECK ("sales"."change_amount" >= 0 and "sales"."change_amount" = "sales"."amount_paid" - "sales"."grand_total"),
	CONSTRAINT "sales_prescription_link" CHECK (("sales"."sale_type" = 'RETAIL') = ("sales"."prescription_id" is null))
);
--> statement-breakpoint
CREATE TABLE "backup_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"backup_type" "backup_type" NOT NULL,
	"status" "job_status" DEFAULT 'RUNNING' NOT NULL,
	"storage_target" text NOT NULL,
	"file_key" text,
	"checksum_sha256" text,
	"size_bytes" bigint,
	"manifest_json" jsonb,
	"offsite_status" "offsite_status" DEFAULT 'DISABLED' NOT NULL,
	"remote_file_id" text,
	"remote_uploaded_at" timestamp with time zone,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"created_by" uuid,
	"error_message" text,
	"pruned_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "document_prints" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_type" text NOT NULL,
	"reference_id" uuid NOT NULL,
	"printed_by" uuid NOT NULL,
	"printed_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "export_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requested_by" uuid NOT NULL,
	"export_type" text NOT NULL,
	"filters_json" jsonb NOT NULL,
	"format" "export_format" NOT NULL,
	"status" "job_status" DEFAULT 'PENDING' NOT NULL,
	"file_key" text,
	"file_name" text,
	"row_count" integer,
	"size_bytes" bigint,
	"checksum_sha256" text,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"error_message" text
);
--> statement-breakpoint
CREATE TABLE "idempotency_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scope" text NOT NULL,
	"key" text NOT NULL,
	"request_hash" text NOT NULL,
	"response_json" jsonb,
	"status_code" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "idempotency_keys_scope_key_uq" UNIQUE("scope","key")
);
--> statement-breakpoint
CREATE TABLE "restore_drills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"backup_run_id" uuid,
	"file_name" text NOT NULL,
	"status" "job_status" NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"duration_ms" integer,
	"details_json" jsonb
);
--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refresh_sessions" ADD CONSTRAINT "refresh_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_permissions_id_fk" FOREIGN KEY ("permission_id") REFERENCES "public"."permissions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doctors" ADD CONSTRAINT "doctors_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medicine_prices" ADD CONSTRAINT "medicine_prices_medicine_id_medicines_id_fk" FOREIGN KEY ("medicine_id") REFERENCES "public"."medicines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medicine_prices" ADD CONSTRAINT "medicine_prices_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medicine_unit_conversions" ADD CONSTRAINT "medicine_unit_conversions_medicine_id_medicines_id_fk" FOREIGN KEY ("medicine_id") REFERENCES "public"."medicines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medicine_unit_conversions" ADD CONSTRAINT "medicine_unit_conversions_from_unit_id_units_id_fk" FOREIGN KEY ("from_unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medicines" ADD CONSTRAINT "medicines_category_id_medicine_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."medicine_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medicines" ADD CONSTRAINT "medicines_base_unit_id_units_id_fk" FOREIGN KEY ("base_unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pharmacy_settings" ADD CONSTRAINT "pharmacy_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_adjustment_items" ADD CONSTRAINT "inventory_adjustment_items_adjustment_id_inventory_adjustments_id_fk" FOREIGN KEY ("adjustment_id") REFERENCES "public"."inventory_adjustments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_adjustment_items" ADD CONSTRAINT "inventory_adjustment_items_medicine_id_medicines_id_fk" FOREIGN KEY ("medicine_id") REFERENCES "public"."medicines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_adjustment_items" ADD CONSTRAINT "inventory_adjustment_items_batch_id_inventory_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."inventory_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_adjustments" ADD CONSTRAINT "inventory_adjustments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_adjustments" ADD CONSTRAINT "inventory_adjustments_posted_by_users_id_fk" FOREIGN KEY ("posted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_medicine_id_medicines_id_fk" FOREIGN KEY ("medicine_id") REFERENCES "public"."medicines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_purchase_invoice_item_id_purchase_invoice_items_id_fk" FOREIGN KEY ("purchase_invoice_item_id") REFERENCES "public"."purchase_invoice_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_source_batch_id_inventory_batches_id_fk" FOREIGN KEY ("source_batch_id") REFERENCES "public"."inventory_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_invoice_items" ADD CONSTRAINT "purchase_invoice_items_purchase_invoice_id_purchase_invoices_id_fk" FOREIGN KEY ("purchase_invoice_id") REFERENCES "public"."purchase_invoices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_invoice_items" ADD CONSTRAINT "purchase_invoice_items_medicine_id_medicines_id_fk" FOREIGN KEY ("medicine_id") REFERENCES "public"."medicines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_invoice_items" ADD CONSTRAINT "purchase_invoice_items_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_invoices" ADD CONSTRAINT "purchase_invoices_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_invoices" ADD CONSTRAINT "purchase_invoices_posted_by_users_id_fk" FOREIGN KEY ("posted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_invoices" ADD CONSTRAINT "purchase_invoices_voided_by_users_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_invoices" ADD CONSTRAINT "purchase_invoices_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_invoices" ADD CONSTRAINT "purchase_invoices_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_medicine_id_medicines_id_fk" FOREIGN KEY ("medicine_id") REFERENCES "public"."medicines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_batch_id_inventory_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."inventory_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_reversal_of_id_stock_movements_id_fk" FOREIGN KEY ("reversal_of_id") REFERENCES "public"."stock_movements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispensing_event_items" ADD CONSTRAINT "dispensing_event_items_dispensing_event_id_dispensing_events_id_fk" FOREIGN KEY ("dispensing_event_id") REFERENCES "public"."dispensing_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispensing_event_items" ADD CONSTRAINT "dispensing_event_items_prescription_item_id_prescription_items_id_fk" FOREIGN KEY ("prescription_item_id") REFERENCES "public"."prescription_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispensing_event_items" ADD CONSTRAINT "dispensing_event_items_medicine_id_medicines_id_fk" FOREIGN KEY ("medicine_id") REFERENCES "public"."medicines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispensing_events" ADD CONSTRAINT "dispensing_events_prescription_id_prescriptions_id_fk" FOREIGN KEY ("prescription_id") REFERENCES "public"."prescriptions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispensing_events" ADD CONSTRAINT "dispensing_events_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispensing_events" ADD CONSTRAINT "dispensing_events_dispensed_by_users_id_fk" FOREIGN KEY ("dispensed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispensing_events" ADD CONSTRAINT "dispensing_events_voided_by_users_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dosage_instruction_history" ADD CONSTRAINT "dosage_instruction_history_doctor_id_doctors_id_fk" FOREIGN KEY ("doctor_id") REFERENCES "public"."doctors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescription_items" ADD CONSTRAINT "prescription_items_prescription_id_prescriptions_id_fk" FOREIGN KEY ("prescription_id") REFERENCES "public"."prescriptions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescription_items" ADD CONSTRAINT "prescription_items_medicine_id_medicines_id_fk" FOREIGN KEY ("medicine_id") REFERENCES "public"."medicines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescription_items" ADD CONSTRAINT "prescription_items_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_doctor_id_doctors_id_fk" FOREIGN KEY ("doctor_id") REFERENCES "public"."doctors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_parent_prescription_id_prescriptions_id_fk" FOREIGN KEY ("parent_prescription_id") REFERENCES "public"."prescriptions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_medicine_id_medicines_id_fk" FOREIGN KEY ("medicine_id") REFERENCES "public"."medicines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_source_prescription_item_id_prescription_items_id_fk" FOREIGN KEY ("source_prescription_item_id") REFERENCES "public"."prescription_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_voids" ADD CONSTRAINT "sale_voids_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_voids" ADD CONSTRAINT "sale_voids_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_prescription_id_prescriptions_id_fk" FOREIGN KEY ("prescription_id") REFERENCES "public"."prescriptions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_cashier_user_id_users_id_fk" FOREIGN KEY ("cashier_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_voided_by_users_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "backup_runs" ADD CONSTRAINT "backup_runs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_prints" ADD CONSTRAINT "document_prints_printed_by_users_id_fk" FOREIGN KEY ("printed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_jobs" ADD CONSTRAINT "export_jobs_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_logs_created_idx" ON "audit_logs" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_logs_entity_idx" ON "audit_logs" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "audit_logs_actor_idx" ON "audit_logs" USING btree ("actor_user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "refresh_sessions_family_idx" ON "refresh_sessions" USING btree ("family_id");--> statement-breakpoint
CREATE INDEX "refresh_sessions_user_idx" ON "refresh_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_username_uq" ON "users" USING btree (lower("username"));--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_uq" ON "users" USING btree (lower("email"));--> statement-breakpoint
CREATE UNIQUE INDEX "medicine_categories_name_uq" ON "medicine_categories" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "medicine_prices_history_idx" ON "medicine_prices" USING btree ("medicine_id","effective_from" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "medicine_prices_current_uq" ON "medicine_prices" USING btree ("medicine_id") WHERE "medicine_prices"."effective_to" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "medicine_unit_conversions_active_uq" ON "medicine_unit_conversions" USING btree ("medicine_id","from_unit_id") WHERE "medicine_unit_conversions"."is_active";--> statement-breakpoint
CREATE UNIQUE INDEX "medicines_sku_uq" ON "medicines" USING btree (upper("sku"));--> statement-breakpoint
CREATE UNIQUE INDEX "medicines_barcode_uq" ON "medicines" USING btree ("barcode") WHERE "medicines"."is_active";--> statement-breakpoint
CREATE UNIQUE INDEX "medicines_identity_uq" ON "medicines" USING btree (lower("name"),lower(coalesce("strength", '')),lower(coalesce("dosage_form", '')),"base_unit_id") WHERE "medicines"."is_active";--> statement-breakpoint
CREATE INDEX "medicines_name_trgm" ON "medicines" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "patients_medical_record_no_uq" ON "patients" USING btree (upper("medical_record_no"));--> statement-breakpoint
CREATE UNIQUE INDEX "patients_nik_uq" ON "patients" USING btree ("nik");--> statement-breakpoint
CREATE INDEX "patients_name_trgm" ON "patients" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "pharmacy_settings_active_uq" ON "pharmacy_settings" USING btree ("is_active") WHERE "pharmacy_settings"."is_active";--> statement-breakpoint
CREATE UNIQUE INDEX "units_code_uq" ON "units" USING btree (lower("code"));--> statement-breakpoint
CREATE INDEX "inventory_adjustment_items_adjustment_idx" ON "inventory_adjustment_items" USING btree ("adjustment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_adjustment_items_batch_uq" ON "inventory_adjustment_items" USING btree ("adjustment_id","batch_id");--> statement-breakpoint
CREATE INDEX "inventory_batches_fefo_idx" ON "inventory_batches" USING btree ("medicine_id","expiry_date","id") WHERE "inventory_batches"."remaining_qty" > 0;--> statement-breakpoint
CREATE INDEX "inventory_batches_expiry_idx" ON "inventory_batches" USING btree ("expiry_date") WHERE "inventory_batches"."remaining_qty" > 0;--> statement-breakpoint
CREATE INDEX "inventory_batches_purchase_item_idx" ON "inventory_batches" USING btree ("purchase_invoice_item_id");--> statement-breakpoint
CREATE INDEX "purchase_invoice_items_invoice_idx" ON "purchase_invoice_items" USING btree ("purchase_invoice_id");--> statement-breakpoint
CREATE INDEX "purchase_invoice_items_medicine_idx" ON "purchase_invoice_items" USING btree ("medicine_id");--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_invoices_supplier_no_uq" ON "purchase_invoices" USING btree ("supplier_id",upper("supplier_invoice_no")) WHERE "purchase_invoices"."status" <> 'VOIDED';--> statement-breakpoint
CREATE INDEX "purchase_invoices_date_idx" ON "purchase_invoices" USING btree ("purchase_date" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "stock_movements_medicine_idx" ON "stock_movements" USING btree ("medicine_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "stock_movements_batch_idx" ON "stock_movements" USING btree ("batch_id");--> statement-breakpoint
CREATE INDEX "stock_movements_reference_idx" ON "stock_movements" USING btree ("reference_type","reference_id");--> statement-breakpoint
CREATE INDEX "stock_movements_created_idx" ON "stock_movements" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "dispensing_event_items_rx_item_idx" ON "dispensing_event_items" USING btree ("prescription_item_id");--> statement-breakpoint
CREATE INDEX "dispensing_events_date_idx" ON "dispensing_events" USING btree ("dispensed_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "dispensing_events_fee_once_uq" ON "dispensing_events" USING btree ("prescription_id") WHERE "dispensing_events"."consultation_fee_billed" and "dispensing_events"."status" = 'COMPLETED';--> statement-breakpoint
CREATE INDEX "dosage_instruction_history_text_trgm" ON "dosage_instruction_history" USING gin ("normalized_text" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "prescription_items_prescription_idx" ON "prescription_items" USING btree ("prescription_id");--> statement-breakpoint
CREATE INDEX "prescription_items_medicine_idx" ON "prescription_items" USING btree ("medicine_id");--> statement-breakpoint
CREATE INDEX "prescriptions_patient_idx" ON "prescriptions" USING btree ("patient_id","prescription_date" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "prescriptions_doctor_idx" ON "prescriptions" USING btree ("doctor_id","prescription_date" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "prescriptions_date_idx" ON "prescriptions" USING btree ("prescription_date" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "prescriptions_period_end_idx" ON "prescriptions" USING btree ("period_end") WHERE "prescriptions"."repeat_schedule" = 'MONTHLY';--> statement-breakpoint
CREATE INDEX "prescriptions_parent_idx" ON "prescriptions" USING btree ("parent_prescription_id");--> statement-breakpoint
CREATE INDEX "sale_items_sale_idx" ON "sale_items" USING btree ("sale_id");--> statement-breakpoint
CREATE INDEX "sale_items_medicine_idx" ON "sale_items" USING btree ("medicine_id");--> statement-breakpoint
CREATE INDEX "sale_payments_sale_idx" ON "sale_payments" USING btree ("sale_id");--> statement-breakpoint
CREATE INDEX "sales_sold_at_idx" ON "sales" USING btree ("sold_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "sales_patient_idx" ON "sales" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "sales_prescription_idx" ON "sales" USING btree ("prescription_id");--> statement-breakpoint
CREATE INDEX "sales_cashier_idx" ON "sales" USING btree ("cashier_user_id","sold_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "backup_runs_started_idx" ON "backup_runs" USING btree ("started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "document_prints_reference_idx" ON "document_prints" USING btree ("document_type","reference_id");--> statement-breakpoint
CREATE INDEX "export_jobs_requested_idx" ON "export_jobs" USING btree ("requested_by","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idempotency_keys_expires_idx" ON "idempotency_keys" USING btree ("expires_at");