import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import type { Prisma } from "@/generated/prisma/client";
import { PROJECT_STATUSES, type ProjectKind, type ProjectStatus } from "./schema";

/** Directory rule (PM note): every signed-in staff member sees the directory; otherwise only own projects. */
export function projectVisibility(actor: Actor): Prisma.ProjectWhereInput {
  if (actor.can("projects.directory.view") || actor.can("projects.view_all")) return {};
  return { id: { in: [...actor.access.memberProjectIds] } };
}

export function canOpenProject(actor: Actor, projectId: string): boolean {
  return actor.can("projects.directory.view") || actor.can("projects.view_all") || actor.access.memberProjectIds.has(projectId);
}

const OPEN_TICKET: Prisma.TicketWhereInput = { status: { in: ["OPEN", "APPROVED", "IN_PROGRESS", "IN_REVIEW"] } };

export type ProjectListFilter = { q?: string; status?: string; scope?: "all" | "mine" | "due"; clientId?: string; kind?: ProjectKind };

export async function listProjects(actor: Actor, f: ProjectListFilter = {}) {
  const where: Prisma.ProjectWhereInput = { AND: [projectVisibility(actor)] };
  const and = where.AND as Prisma.ProjectWhereInput[];
  if (f.q) and.push({ OR: [{ name: { contains: f.q, mode: "insensitive" } }, { code: { contains: f.q, mode: "insensitive" } }, { client: { name: { contains: f.q, mode: "insensitive" } } }] });
  if (f.status === "open") and.push({ status: { in: ["LEAD", "QUOTED", "ACTIVE", "ON_HOLD"] } });
  else if (f.status && (PROJECT_STATUSES as readonly string[]).includes(f.status)) and.push({ status: f.status as ProjectStatus });
  if (f.scope === "mine") and.push({ id: { in: [...actor.access.memberProjectIds] } });
  if (f.clientId) and.push({ clientId: f.clientId });
  if (f.kind) and.push({ kind: f.kind });
  return db.project.findMany({
    where,
    orderBy: [{ status: "asc" }, { internalDeliveryOn: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
    take: 500,
    select: {
      id: true,
      code: true,
      name: true,
      kind: true,
      status: true,
      priority: true,
      clientDeliveryOn: true,
      internalDeliveryOn: true,
      driveUrl: true,
      updatedAt: true,
      client: { select: { id: true, name: true } },
      members: { where: { removedAt: null }, select: { employee: { select: { id: true, fullName: true } }, role: { select: { key: true, name: true } } } },
      _count: { select: { tickets: { where: OPEN_TICKET }, requirements: true } },
      requirements: { where: { done: true }, select: { id: true } },
    },
  });
}

export type ProjectListRow = Awaited<ReturnType<typeof listProjects>>[number];

export async function projectStatusCounts(actor: Actor, kind?: ProjectKind) {
  const g = await db.project.groupBy({ by: ["status"], where: { AND: [projectVisibility(actor), kind ? { kind } : {}] }, _count: true });
  return Object.fromEntries(g.map((x) => [x.status, x._count])) as Partial<Record<ProjectStatus, number>>;
}

/** Project detail for anyone who can open it. Money is only included with projects.financials.view, client contacts with clients.view. */
export async function getProject(actor: Actor, id: string) {
  if (!canOpenProject(actor, id)) return null;
  const p = await db.project.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, code: true, name: true, phone: true, email: true, whatsapp: true, kind: true } },
      intake: { select: { id: true, title: true, createdAt: true, via: true } },
      requirements: { orderBy: { sortOrder: "asc" } },
      milestones: { orderBy: [{ sortOrder: "asc" }] },
      members: {
        where: { removedAt: null },
        orderBy: { createdAt: "asc" },
        include: {
          employee: { select: { id: true, fullName: true, workEmail: true, phone: true, userId: true, designation: { select: { name: true } } } },
          role: { select: { id: true, key: true, name: true } },
        },
      },
      channel: { select: { id: true } },
      _count: { select: { tickets: { where: OPEN_TICKET }, researchEntries: { where: { deletedAt: null } } } },
    },
  });
  if (!p) return null;
  const money = actor.can("projects.financials.view", id);
  // Members who can't see clients get the client's name only: no contact details or requirements.
  const clients = actor.can("clients.view");
  const client = p.client && !clients ? { ...p.client, phone: null, email: null, whatsapp: null } : p.client;
  return { ...p, client, intake: clients ? p.intake : null, contractMinor: money ? p.contractMinor : null, canSeeMoney: money, canSeeClient: clients };
}
export type ProjectDetail = NonNullable<Awaited<ReturnType<typeof getProject>>>;

/** The project's own changes and its milestones' changes, newest first. */
export async function projectActivity(id: string, take = 30) {
  const ms = await db.projectMilestone.findMany({ where: { projectId: id }, select: { id: true } });
  return db.auditLog.findMany({
    where: { OR: [{ entity: "project", entityId: id }, ...(ms.length ? [{ entity: "milestone", entityId: { in: ms.map((m) => m.id) } }] : [])] },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, actorId: true, summary: true, action: true, createdAt: true },
  });
}

export async function projectOptions(actor: Actor) {
  return db.project.findMany({
    where: { AND: [projectVisibility(actor), { status: { notIn: ["CANCELLED", "CLOSED"] } }] },
    orderBy: [{ kind: "asc" }, { name: "asc" }],
    select: { id: true, code: true, name: true, kind: true },
  });
}

export async function employeeOptions() {
  return db.employee.findMany({
    where: { status: { not: "EXITED" } },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, payBasis: true, userId: true, designation: { select: { name: true } } },
  });
}

export async function projectRoleOptions() {
  return db.role.findMany({ where: { scope: "PROJECT" }, orderBy: { sortOrder: "asc" }, select: { id: true, key: true, name: true, description: true } });
}

/** Names for audit/activity rows (actorId → name). */
export async function userNames(ids: (string | null)[]) {
  const uniq = [...new Set(ids.filter(Boolean) as string[])];
  if (!uniq.length) return new Map<string, string>();
  const users = await db.user.findMany({ where: { id: { in: uniq } }, select: { id: true, name: true } });
  return new Map(users.map((u) => [u.id, u.name]));
}
