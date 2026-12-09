-- CreateEnum
CREATE TYPE "milestone_status" AS ENUM ('PLANNED', 'IN_PROGRESS', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "milestone_kind" AS ENUM ('INTERNAL', 'CLIENT');

-- CreateEnum
CREATE TYPE "announcement_audience" AS ENUM ('EVERYONE', 'DEPARTMENT', 'PROJECT');

-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "dedupe_key" TEXT,
ADD COLUMN     "notice" JSONB;

-- AlterTable
ALTER TABLE "project_milestones" ADD COLUMN     "at_risk" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "cancelled_at" TIMESTAMP(3),
ADD COLUMN     "closing_note" TEXT,
ADD COLUMN     "created_by_id" TEXT,
ADD COLUMN     "due_soon_sent_for" DATE,
ADD COLUMN     "goal" TEXT,
ADD COLUMN     "kind" "milestone_kind" NOT NULL DEFAULT 'INTERNAL',
ADD COLUMN     "original_due_on" DATE,
ADD COLUMN     "overdue_sent_for" DATE,
ADD COLUMN     "owner_id" UUID,
ADD COLUMN     "risk_note" TEXT,
ADD COLUMN     "slip_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "start_on" DATE,
ADD COLUMN     "started_at" TIMESTAMP(3),
ADD COLUMN     "status" "milestone_status" NOT NULL DEFAULT 'PLANNED',
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "project_requirements" ADD COLUMN     "milestone_id" UUID;

-- AlterTable
ALTER TABLE "tickets" ADD COLUMN     "milestone_id" UUID;

-- CreateTable
CREATE TABLE "milestone_checks" (
    "id" UUID NOT NULL,
    "milestone_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "done_at" TIMESTAMP(3),
    "done_by_id" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "milestone_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcements" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "audience" "announcement_audience" NOT NULL DEFAULT 'EVERYONE',
    "department_id" UUID,
    "project_id" UUID,
    "pinned_until" DATE,
    "require_ack" BOOLEAN NOT NULL DEFAULT false,
    "author_id" TEXT NOT NULL,
    "withdrawn_at" TIMESTAMP(3),
    "withdrawn_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcement_reads" (
    "announcement_id" UUID NOT NULL,
    "user_id" TEXT NOT NULL,
    "seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ack_at" TIMESTAMP(3),

    CONSTRAINT "announcement_reads_pkey" PRIMARY KEY ("announcement_id","user_id")
);

-- CreateIndex
CREATE INDEX "milestone_checks_milestone_id_idx" ON "milestone_checks"("milestone_id");

-- CreateIndex
CREATE INDEX "announcements_created_at_idx" ON "announcements"("created_at");

-- CreateIndex
CREATE INDEX "announcement_reads_user_id_idx" ON "announcement_reads"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "messages_dedupe_key_key" ON "messages"("dedupe_key");

-- CreateIndex
CREATE INDEX "project_milestones_status_due_on_idx" ON "project_milestones"("status", "due_on");

-- CreateIndex
CREATE INDEX "project_requirements_milestone_id_idx" ON "project_requirements"("milestone_id");

-- CreateIndex
CREATE INDEX "tickets_milestone_id_idx" ON "tickets"("milestone_id");

-- AddForeignKey
ALTER TABLE "project_milestones" ADD CONSTRAINT "project_milestones_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestone_checks" ADD CONSTRAINT "milestone_checks_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "project_milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_requirements" ADD CONSTRAINT "project_requirements_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "project_milestones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "project_milestones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_reads" ADD CONSTRAINT "announcement_reads_announcement_id_fkey" FOREIGN KEY ("announcement_id") REFERENCES "announcements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_reads" ADD CONSTRAINT "announcement_reads_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Existing checklist milestones: reached ones are done; the first due date is the original one.
UPDATE "project_milestones" SET "status" = 'DONE' WHERE "done_at" IS NOT NULL;
UPDATE "project_milestones" SET "original_due_on" = "due_on" WHERE "due_on" IS NOT NULL;

-- A ticket or requirement can only count towards a milestone of its own project.
CREATE OR REPLACE FUNCTION bos_milestone_same_project() RETURNS trigger AS $$
BEGIN
  IF NEW.milestone_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM project_milestones m WHERE m.id = NEW.milestone_id AND m.project_id = NEW.project_id
  ) THEN
    RAISE EXCEPTION 'milestone % belongs to another project', NEW.milestone_id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER tickets_milestone_same_project BEFORE INSERT OR UPDATE OF milestone_id, project_id ON "tickets"
  FOR EACH ROW EXECUTE FUNCTION bos_milestone_same_project();
CREATE TRIGGER requirements_milestone_same_project BEFORE INSERT OR UPDATE OF milestone_id, project_id ON "project_requirements"
  FOR EACH ROW EXECUTE FUNCTION bos_milestone_same_project();
