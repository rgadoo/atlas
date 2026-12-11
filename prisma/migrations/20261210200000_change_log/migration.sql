-- Imports become change sets: the same rows, renamed, plus where each came from and who made it.
ALTER TYPE "import_status" RENAME TO "change_set_status";
ALTER TYPE "change_set_status" ADD VALUE 'undone';

CREATE TYPE "change_source" AS ENUM ('import', 'screen', 'connector', 'atlas');

ALTER TABLE "import_run" RENAME TO "change_set";
ALTER TABLE "change_set" RENAME CONSTRAINT "import_run_pkey" TO "change_set_pkey";
ALTER TABLE "change_set" ADD COLUMN "source" "change_source" NOT NULL DEFAULT 'import',
                         ADD COLUMN "actor" TEXT NOT NULL DEFAULT '';
ALTER TABLE "change_set" ALTER COLUMN "file_name" DROP NOT NULL;
-- Imports made before this change.
UPDATE "change_set" SET "actor" = 'Spreadsheet: ' || "file_name" WHERE "actor" = '';

CREATE INDEX "change_set_source_created_at_idx" ON "change_set"("source", "created_at" DESC);

-- One row per changed field.
CREATE TABLE "change" (
    "id" UUID NOT NULL,
    "change_set_id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "field" TEXT NOT NULL,
    "old_value" JSONB,
    "new_value" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "change_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "change_application_id_created_at_idx" ON "change"("application_id", "created_at" DESC);
CREATE INDEX "change_change_set_id_idx" ON "change"("change_set_id");

ALTER TABLE "change" ADD CONSTRAINT "change_change_set_id_fkey" FOREIGN KEY ("change_set_id") REFERENCES "change_set"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "change" ADD CONSTRAINT "change_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "application"("id") ON DELETE CASCADE ON UPDATE CASCADE;
