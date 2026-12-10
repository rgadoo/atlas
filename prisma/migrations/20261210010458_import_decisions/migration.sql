-- AlterTable
ALTER TABLE "import_run" ADD COLUMN     "decisions" JSONB NOT NULL DEFAULT '{}';
