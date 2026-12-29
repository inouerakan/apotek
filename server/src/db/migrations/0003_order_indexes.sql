DROP INDEX "audit_logs_created_idx";--> statement-breakpoint
DROP INDEX "audit_logs_actor_idx";--> statement-breakpoint
DROP INDEX "medicine_prices_history_idx";--> statement-breakpoint
DROP INDEX "purchase_invoices_date_idx";--> statement-breakpoint
DROP INDEX "stock_movements_medicine_idx";--> statement-breakpoint
DROP INDEX "stock_movements_created_idx";--> statement-breakpoint
DROP INDEX "dispensing_events_date_idx";--> statement-breakpoint
DROP INDEX "prescriptions_patient_idx";--> statement-breakpoint
DROP INDEX "prescriptions_doctor_idx";--> statement-breakpoint
DROP INDEX "prescriptions_date_idx";--> statement-breakpoint
DROP INDEX "sales_sold_at_idx";--> statement-breakpoint
DROP INDEX "sales_cashier_idx";--> statement-breakpoint
DROP INDEX "backup_runs_started_idx";--> statement-breakpoint
DROP INDEX "export_jobs_requested_idx";--> statement-breakpoint
CREATE INDEX "audit_logs_created_idx" ON "audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_actor_idx" ON "audit_logs" USING btree ("actor_user_id","created_at");--> statement-breakpoint
CREATE INDEX "medicine_prices_history_idx" ON "medicine_prices" USING btree ("medicine_id","effective_from");--> statement-breakpoint
CREATE INDEX "purchase_invoices_date_idx" ON "purchase_invoices" USING btree ("purchase_date");--> statement-breakpoint
CREATE INDEX "stock_movements_medicine_idx" ON "stock_movements" USING btree ("medicine_id","created_at");--> statement-breakpoint
CREATE INDEX "stock_movements_created_idx" ON "stock_movements" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "dispensing_events_date_idx" ON "dispensing_events" USING btree ("dispensed_at");--> statement-breakpoint
CREATE INDEX "prescriptions_patient_idx" ON "prescriptions" USING btree ("patient_id","prescription_date");--> statement-breakpoint
CREATE INDEX "prescriptions_doctor_idx" ON "prescriptions" USING btree ("doctor_id","prescription_date");--> statement-breakpoint
CREATE INDEX "prescriptions_date_idx" ON "prescriptions" USING btree ("prescription_date");--> statement-breakpoint
CREATE INDEX "sales_sold_at_idx" ON "sales" USING btree ("sold_at");--> statement-breakpoint
CREATE INDEX "sales_cashier_idx" ON "sales" USING btree ("cashier_user_id","sold_at");--> statement-breakpoint
CREATE INDEX "backup_runs_started_idx" ON "backup_runs" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "export_jobs_requested_idx" ON "export_jobs" USING btree ("requested_by","created_at");