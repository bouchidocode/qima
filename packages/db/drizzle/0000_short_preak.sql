CREATE TYPE "public"."accident_history" AS ENUM('none', 'minor', 'major');--> statement-breakpoint
CREATE TYPE "public"."body" AS ENUM('hatchback', 'sedan', 'suv', 'estate', 'van', 'pickup', 'coupe');--> statement-breakpoint
CREATE TYPE "public"."brand_tier" AS ENUM('budget', 'mainstream', 'premium');--> statement-breakpoint
CREATE TYPE "public"."fuel" AS ENUM('petrol', 'diesel', 'hybrid', 'electric');--> statement-breakpoint
CREATE TYPE "public"."gearbox" AS ENUM('manual', 'automatic');--> statement-breakpoint
CREATE TYPE "public"."origin" AS ENUM('maroc', 'dedouanee', 'ww_importee');--> statement-breakpoint
CREATE TYPE "public"."segment" AS ENUM('A', 'B', 'C', 'D', 'SUV', 'LCV');--> statement-breakpoint
CREATE TYPE "public"."transaction_type" AS ENUM('sale', 'purchase');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "coefficients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"segment" "segment",
	"value" double precision NOT NULL,
	"version" text NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coefficients_key_segment_version_uq" UNIQUE NULLS NOT DISTINCT("key","segment","version")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "generations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"model_id" uuid NOT NULL,
	"name" text NOT NULL,
	"year_start" integer NOT NULL,
	"year_end" integer
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "listings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"version_id" uuid,
	"raw_make" text,
	"raw_model" text,
	"year" integer NOT NULL,
	"km" integer,
	"fuel" "fuel",
	"gearbox" "gearbox",
	"city" text,
	"origin" "origin",
	"price_mad" integer NOT NULL,
	"first_seen" timestamp with time zone NOT NULL,
	"last_seen" timestamp with time zone NOT NULL,
	CONSTRAINT "listings_price_positive" CHECK ("listings"."price_mad" > 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "makes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"brand_tier" "brand_tier" NOT NULL,
	CONSTRAINT "makes_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "models" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"make_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "new_prices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"price_mad" integer NOT NULL,
	"source" text NOT NULL,
	"source_url" text,
	"checked_at" date,
	CONSTRAINT "new_prices_price_positive" CHECK ("new_prices"."price_mad" > 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version_id" uuid,
	"valuation_id" uuid,
	"year" integer NOT NULL,
	"km" integer NOT NULL,
	"origin" "origin",
	"accident" "accident_history",
	"price_mad" integer NOT NULL,
	"date" date NOT NULL,
	"type" "transaction_type" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transactions_price_positive" CHECK ("transactions"."price_mad" > 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "valuations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"input" jsonb NOT NULL,
	"output" jsonb NOT NULL,
	"engine_version" text NOT NULL,
	"coefficients_version" text NOT NULL,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"generation_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"engine" text NOT NULL,
	"fuel" "fuel" NOT NULL,
	"gearbox" "gearbox" NOT NULL,
	"cv_fiscaux" integer,
	"body" "body" NOT NULL,
	"segment" "segment" NOT NULL,
	CONSTRAINT "versions_key_unique" UNIQUE("key")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "generations" ADD CONSTRAINT "generations_model_id_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."models"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "listings" ADD CONSTRAINT "listings_version_id_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."versions"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "models" ADD CONSTRAINT "models_make_id_makes_id_fk" FOREIGN KEY ("make_id") REFERENCES "public"."makes"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "new_prices" ADD CONSTRAINT "new_prices_version_id_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."versions"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "transactions" ADD CONSTRAINT "transactions_version_id_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."versions"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "transactions" ADD CONSTRAINT "transactions_valuation_id_valuations_id_fk" FOREIGN KEY ("valuation_id") REFERENCES "public"."valuations"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "versions" ADD CONSTRAINT "versions_generation_id_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."generations"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "coefficients_active_idx" ON "coefficients" USING btree ("active");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "generations_model_name_uq" ON "generations" USING btree ("model_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "listings_source_external_uq" ON "listings" USING btree ("source","external_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "listings_version_year_idx" ON "listings" USING btree ("version_id","year");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "models_make_slug_uq" ON "models" USING btree ("make_id","slug");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "new_prices_version_year_source_uq" ON "new_prices" USING btree ("version_id","year","source");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "valuations_user_idx" ON "valuations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "versions_generation_idx" ON "versions" USING btree ("generation_id");