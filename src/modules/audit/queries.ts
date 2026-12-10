import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import type { Prisma } from "@/generated/prisma/client";
import { dateOnly } from "@/platform/lib/dates";
import { hiddenUserIds, NOT_SUPER_ADMIN } from "@/platform/authz/hidden";

/** Areas of the audit trail, by the entity a row is about. */
export const AUDIT_AREAS = {
  people: { label: "People", entities: ["employee", "department", "designation"] },
  access: { label: "Access and sign-in", entities: ["user", "role"] },
  clients: { label: "Clients", entities: ["client", "intake", "intake_link"] },
  projects: { label: "Projects and milestones", entities: ["project", "milestone"] },
  tickets: { label: "Tickets", entities: ["ticket", "ticket_route"] },
  reports: { label: "Daily reports", entities: ["daily_report"] },
  documents: { label: "Quotations and invoices", entities: ["document", "doc_template", "signatory", "brand_asset"] },
  finance: { label: "Finance", entities: ["ledger_entry", "ledger_category"] },
  messages: { label: "Messages and announcements", entities: ["channel", "message", "announcement"] },
  settings: { label: "Settings", entities: ["company_settings", "sequence"] },
} as const;
export type AuditArea = keyof typeof AUDIT_AREAS;

export const AUDIT_PAGE_SIZE = 50;

export type AuditFilter = { area?: string; person?: string; q?: string; from?: string; to?: string; page?: string; entity?: string; entityId?: string };

/** Leaves out what hidden users did and what was done to their accounts. */
function hide(ids: string[]): Prisma.AuditLogWhereInput {
  if (!ids.length) return {};
  return { NOT: [{ actorId: { in: ids } }, { entity: "user", entityId: { in: ids } }] };
}

function where(f: AuditFilter, hidden: string[]): Prisma.AuditLogWhereInput {
  const area = f.area && f.area in AUDIT_AREAS ? AUDIT_AREAS[f.area as AuditArea] : null;
  const q = f.q?.trim();
  const from = f.from && /^\d{4}-\d{2}-\d{2}$/.test(f.from) ? dateOnly(f.from) : null;
  const to = f.to && /^\d{4}-\d{2}-\d{2}$/.test(f.to) ? new Date(dateOnly(f.to).getTime() + 86400_000) : null;
  return {
    ...hide(hidden),
    ...(area ? { entity: { in: [...area.entities] } } : {}),
    ...(f.entity ? { entity: f.entity } : {}),
    ...(f.entityId ? { entityId: f.entityId } : {}),
    ...(f.person ? { actorId: f.person } : {}),
    ...(from || to ? { createdAt: { ...(from ? { gte: new Date(from.getTime() - 6 * 3600_000) } : {}), ...(to ? { lt: new Date(to.getTime() - 6 * 3600_000) } : {}) } } : {}),
    ...(q ? { OR: [{ summary: { contains: q, mode: "insensitive" } }, { action: { contains: q, mode: "insensitive" } }, { entityId: q }] } : {}),
  };
}

/** Where a row's entity lives in BOS, so the trail can link to it. */
async function entityLinks(rows: { entity: string; entityId: string | null }[]) {
  const ids = (entity: string) => [...new Set(rows.filter((r) => r.entity === entity && r.entityId).map((r) => r.entityId!))];
  const userIds = ids("user");
  const employees = userIds.length ? await db.employee.findMany({ where: { userId: { in: userIds } }, select: { id: true, userId: true } }) : [];
  const empByUser = new Map(employees.map((e) => [e.userId!, e.id]));
  const msIds = ids("milestone");
  const milestones = msIds.length ? await db.projectMilestone.findMany({ where: { id: { in: msIds } }, select: { id: true, projectId: true } }) : [];
  const msProject = new Map(milestones.map((m) => [m.id, m.projectId]));
  return (entity: string, id: string | null): string | null => {
    if (!id) return null;
    switch (entity) {
      case "employee":
        return `/manage/people/${id}`;
      case "user":
        return empByUser.has(id) ? `/manage/people/${empByUser.get(id)}` : null;
      case "client":
        return `/manage/clients/${id}`;
      case "project":
        return `/manage/projects/${id}`;
      case "ticket":
        return `/manage/tickets/${id}`;
      case "milestone":
        return msProject.has(id) ? `/manage/projects/${msProject.get(id)}/milestones/${id}` : null;
      case "announcement":
        return `/manage/announcements/${id}`;
      case "document":
        return `/manage/documents/${id}`;
      case "ledger_entry":
        return `/manage/finance/ledger/${id}`;
      case "role":
        return `/manage/access/roles/${id}`;
      default:
        return null;
    }
  };
}

export async function listAudit(actor: Actor, f: AuditFilter) {
  actor.require("audit.view");
  const w = where(f, await hiddenUserIds(actor));
  const page = Math.max(1, Number(f.page) || 1);
  const [total, rows] = await Promise.all([
    db.auditLog.count({ where: w }),
    db.auditLog.findMany({ where: w, orderBy: { id: "desc" }, skip: (page - 1) * AUDIT_PAGE_SIZE, take: AUDIT_PAGE_SIZE }),
  ]);
  const [names, link] = await Promise.all([actorNames(rows.map((r) => r.actorId)), entityLinks(rows)]);
  return {
    total,
    page,
    pages: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)),
    rows: rows.map((r) => ({
      id: String(r.id),
      at: r.createdAt,
      actorId: r.actorId,
      actorName: r.actorId ? (names.get(r.actorId) ?? "Former user") : "BOS",
      action: r.action,
      entity: r.entity,
      entityId: r.entityId,
      summary: r.summary,
      data: r.data,
      ip: r.ip,
      userAgent: r.userAgent,
      href: link(r.entity, r.entityId),
    })),
  };
}

export type AuditRow = Awaited<ReturnType<typeof listAudit>>["rows"][number];

async function actorNames(ids: (string | null)[]) {
  const unique = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  const users = unique.length ? await db.user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } }) : [];
  return new Map(users.map((u) => [u.id, u.name]));
}

/** Changes made to one person (their employee record and their account), newest first. */
export async function auditForPerson(actor: Actor, employeeId: string, userId: string | null, take = 30) {
  actor.require("audit.view");
  const rows = await db.auditLog.findMany({
    where: { OR: [{ entity: "employee", entityId: employeeId }, ...(userId ? [{ entity: "user", entityId: userId }] : [])], ...hide(await hiddenUserIds(actor)) },
    orderBy: { id: "desc" },
    take,
  });
  const names = await actorNames(rows.map((r) => r.actorId));
  return rows.map((r) => ({ id: String(r.id), at: r.createdAt, actorName: r.actorId ? (names.get(r.actorId) ?? "Former user") : "BOS", action: r.action, summary: r.summary }));
}

/** What one person did recently. */
export async function auditByUser(actor: Actor, userId: string, take = 30) {
  actor.require("audit.view");
  const rows = await db.auditLog.findMany({ where: { actorId: userId, ...hide(await hiddenUserIds(actor)) }, orderBy: { id: "desc" }, take });
  const link = await entityLinks(rows);
  return rows.map((r) => ({ id: String(r.id), at: r.createdAt, action: r.action, summary: r.summary, href: link(r.entity, r.entityId) }));
}

/** People who appear as actors, for the filter. */
export async function auditPeople(actor: Actor) {
  return db.user.findMany({ where: actor.access.isSuperAdmin ? {} : NOT_SUPER_ADMIN, orderBy: { name: "asc" }, select: { id: true, name: true } });
}

/** Rows for CSV export (capped). */
export async function exportAudit(actor: Actor, f: AuditFilter, limit = 20000) {
  actor.require("audit.view");
  const rows = await db.auditLog.findMany({ where: where(f, await hiddenUserIds(actor)), orderBy: { id: "desc" }, take: limit });
  const names = await actorNames(rows.map((r) => r.actorId));
  return rows.map((r) => ({ ...r, id: String(r.id), actorName: r.actorId ? (names.get(r.actorId) ?? "Former user") : "BOS" }));
}
