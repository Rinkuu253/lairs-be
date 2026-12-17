ALTER TABLE "orders" ADD COLUMN "saved_order_id" uuid;--> statement-breakpoint
CREATE INDEX "order_events_tenant_received_idx" ON "order_events" USING btree ("tenant_id","received_at");--> statement-breakpoint
CREATE INDEX "orders_tenant_saved_order_idx" ON "orders" USING btree ("tenant_id","saved_order_id");