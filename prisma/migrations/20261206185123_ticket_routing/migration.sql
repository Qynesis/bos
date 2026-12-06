-- AlterEnum
ALTER TYPE "ticket_kind" ADD VALUE 'SUPPORT';

-- AlterTable
ALTER TABLE "stored_files" ADD COLUMN     "project_id" UUID,
ADD COLUMN     "ticket_id" UUID;

-- AlterTable
ALTER TABLE "tickets" ADD COLUMN     "first_response_at" TIMESTAMP(3),
ADD COLUMN     "route_id" UUID;

-- CreateTable
CREATE TABLE "ticket_routes" (
    "id" UUID NOT NULL,
    "project_id" UUID,
    "kind" "ticket_kind",
    "owner_user_id" TEXT NOT NULL,
    "assignee_id" UUID,
    "auto_approve" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ticket_routes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ticket_routes_project_id_kind_idx" ON "ticket_routes"("project_id", "kind");

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "ticket_routes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_routes" ADD CONSTRAINT "ticket_routes_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_routes" ADD CONSTRAINT "ticket_routes_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
