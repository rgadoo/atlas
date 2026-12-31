-- Who is working on which day, from a holiday or weekend sheet. Only yes or no, never the reason.
-- Only adds; nothing already stored changes.
CREATE TABLE "work_day" (
  "person_id" UUID NOT NULL,
  "day" DATE NOT NULL,
  "working" BOOLEAN NOT NULL,
  CONSTRAINT "work_day_pkey" PRIMARY KEY ("person_id", "day"),
  CONSTRAINT "work_day_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "person"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "work_day_day_idx" ON "work_day"("day");
