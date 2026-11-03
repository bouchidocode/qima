CREATE TYPE "public"."price_type" AS ENUM('asking', 'dealer_sale', 'trade_in');--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "price_type" "price_type" DEFAULT 'asking' NOT NULL;