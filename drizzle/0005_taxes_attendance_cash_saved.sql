CREATE TABLE "attendances" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"business_date" date NOT NULL,
	"clock_in_at" timestamp with time zone NOT NULL,
	"clock_out_at" timestamp with time zone,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cash_movements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"employee_id" uuid,
	"type" text NOT NULL,
	"amount" integer NOT NULL,
	"note" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"removed_at" timestamp with time zone,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_taxes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"tax_rule_id" uuid,
	"name" text NOT NULL,
	"pct" numeric(5, 2) NOT NULL,
	"included" boolean NOT NULL,
	"is_service" boolean NOT NULL,
	"amount" integer NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "saved_orders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"employee_id" uuid,
	"customer_name" text NOT NULL,
	"member_id" uuid,
	"order_type" text NOT NULL,
	"channel" text,
	"table_name" text,
	"lines" jsonb NOT NULL,
	"order_discount" jsonb,
	"member" jsonb,
	"item_count" integer NOT NULL,
	"saved_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"closed_at" timestamp with time zone,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shift_opening_cash_changes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	"employee_id" uuid,
	"previous_amount" integer NOT NULL,
	"new_amount" integer NOT NULL,
	"reason" text,
	"changed_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tax_rule_items" (
	"tax_rule_id" uuid NOT NULL,
	"menu_item_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	CONSTRAINT "tax_rule_items_tax_rule_id_menu_item_id_pk" PRIMARY KEY("tax_rule_id","menu_item_id")
);
--> statement-breakpoint
CREATE TABLE "tax_rules" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"pct" numeric(5, 2) NOT NULL,
	"nature" text DEFAULT 'exclusive' NOT NULL,
	"is_service" boolean DEFAULT false NOT NULL,
	"applies_to_all_items" boolean DEFAULT false NOT NULL,
	"applies_to_custom" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_taxes" ADD CONSTRAINT "order_taxes_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_taxes" ADD CONSTRAINT "order_taxes_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_orders" ADD CONSTRAINT "saved_orders_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_orders" ADD CONSTRAINT "saved_orders_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_orders" ADD CONSTRAINT "saved_orders_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_opening_cash_changes" ADD CONSTRAINT "shift_opening_cash_changes_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_opening_cash_changes" ADD CONSTRAINT "shift_opening_cash_changes_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_rule_items" ADD CONSTRAINT "tax_rule_items_tax_rule_id_tax_rules_id_fk" FOREIGN KEY ("tax_rule_id") REFERENCES "public"."tax_rules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_rule_items" ADD CONSTRAINT "tax_rule_items_menu_item_id_menu_items_id_fk" FOREIGN KEY ("menu_item_id") REFERENCES "public"."menu_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_rule_items" ADD CONSTRAINT "tax_rule_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_rules" ADD CONSTRAINT "tax_rules_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attendances_tenant_date_idx" ON "attendances" USING btree ("tenant_id","business_date");--> statement-breakpoint
CREATE INDEX "attendances_employee_idx" ON "attendances" USING btree ("employee_id","clock_in_at");--> statement-breakpoint
CREATE INDEX "cash_movements_shift_idx" ON "cash_movements" USING btree ("shift_id");--> statement-breakpoint
CREATE INDEX "order_taxes_order_idx" ON "order_taxes" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_taxes_tenant_rule_idx" ON "order_taxes" USING btree ("tenant_id","tax_rule_id");--> statement-breakpoint
CREATE INDEX "saved_orders_tenant_updated_idx" ON "saved_orders" USING btree ("tenant_id","updated_at");--> statement-breakpoint
CREATE INDEX "shift_opening_cash_changes_shift_idx" ON "shift_opening_cash_changes" USING btree ("shift_id");--> statement-breakpoint
CREATE INDEX "tax_rule_items_menu_idx" ON "tax_rule_items" USING btree ("menu_item_id");--> statement-breakpoint
CREATE INDEX "tax_rules_tenant_updated_idx" ON "tax_rules" USING btree ("tenant_id","updated_at");--> statement-breakpoint
-- Aturan pajak bawaan untuk tenant yang sudah ada, sama dengan bawaan frontend:
-- PB1 10% dan Service 5% (di luar harga, semua menu + item custom), PPN 11% nonaktif.
INSERT INTO "tax_rules" ("id", "tenant_id", "name", "pct", "nature", "is_service", "applies_to_all_items", "applies_to_custom", "active", "sort")
SELECT gen_random_uuid(), t."id", d.name, d.pct, 'exclusive', d.is_service, d.all_items, d.all_items, d.active, d.sort
FROM "tenants" t
CROSS JOIN (VALUES
	('PB1 (Pajak Restoran)', 10.00, false, true, true, 1),
	('Service', 5.00, true, true, true, 2),
	('PPN', 11.00, false, false, false, 3)
) AS d(name, pct, is_service, all_items, active, sort)
WHERE NOT EXISTS (SELECT 1 FROM "tax_rules" r WHERE r."tenant_id" = t."id");
