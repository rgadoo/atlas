-- CreateEnum
CREATE TYPE "position_status" AS ENUM ('open', 'filled');

-- CreateEnum
CREATE TYPE "role" AS ENUM ('business_owner', 'dev_manager', 'principal_architect', 'developer', 'dba', 'analyst', 'other');

-- CreateEnum
CREATE TYPE "lifecycle" AS ENUM ('planned', 'active', 'maintenance', 'retiring', 'retired');

-- CreateEnum
CREATE TYPE "sourcing" AS ENUM ('in_house', 'vendor', 'saas');

-- CreateEnum
CREATE TYPE "time_decision" AS ENUM ('tolerate', 'invest', 'migrate', 'eliminate');

-- CreateEnum
CREATE TYPE "note_kind" AS ENUM ('interview', 'question', 'decision', 'risk');

-- CreateEnum
CREATE TYPE "tech_category" AS ENUM ('runtime', 'framework', 'data_access', 'database', 'os', 'hosting', 'language', 'tool');

-- CreateEnum
CREATE TYPE "dates_source" AS ENUM ('endoflife', 'vendor', 'manual');

-- CreateEnum
CREATE TYPE "stack_status" AS ENUM ('current', 'target');

-- CreateEnum
CREATE TYPE "integration_method" AS ENUM ('rest_api', 'file', 'sftp', 'database_link', 'message_queue', 'other');

-- CreateEnum
CREATE TYPE "source_kind" AS ENUM ('github', 'jenkins', 'endoflife', 'veracode', 'dependabot', 'azure_repos', 'azure_pipelines', 'github_actions', 'sonarqube', 'servicenow', 'monitoring', 'jira', 'sharepoint', 'cloud_cost', 'manual', 'atlas');

-- CreateEnum
CREATE TYPE "source_status" AS ENUM ('connected', 'not_connected', 'error');

-- CreateEnum
CREATE TYPE "link_kind" AS ENUM ('repository', 'pipeline', 'security_profile', 'service', 'project', 'docs');

-- CreateEnum
CREATE TYPE "link_status" AS ENUM ('suggested', 'linked', 'rejected');

-- CreateEnum
CREATE TYPE "signal_status" AS ENUM ('ok', 'warn', 'risk', 'none');

-- CreateEnum
CREATE TYPE "activity_kind" AS ENUM ('score_change', 'note', 'import', 'sync', 'link', 'edit', 'alert');

-- CreateEnum
CREATE TYPE "import_status" AS ENUM ('draft', 'applied', 'discarded');

-- CreateTable
CREATE TABLE "business_area" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#8B93A1',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "business_area_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "business_area_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "person" (
    "id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "email" TEXT,
    "job_title" TEXT,
    "team_id" UUID,
    "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "person_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "position" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "team_id" UUID,
    "status" "position_status" NOT NULL DEFAULT 'open',
    "filled_by_person_id" UUID,
    "opened_on" DATE,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "position_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignment" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "role" "role" NOT NULL,
    "person_id" UUID,
    "position_id" UUID,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "assignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "business_area_id" UUID NOT NULL,
    "tier" INTEGER,
    "lifecycle" "lifecycle" NOT NULL DEFAULT 'active',
    "sourcing" "sourcing" NOT NULL DEFAULT 'in_house',
    "data_tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "stack_raw" TEXT,
    "archived_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "application_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "assessed_on" DATE NOT NULL,
    "assessed_by" TEXT NOT NULL,
    "knowledge_score" INTEGER NOT NULL,
    "time_decision" "time_decision",
    "summary" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "assessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "note" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "kind" "note_kind" NOT NULL,
    "body" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "note_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "technology" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "family" TEXT NOT NULL,
    "version" TEXT,
    "category" "tech_category" NOT NULL,
    "vendor" TEXT,
    "support_end" DATE,
    "security_end" DATE,
    "support_note" TEXT,
    "is_lts" BOOLEAN NOT NULL DEFAULT false,
    "eol_product" TEXT,
    "eol_cycle" TEXT,
    "dates_source" "dates_source" NOT NULL DEFAULT 'manual',
    "dates_checked_on" DATE,
    "advisory" TEXT,
    "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "technology_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application_technology" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "technology_id" UUID NOT NULL,
    "status" "stack_status" NOT NULL DEFAULT 'current',
    "note" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "application_technology_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_system" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "owner_org" TEXT,
    "description" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "external_system_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integration" (
    "id" UUID NOT NULL,
    "from_application_id" UUID,
    "from_external_id" UUID,
    "to_application_id" UUID,
    "to_external_id" UUID,
    "method" "integration_method" NOT NULL,
    "frequency" TEXT NOT NULL DEFAULT '',
    "data_tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "owner_team_id" UUID,
    "description" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "integration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "data_source" (
    "id" UUID NOT NULL,
    "kind" "source_kind" NOT NULL,
    "name" TEXT NOT NULL,
    "base_url" TEXT,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "secret_env" TEXT,
    "status" "source_status" NOT NULL DEFAULT 'not_connected',
    "last_sync_at" TIMESTAMPTZ,
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "data_source_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source_link" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "data_source_id" UUID NOT NULL,
    "link_kind" "link_kind" NOT NULL,
    "external_ref" TEXT NOT NULL,
    "status" "link_status" NOT NULL DEFAULT 'suggested',
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "source_link_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signal" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "data_source_id" UUID NOT NULL,
    "source_link_id" UUID,
    "metric" TEXT NOT NULL,
    "value_num" DOUBLE PRECISION,
    "value_text" TEXT,
    "status" "signal_status" NOT NULL DEFAULT 'none',
    "detail" JSONB,
    "captured_at" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "signal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity" (
    "id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "application_id" UUID,
    "kind" "activity_kind" NOT NULL,
    "summary" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "detail" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "activity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_run" (
    "id" UUID NOT NULL,
    "file_name" TEXT NOT NULL,
    "status" "import_status" NOT NULL DEFAULT 'draft',
    "column_map" JSONB NOT NULL DEFAULT '{}',
    "rows" JSONB NOT NULL DEFAULT '[]',
    "counts" JSONB NOT NULL DEFAULT '{}',
    "applied_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "import_run_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "business_area_name_key" ON "business_area"("name");

-- CreateIndex
CREATE UNIQUE INDEX "business_area_code_key" ON "business_area"("code");

-- CreateIndex
CREATE UNIQUE INDEX "team_name_key" ON "team"("name");

-- CreateIndex
CREATE UNIQUE INDEX "person_email_key" ON "person"("email");

-- CreateIndex
CREATE INDEX "assignment_person_id_idx" ON "assignment"("person_id");

-- CreateIndex
CREATE UNIQUE INDEX "assignment_application_id_role_person_id_key" ON "assignment"("application_id", "role", "person_id");

-- CreateIndex
CREATE UNIQUE INDEX "assignment_application_id_role_position_id_key" ON "assignment"("application_id", "role", "position_id");

-- CreateIndex
CREATE UNIQUE INDEX "application_code_key" ON "application"("code");

-- CreateIndex
CREATE INDEX "application_business_area_id_idx" ON "application"("business_area_id");

-- CreateIndex
CREATE INDEX "assessment_application_id_assessed_on_idx" ON "assessment"("application_id", "assessed_on" DESC);

-- CreateIndex
CREATE INDEX "note_application_id_idx" ON "note"("application_id");

-- CreateIndex
CREATE UNIQUE INDEX "technology_name_key" ON "technology"("name");

-- CreateIndex
CREATE INDEX "application_technology_technology_id_idx" ON "application_technology"("technology_id");

-- CreateIndex
CREATE UNIQUE INDEX "application_technology_application_id_technology_id_status_key" ON "application_technology"("application_id", "technology_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "external_system_name_key" ON "external_system"("name");

-- CreateIndex
CREATE UNIQUE INDEX "data_source_kind_key" ON "data_source"("kind");

-- CreateIndex
CREATE UNIQUE INDEX "source_link_data_source_id_link_kind_external_ref_applicati_key" ON "source_link"("data_source_id", "link_kind", "external_ref", "application_id");

-- CreateIndex
CREATE INDEX "signal_application_id_metric_captured_at_idx" ON "signal"("application_id", "metric", "captured_at" DESC);

-- CreateIndex
CREATE INDEX "signal_metric_captured_at_idx" ON "signal"("metric", "captured_at" DESC);

-- CreateIndex
CREATE INDEX "activity_occurred_at_idx" ON "activity"("occurred_at" DESC);

-- CreateIndex
CREATE INDEX "activity_application_id_occurred_at_idx" ON "activity"("application_id", "occurred_at" DESC);

-- AddForeignKey
ALTER TABLE "team" ADD CONSTRAINT "team_business_area_id_fkey" FOREIGN KEY ("business_area_id") REFERENCES "business_area"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "person" ADD CONSTRAINT "person_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "position" ADD CONSTRAINT "position_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "position" ADD CONSTRAINT "position_filled_by_person_id_fkey" FOREIGN KEY ("filled_by_person_id") REFERENCES "person"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment" ADD CONSTRAINT "assignment_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment" ADD CONSTRAINT "assignment_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "person"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment" ADD CONSTRAINT "assignment_position_id_fkey" FOREIGN KEY ("position_id") REFERENCES "position"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application" ADD CONSTRAINT "application_business_area_id_fkey" FOREIGN KEY ("business_area_id") REFERENCES "business_area"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "note" ADD CONSTRAINT "note_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_technology" ADD CONSTRAINT "application_technology_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_technology" ADD CONSTRAINT "application_technology_technology_id_fkey" FOREIGN KEY ("technology_id") REFERENCES "technology"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration" ADD CONSTRAINT "integration_from_application_id_fkey" FOREIGN KEY ("from_application_id") REFERENCES "application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration" ADD CONSTRAINT "integration_from_external_id_fkey" FOREIGN KEY ("from_external_id") REFERENCES "external_system"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration" ADD CONSTRAINT "integration_to_application_id_fkey" FOREIGN KEY ("to_application_id") REFERENCES "application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration" ADD CONSTRAINT "integration_to_external_id_fkey" FOREIGN KEY ("to_external_id") REFERENCES "external_system"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration" ADD CONSTRAINT "integration_owner_team_id_fkey" FOREIGN KEY ("owner_team_id") REFERENCES "team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_link" ADD CONSTRAINT "source_link_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_link" ADD CONSTRAINT "source_link_data_source_id_fkey" FOREIGN KEY ("data_source_id") REFERENCES "data_source"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signal" ADD CONSTRAINT "signal_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signal" ADD CONSTRAINT "signal_data_source_id_fkey" FOREIGN KEY ("data_source_id") REFERENCES "data_source"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signal" ADD CONSTRAINT "signal_source_link_id_fkey" FOREIGN KEY ("source_link_id") REFERENCES "source_link"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity" ADD CONSTRAINT "activity_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "application"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Rules Prisma cannot express ---------------------------------------------

-- An assignment is exactly one person or exactly one open position.
ALTER TABLE "assignment" ADD CONSTRAINT "assignment_one_holder"
  CHECK (num_nonnulls("person_id", "position_id") = 1);

-- An integration hop has exactly one "from" and exactly one "to".
ALTER TABLE "integration" ADD CONSTRAINT "integration_one_from"
  CHECK (num_nonnulls("from_application_id", "from_external_id") = 1);
ALTER TABLE "integration" ADD CONSTRAINT "integration_one_to"
  CHECK (num_nonnulls("to_application_id", "to_external_id") = 1);

-- Tier, when set, is 1, 2 or 3. Knowledge is a 0-100 rating.
ALTER TABLE "application" ADD CONSTRAINT "application_tier_range"
  CHECK ("tier" IS NULL OR "tier" BETWEEN 1 AND 3);
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_knowledge_range"
  CHECK ("knowledge_score" BETWEEN 0 AND 100);
