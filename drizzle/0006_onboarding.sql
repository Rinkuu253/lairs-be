ALTER TABLE "tenants" ADD COLUMN "onboarded_at" timestamp with time zone;--> statement-breakpoint
-- Tenant lama yang sudah punya karyawan dianggap selesai onboarding; akun baru (tanpa karyawan) akan melihat onboarding.
UPDATE "tenants" SET "onboarded_at" = "created_at" WHERE EXISTS (SELECT 1 FROM "employees" e WHERE e."tenant_id" = "tenants"."id");
