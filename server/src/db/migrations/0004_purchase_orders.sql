CREATE TYPE "public"."purchase_order_type" AS ENUM('REGULAR', 'PSYCHOTROPIC', 'OOT', 'PRECURSOR');--> statement-breakpoint
CREATE TYPE "public"."purchase_order_source" AS ENUM('DIGITAL', 'MANUAL');--> statement-breakpoint
CREATE TYPE "public"."purchase_order_status" AS ENUM('DRAFT', 'IN_REVIEW', 'APPROVED', 'RECORDED', 'VERIFIED', 'ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');--> statement-breakpoint
CREATE SEQUENCE "public"."order_oot_no_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "public"."order_precursor_no_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "public"."order_psychotropic_no_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "public"."order_regular_no_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "purchase_order_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purchase_order_id" uuid NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"sha256" text NOT NULL,
	"content" "bytea" NOT NULL,
	"description" text,
	"uploaded_at" timestamp with time zone NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	"remove_reason" text,
	CONSTRAINT "purchase_order_attachments_type" CHECK ("purchase_order_attachments"."mime_type" in ('image/jpeg', 'image/png', 'application/pdf')),
	CONSTRAINT "purchase_order_attachments_size" CHECK ("purchase_order_attachments"."size_bytes" = octet_length("purchase_order_attachments"."content") and "purchase_order_attachments"."size_bytes" > 0)
);
--> statement-breakpoint
CREATE TABLE "purchase_order_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purchase_order_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"content_json" jsonb NOT NULL,
	"is_sample" boolean NOT NULL,
	"approved_at" timestamp with time zone NOT NULL,
	"approved_by" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchase_order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purchase_order_id" uuid NOT NULL,
	"medicine_id" uuid NOT NULL,
	"medicine_name_snapshot" text NOT NULL,
	"active_substance_snapshot" text,
	"dosage_form_snapshot" text,
	"strength_snapshot" text,
	"unit_id" uuid NOT NULL,
	"unit_label_snapshot" text NOT NULL,
	"base_unit_label_snapshot" text NOT NULL,
	"qty" numeric(18, 3) NOT NULL,
	"to_base_factor" numeric(18, 3) NOT NULL,
	"base_qty" numeric(18, 3) NOT NULL,
	"received_base_qty" numeric(18, 3) DEFAULT 0 NOT NULL,
	"notes" text,
	"sort_order" integer NOT NULL,
	CONSTRAINT "purchase_order_items_positive" CHECK ("purchase_order_items"."qty" > 0 and "purchase_order_items"."base_qty" > 0 and "purchase_order_items"."to_base_factor" > 0),
	CONSTRAINT "purchase_order_items_received_range" CHECK ("purchase_order_items"."received_base_qty" >= 0 and "purchase_order_items"."received_base_qty" <= "purchase_order_items"."base_qty")
);
--> statement-breakpoint
CREATE TABLE "purchase_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_no" text NOT NULL,
	"order_type" "purchase_order_type" NOT NULL,
	"source" "purchase_order_source" NOT NULL,
	"status" "purchase_order_status" NOT NULL,
	"supplier_id" uuid NOT NULL,
	"order_date" date NOT NULL,
	"notes" text,
	"revision" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"approved_at" timestamp with time zone,
	"approved_by" uuid,
	"ordered_at" timestamp with time zone,
	"ordered_by" uuid,
	"cancel_reason" text,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "purchase_orders_status_source" CHECK (case "purchase_orders"."source"
        when 'DIGITAL' then "purchase_orders"."status" not in ('RECORDED', 'VERIFIED')
        else "purchase_orders"."status" not in ('DRAFT', 'IN_REVIEW', 'APPROVED')
      end),
	CONSTRAINT "purchase_orders_approved" CHECK ("purchase_orders"."status" in ('DRAFT', 'IN_REVIEW', 'RECORDED', 'CANCELLED') or ("purchase_orders"."approved_at" is not null and "purchase_orders"."approved_by" is not null)),
	CONSTRAINT "purchase_orders_cancelled" CHECK (("purchase_orders"."status" = 'CANCELLED') = ("purchase_orders"."cancel_reason" is not null)),
	CONSTRAINT "purchase_orders_revision_nonneg" CHECK ("purchase_orders"."revision" >= 0)
);
--> statement-breakpoint
ALTER TABLE "medicines" ADD COLUMN "purchase_order_type" "purchase_order_type";--> statement-breakpoint
ALTER TABLE "pharmacy_settings" ADD COLUMN "city" text;--> statement-breakpoint
ALTER TABLE "pharmacy_settings" ADD COLUMN "order_letters_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pharmacy_settings" ADD COLUMN "order_letters_verified_by" uuid;--> statement-breakpoint
ALTER TABLE "purchase_invoice_items" ADD COLUMN "purchase_order_item_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_order_attachments" ADD CONSTRAINT "purchase_order_attachments_purchase_order_id_purchase_orders_id_fk" FOREIGN KEY ("purchase_order_id") REFERENCES "public"."purchase_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_attachments" ADD CONSTRAINT "purchase_order_attachments_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_attachments" ADD CONSTRAINT "purchase_order_attachments_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_documents" ADD CONSTRAINT "purchase_order_documents_purchase_order_id_purchase_orders_id_fk" FOREIGN KEY ("purchase_order_id") REFERENCES "public"."purchase_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_documents" ADD CONSTRAINT "purchase_order_documents_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_purchase_order_id_purchase_orders_id_fk" FOREIGN KEY ("purchase_order_id") REFERENCES "public"."purchase_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_medicine_id_medicines_id_fk" FOREIGN KEY ("medicine_id") REFERENCES "public"."medicines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_ordered_by_users_id_fk" FOREIGN KEY ("ordered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_order_attachments_content_uq" ON "purchase_order_attachments" USING btree ("purchase_order_id","sha256") WHERE "purchase_order_attachments"."removed_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_order_documents_revision_uq" ON "purchase_order_documents" USING btree ("purchase_order_id","revision");--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_order_items_medicine_uq" ON "purchase_order_items" USING btree ("purchase_order_id","medicine_id");--> statement-breakpoint
CREATE INDEX "purchase_order_items_medicine_idx" ON "purchase_order_items" USING btree ("medicine_id");--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_orders_no_uq" ON "purchase_orders" USING btree ("order_type",extract(year from "order_date"),upper("order_no")) WHERE "purchase_orders"."status" <> 'CANCELLED';--> statement-breakpoint
CREATE INDEX "purchase_orders_date_idx" ON "purchase_orders" USING btree ("order_date");--> statement-breakpoint
CREATE INDEX "purchase_orders_supplier_idx" ON "purchase_orders" USING btree ("supplier_id","status");--> statement-breakpoint
ALTER TABLE "pharmacy_settings" ADD CONSTRAINT "pharmacy_settings_order_letters_verified_by_users_id_fk" FOREIGN KEY ("order_letters_verified_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_invoice_items" ADD CONSTRAINT "purchase_invoice_items_purchase_order_item_id_purchase_order_items_id_fk" FOREIGN KEY ("purchase_order_item_id") REFERENCES "public"."purchase_order_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "purchase_invoice_items_order_item_idx" ON "purchase_invoice_items" USING btree ("purchase_order_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_movements_receipt_uq" ON "stock_movements" USING btree ("reference_line_id") WHERE "stock_movements"."movement_type" = 'PURCHASE_IN';--> statement-breakpoint
-- Surat pesanan lahir sebagai DRAFT atau RECORDED, tidak pernah hilang, dan isinya terkunci setelah keluar dari kedua status itu.
CREATE FUNCTION purchase_orders_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status IN ('DRAFT', 'RECORDED') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Surat pesanan baru tidak boleh langsung berstatus %', NEW.status USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.status = 'CANCELLED' THEN
    RAISE EXCEPTION 'Surat pesanan % sudah dibatalkan', OLD.order_no USING ERRCODE = 'restrict_violation';
  END IF;
  IF (NEW.id, NEW.order_type, NEW.source, NEW.created_at, NEW.created_by)
     IS DISTINCT FROM (OLD.id, OLD.order_type, OLD.source, OLD.created_at, OLD.created_by) THEN
    RAISE EXCEPTION 'Jenis dan asal surat pesanan % tidak boleh diubah', OLD.order_no USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.status NOT IN ('DRAFT', 'RECORDED')
     AND (NEW.order_no, NEW.supplier_id, NEW.order_date, NEW.notes)
         IS DISTINCT FROM (OLD.order_no, OLD.supplier_id, OLD.order_date, OLD.notes) THEN
    RAISE EXCEPTION 'Isi surat pesanan % sudah terkunci', OLD.order_no USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER purchase_orders_locked BEFORE INSERT OR UPDATE ON purchase_orders
  FOR EACH ROW EXECUTE FUNCTION purchase_orders_guard();
--> statement-breakpoint
CREATE TRIGGER purchase_orders_no_delete BEFORE DELETE ON purchase_orders
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
-- Baris surat ikut terkunci; sesudah dipesan hanya jumlah diterima yang boleh berubah.
CREATE FUNCTION purchase_order_items_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  line purchase_order_items%ROWTYPE;
  parent purchase_orders%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' THEN line := OLD; ELSE line := NEW; END IF;
  SELECT * INTO parent FROM purchase_orders WHERE id = line.purchase_order_id;
  IF TG_OP = 'UPDATE' THEN
    IF parent.status IN ('ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED')
       AND to_jsonb(NEW) - 'received_base_qty' = to_jsonb(OLD) - 'received_base_qty' THEN
      RETURN NEW;
    END IF;
  ELSIF parent.status IN ('DRAFT', 'RECORDED') THEN
    RETURN line;
  END IF;
  RAISE EXCEPTION 'Isi surat pesanan % sudah terkunci', parent.order_no USING ERRCODE = 'restrict_violation';
END $$;
--> statement-breakpoint
CREATE TRIGGER purchase_order_items_locked BEFORE INSERT OR UPDATE OR DELETE ON purchase_order_items
  FOR EACH ROW EXECUTE FUNCTION purchase_order_items_guard();
--> statement-breakpoint
CREATE TRIGGER purchase_order_documents_append_only BEFORE UPDATE OR DELETE ON purchase_order_documents
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
-- Berkas asli tidak pernah berubah. Lampiran hanya bisa ditandai dilepas, satu kali.
CREATE FUNCTION purchase_order_attachments_remove_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.removed_at IS NULL AND NEW.removed_at IS NOT NULL
     AND (NEW.id, NEW.purchase_order_id, NEW.file_name, NEW.mime_type, NEW.size_bytes, NEW.sha256, NEW.content,
          NEW.description, NEW.uploaded_at, NEW.uploaded_by)
         IS NOT DISTINCT FROM
         (OLD.id, OLD.purchase_order_id, OLD.file_name, OLD.mime_type, OLD.size_bytes, OLD.sha256, OLD.content,
          OLD.description, OLD.uploaded_at, OLD.uploaded_by) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Lampiran surat pesanan tidak boleh diubah' USING ERRCODE = 'restrict_violation';
END $$;
--> statement-breakpoint
CREATE TRIGGER purchase_order_attachments_immutable BEFORE UPDATE ON purchase_order_attachments
  FOR EACH ROW EXECUTE FUNCTION purchase_order_attachments_remove_only();
--> statement-breakpoint
CREATE TRIGGER purchase_order_attachments_no_delete BEFORE DELETE ON purchase_order_attachments
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
