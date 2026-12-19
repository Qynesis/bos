-- R&D: research projects, what members post in them, the discussion, and the decision at the end.
-- 'RESEARCH' is only added here, not used, so this can run in one transaction.
-- CreateEnum
CREATE TYPE "research_entry_kind" AS ENUM ('DOCUMENT', 'PICTURE', 'VIDEO', 'YOUTUBE', 'REEL', 'DRIVE', 'LINK', 'REMARK', 'MATH');

-- CreateEnum
CREATE TYPE "research_decision" AS ENUM ('GO', 'LATER', 'STOP');

-- AlterEnum
ALTER TYPE "project_kind" ADD VALUE 'RESEARCH';

-- AlterTable
ALTER TABLE "stored_files" ADD COLUMN     "research_entry_id" UUID;

-- CreateTable
CREATE TABLE "research_entries" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "author_id" TEXT NOT NULL,
    "kind" "research_entry_kind" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "formulas" TEXT,
    "url" TEXT,
    "points" INTEGER NOT NULL DEFAULT 2,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "edited_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "research_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "research_comments" (
    "id" UUID NOT NULL,
    "entry_id" UUID NOT NULL,
    "parent_id" UUID,
    "author_id" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "research_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "research_outcomes" (
    "project_id" UUID NOT NULL,
    "decision" "research_decision" NOT NULL,
    "conclusion" TEXT NOT NULL,
    "next_steps" TEXT,
    "finished_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_by_id" TEXT NOT NULL,

    CONSTRAINT "research_outcomes_pkey" PRIMARY KEY ("project_id")
);

-- CreateIndex
CREATE INDEX "research_entries_project_id_created_at_idx" ON "research_entries"("project_id", "created_at");

-- CreateIndex
CREATE INDEX "research_comments_entry_id_created_at_idx" ON "research_comments"("entry_id", "created_at");

-- CreateIndex
CREATE INDEX "stored_files_research_entry_id_idx" ON "stored_files"("research_entry_id");

-- AddForeignKey
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_research_entry_id_fkey" FOREIGN KEY ("research_entry_id") REFERENCES "research_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "research_entries" ADD CONSTRAINT "research_entries_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "research_entries" ADD CONSTRAINT "research_entries_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "research_comments" ADD CONSTRAINT "research_comments_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "research_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "research_comments" ADD CONSTRAINT "research_comments_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "research_comments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "research_comments" ADD CONSTRAINT "research_comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "research_outcomes" ADD CONSTRAINT "research_outcomes_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Work is sized small, medium or large; contribution percentages are counted from it.
ALTER TABLE "research_entries" ADD CONSTRAINT "research_entries_points_check" CHECK ("points" IN (2, 5, 10));
