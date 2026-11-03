ALTER TABLE "listings" ADD COLUMN "raw_version" text;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "listings_last_seen_idx" ON "listings" USING btree ("last_seen");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "transactions_valuation_uq" ON "transactions" USING btree ("valuation_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "transactions_version_year_idx" ON "transactions" USING btree ("version_id","year");