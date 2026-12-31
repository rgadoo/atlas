-- What "Undo this import" needs to put things back. Imports made before this stay as they are, without an undo.
ALTER TABLE "change_set" ADD COLUMN IF NOT EXISTS "undo" JSONB;
