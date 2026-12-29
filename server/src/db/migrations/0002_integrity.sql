-- Harga aktif untuk obat yang sama tidak boleh tumpang tindih.
ALTER TABLE medicine_prices ADD CONSTRAINT medicine_prices_no_overlap
  EXCLUDE USING gist (medicine_id WITH =, tstzrange(effective_from, effective_to) WITH &&);
--> statement-breakpoint
CREATE FUNCTION reject_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Baris % tidak boleh diubah atau dihapus (%)', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END $$;
--> statement-breakpoint
-- Append-only: tidak ada UPDATE maupun DELETE.
CREATE TRIGGER stock_movements_append_only BEFORE UPDATE OR DELETE ON stock_movements
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
CREATE TRIGGER sale_items_append_only BEFORE UPDATE OR DELETE ON sale_items
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
CREATE TRIGGER sale_payments_append_only BEFORE UPDATE OR DELETE ON sale_payments
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
CREATE TRIGGER sale_voids_append_only BEFORE UPDATE OR DELETE ON sale_voids
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
CREATE TRIGGER dispensing_event_items_append_only BEFORE UPDATE OR DELETE ON dispensing_event_items
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
-- Status boleh berubah, tetapi barisnya tidak boleh hilang.
CREATE TRIGGER sales_no_delete BEFORE DELETE ON sales
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
CREATE TRIGGER dispensing_events_no_delete BEFORE DELETE ON dispensing_events
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
CREATE TRIGGER prescriptions_no_delete BEFORE DELETE ON prescriptions
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
CREATE TRIGGER prescription_items_no_delete BEFORE DELETE ON prescription_items
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
CREATE TRIGGER inventory_batches_no_delete BEFORE DELETE ON inventory_batches
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
--> statement-breakpoint
-- Waktu pencatatan resep tidak pernah berubah.
CREATE FUNCTION keep_recorded_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.recorded_at IS DISTINCT FROM OLD.recorded_at THEN
    RAISE EXCEPTION 'recorded_at tidak boleh diubah' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER prescriptions_recorded_at BEFORE UPDATE ON prescriptions
  FOR EACH ROW EXECUTE FUNCTION keep_recorded_at();
--> statement-breakpoint
-- Versi harga hanya boleh ditutup sekali; nilainya tidak pernah berubah.
CREATE FUNCTION medicine_prices_close_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.effective_to IS NULL AND NEW.effective_to IS NOT NULL
     AND (NEW.id, NEW.medicine_id, NEW.purchase_cost, NEW.selling_price, NEW.markup_mode, NEW.markup_value, NEW.effective_from)
       = (OLD.id, OLD.medicine_id, OLD.purchase_cost, OLD.selling_price, OLD.markup_mode, OLD.markup_value, OLD.effective_from)
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Riwayat harga tidak boleh diubah atau dihapus' USING ERRCODE = 'restrict_violation';
END $$;
--> statement-breakpoint
CREATE TRIGGER medicine_prices_immutable BEFORE UPDATE OR DELETE ON medicine_prices
  FOR EACH ROW EXECUTE FUNCTION medicine_prices_close_only();
