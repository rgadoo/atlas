-- Tiers go from 1 to 5, as the forms and the import offer. The first version only let the database keep 1 to 3.
-- Existing tiers are not touched. All or nothing.
BEGIN;
ALTER TABLE "application" DROP CONSTRAINT IF EXISTS "application_tier_range";
ALTER TABLE "application" ADD CONSTRAINT "application_tier_range" CHECK ("tier" IS NULL OR "tier" BETWEEN 1 AND 5);
COMMIT;
