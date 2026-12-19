-- In-house products and team areas (marketing, sales…) next to client projects. Existing projects stay CLIENT.
CREATE TYPE "project_kind" AS ENUM ('CLIENT', 'INTERNAL', 'TEAM');

ALTER TABLE "projects" ADD COLUMN "kind" "project_kind" NOT NULL DEFAULT 'CLIENT';
ALTER TABLE "projects" ALTER COLUMN "client_id" DROP NOT NULL;

-- A client project has a client; other work has none.
ALTER TABLE "projects" ADD CONSTRAINT "projects_client_matches_kind" CHECK (("kind" = 'CLIENT') = ("client_id" IS NOT NULL));

CREATE INDEX "projects_kind_idx" ON "projects"("kind");
