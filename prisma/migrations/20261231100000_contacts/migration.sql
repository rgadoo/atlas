-- Who supports an application and who looks after its data, phone numbers, the ID a system catalog gives an
-- application, and the larger system it is part of. Only adds; nothing already stored changes.
ALTER TYPE "role" ADD VALUE IF NOT EXISTS 'support';
ALTER TYPE "role" ADD VALUE IF NOT EXISTS 'custodian';

ALTER TABLE "person" ADD COLUMN IF NOT EXISTS "phone" TEXT;

ALTER TABLE "application" ADD COLUMN IF NOT EXISTS "catalog_id" TEXT;
ALTER TABLE "application" ADD COLUMN IF NOT EXISTS "parent_id" UUID;
CREATE UNIQUE INDEX "application_catalog_id_key" ON "application"("catalog_id");
CREATE INDEX "application_parent_id_idx" ON "application"("parent_id");
ALTER TABLE "application" ADD CONSTRAINT "application_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "application"("id") ON DELETE SET NULL ON UPDATE CASCADE;
