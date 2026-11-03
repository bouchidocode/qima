CREATE TYPE "public"."ma_new" AS ENUM('yes', 'no', 'unverified');--> statement-breakpoint
CREATE TYPE "public"."ma_status" AS ENUM('current', 'left', 'not_official');--> statement-breakpoint
CREATE TYPE "public"."size_class" AS ENUM('A', 'B', 'C', 'D', 'E', 'F', 'S');--> statement-breakpoint
ALTER TYPE "public"."body" ADD VALUE 'mpv' BEFORE 'van';--> statement-breakpoint
ALTER TYPE "public"."body" ADD VALUE 'cabrio';--> statement-breakpoint
ALTER TYPE "public"."fuel" ADD VALUE 'phev' BEFORE 'electric';--> statement-breakpoint
ALTER TABLE "generations" ADD COLUMN "code" text;--> statement-breakpoint
ALTER TABLE "makes" ADD COLUMN "country" text;--> statement-breakpoint
ALTER TABLE "makes" ADD COLUMN "reference_tier" text;--> statement-breakpoint
ALTER TABLE "makes" ADD COLUMN "ma_status" "ma_status";--> statement-breakpoint
ALTER TABLE "models" ADD COLUMN "body" "body";--> statement-breakpoint
ALTER TABLE "models" ADD COLUMN "size_class" "size_class";--> statement-breakpoint
ALTER TABLE "models" ADD COLUMN "year_start" integer;--> statement-breakpoint
ALTER TABLE "models" ADD COLUMN "year_end" integer;--> statement-breakpoint
ALTER TABLE "models" ADD COLUMN "fuels" "fuel"[];--> statement-breakpoint
ALTER TABLE "models" ADD COLUMN "ma_new" "ma_new";