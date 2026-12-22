-- Clients, money and every project are for the CEO and the super admin only. Other roles keep working on the
-- projects they are assigned to; the CEO can grant any of these again under Access (per role or per person).
-- Per-person grants are left alone: someone gave those on purpose.
WITH "ceo_only"("key") AS (VALUES
    ('projects.directory.view'),
    ('projects.view_all'),
    ('projects.create'),
    ('projects.financials.view'),
    ('tickets.view_all'),
    ('clients.view'),
    ('clients.create'),
    ('clients.update'),
    ('clients.internal.view'),
    ('intake.link.create'),
    ('intake.review'),
    ('documents.view'),
    ('documents.quote.create'),
    ('documents.invoice.create'),
    ('documents.issue'),
    ('documents.void'),
    ('documents.template.manage'),
    ('documents.signature.use_others'),
    ('finance.view'),
    ('finance.entry.create'),
    ('finance.entry.correct'),
    ('finance.budget.manage'),
    ('finance.categories.manage'),
    ('employees.compensation.view'),
    ('employees.compensation.manage'),
    ('audit.view')
), "removed" AS (
  DELETE FROM "role_permissions" rp
  USING "roles" r, "ceo_only" c
  WHERE rp."role_id" = r."id" AND r."key" NOT IN ('superadmin', 'ceo') AND rp."permission_key" = c."key"
  RETURNING r."id" AS "role_id", r."name" AS "role_name", rp."permission_key"
)
INSERT INTO "audit_logs" ("actor_id", "action", "entity", "entity_id", "summary", "data")
SELECT NULL, 'access.role.update', 'role', "role_id", 'Clients, money and all projects made CEO-only: removed ' || count(*) || ' from ' || "role_name",
       jsonb_build_object('added', '[]'::jsonb, 'removed', jsonb_agg("permission_key" ORDER BY "permission_key"))
FROM "removed"
GROUP BY "role_id", "role_name";
