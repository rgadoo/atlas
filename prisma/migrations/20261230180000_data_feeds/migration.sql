-- Places data comes from. Adds one table and one optional column; nothing existing is changed.
-- All or nothing: if any part fails, the database stays exactly as it was.
BEGIN;

CREATE TABLE "data_feed" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'spreadsheet',
    "location" TEXT NOT NULL DEFAULT '',
    "contact" TEXT NOT NULL DEFAULT '',
    "refresh_days" INTEGER,
    "notes" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "data_feed_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "data_feed_name_key" ON "data_feed"("name");

ALTER TABLE "change_set" ADD COLUMN "feed_id" UUID;
CREATE INDEX "change_set_feed_id_idx" ON "change_set"("feed_id");
ALTER TABLE "change_set" ADD CONSTRAINT "change_set_feed_id_fkey" FOREIGN KEY ("feed_id") REFERENCES "data_feed"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Spreadsheets imported before now become sources, named after their file (feedName in src/lib/forms/feeds.ts).
INSERT INTO "data_feed" ("id", "name", "updated_at")
  SELECT gen_random_uuid(), min(f.name), COALESCE(max(f.applied_at), CURRENT_TIMESTAMP)
  FROM (SELECT applied_at, trim(left(trim(regexp_replace(regexp_replace(file_name, '\.[A-Za-z0-9]+$', ''), '[-_[:space:]]+', ' ', 'g')), 80)) AS name FROM "change_set" WHERE source = 'import' AND status = 'applied' AND file_name IS NOT NULL) f
  WHERE f.name <> '' GROUP BY lower(f.name);
UPDATE "change_set" c SET feed_id = d.id
  FROM (SELECT id, trim(left(trim(regexp_replace(regexp_replace(file_name, '\.[A-Za-z0-9]+$', ''), '[-_[:space:]]+', ' ', 'g')), 80)) AS name FROM "change_set" WHERE source = 'import' AND status = 'applied' AND file_name IS NOT NULL) f
  JOIN "data_feed" d ON lower(d.name) = lower(f.name)
  WHERE c.id = f.id;

COMMIT;
