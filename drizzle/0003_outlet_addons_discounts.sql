CREATE TABLE "addons" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"price" integer NOT NULL,
	"available" boolean DEFAULT true NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "discounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"value" integer NOT NULL,
	"scope" text NOT NULL,
	"max_amount" integer,
	"active" boolean DEFAULT true NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outlet_profiles" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "menu_items" ADD COLUMN "addon_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "discount_name" text;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "discount_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "discount_name" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "discount_id" uuid;--> statement-breakpoint
ALTER TABLE "addons" ADD CONSTRAINT "addons_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discounts" ADD CONSTRAINT "discounts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outlet_profiles" ADD CONSTRAINT "outlet_profiles_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "addons_tenant_updated_idx" ON "addons" USING btree ("tenant_id","updated_at");--> statement-breakpoint
CREATE INDEX "discounts_tenant_updated_idx" ON "discounts" USING btree ("tenant_id","updated_at");--> statement-breakpoint
-- Pindahkan identitas outlet dari pengaturan struk ke profil outlet.
INSERT INTO "outlet_profiles" ("tenant_id", "data")
SELECT t."id", jsonb_build_object(
	'name', coalesce(nullif(r."data"->>'name', ''), t."name"),
	'address', coalesce(r."data"->>'address', ''),
	'phone', '',
	'social', coalesce(r."data"->>'contact', ''),
	'email', '',
	'npwp', coalesce(r."data"->>'npwp', ''),
	'logoUrl', coalesce(r."data"->'logoUrl', 'null'::jsonb)
)
FROM "tenants" t LEFT JOIN "receipt_settings" r ON r."tenant_id" = t."id"
ON CONFLICT ("tenant_id") DO NOTHING;--> statement-breakpoint
UPDATE "receipt_settings" SET "data" = "data" - 'name' - 'address' - 'contact' - 'npwp' - 'logoUrl';
