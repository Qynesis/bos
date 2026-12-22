import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import type { Prisma } from "@/generated/prisma/client";
import { canReadTicket, ticketAbilities } from "./tickets-service";
import { isProjectKind } from "@/modules/projects/schema";
import { ACTIVE_TICKET_STATUSES, TICKET_KINDS, type TicketKind, type TicketStatus } from "./ticket-schema";

export type TicketView = "mine" | "delegated" | "approvals" | "opened" | "all" | "closed";

/** Projects whose tickets the person may browse beyond their own involvement. */
export function browsable(actor: Actor): Prisma.TicketWhereInput {
  if (actor.can("tickets.view_all") || actor.can("projects.view_all") || actor.can("projects.directory.view")) return {};
  return {
    OR: [
      { projectId: { in: [...actor.access.memberProjectIds] } },
      { openedById: actor.userId },
      { responsibleId: actor.userId },
      { assignees: { some: { employee: { userId: actor.userId } } } },
    ],
  };
}

function approvableProjects(actor: Actor): Prisma.TicketWhereInput | null {
  if (actor.can("tickets.approve")) return {};
  const ids = [...actor.access.projects.entries()].filter(([, s]) => s.has("tickets.approve")).map(([id]) => id);
  return ids.length ? { projectId: { in: ids } } : null;
}

export function viewWhere(actor: Actor, view: TicketView): Prisma.TicketWhereInput | null {
  const active = { status: { in: ACTIVE_TICKET_STATUSES } };
  switch (view) {
    case "mine":
      return { ...active, OR: [{ responsibleId: actor.userId }, { assignees: { some: { employee: { userId: actor.userId } } } }] };
    case "delegated":
      // Work I handed to someone else and still follow up on.
      return {
        ...active,
        OR: [{ responsibleId: actor.userId }, { openedById: actor.userId }],
        assignees: { some: { employee: { userId: { not: actor.userId } } } },
      };
    case "approvals": {
      const scope = approvableProjects(actor);
      // Only on projects the person can see: approving company-wide doesn't open every project.
      return scope ? { AND: [scope, browsable(actor), { status: "OPEN" }] } : null;
    }
    case "opened":
      return { openedById: actor.userId };
    case "closed":
      return { AND: [browsable(actor), { status: { in: ["DONE", "REJECTED"] } }] };
    default:
      return { AND: [browsable(actor), active] };
  }
}

export type TicketFilters = {
  projectId?: string;
  /** Client projects, in-house products or team areas. */
  area?: string;
  kind?: string;
  q?: string;
  /** "me", "none" or an employee id */
  who?: string;
  /** A milestone id, or "none" for tickets outside any milestone. */
  ms?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function filterWhere(actor: Actor, f: TicketFilters): Prisma.TicketWhereInput[] {
  const and: Prisma.TicketWhereInput[] = [];
  if (f.projectId && UUID.test(f.projectId)) and.push({ projectId: f.projectId });
  if (isProjectKind(f.area)) and.push({ project: { kind: f.area } });
  if (f.kind && (TICKET_KINDS as readonly string[]).includes(f.kind)) and.push({ kind: f.kind as TicketKind });
  if (f.ms === "none") and.push({ milestoneId: null });
  else if (f.ms && UUID.test(f.ms)) and.push({ milestoneId: f.ms });
  if (f.who === "me") and.push({ assignees: { some: { employee: { userId: actor.userId } } } });
  else if (f.who === "none") and.push({ assignees: { none: {} } });
  else if (f.who && UUID.test(f.who)) and.push({ assignees: { some: { employeeId: f.who } } });
  if (f.q) {
    const n = Number(f.q.replace(/^.*-/, ""));
    and.push({ OR: [{ title: { contains: f.q, mode: "insensitive" } }, ...(Number.isInteger(n) && n > 0 ? [{ number: n }] : [])] });
  }
  return and;
}

export async function listTickets(actor: Actor, f: TicketFilters & { view: TicketView }) {
  const base = viewWhere(actor, f.view);
  if (!base) return [];
  const and: Prisma.TicketWhereInput[] = [base, browsable(actor), ...filterWhere(actor, f)];
  return db.ticket.findMany({
    where: { AND: and },
    orderBy: [{ priority: "asc" }, { updatedAt: "desc" }],
    take: 300,
    select: {
      id: true,
      number: true,
      title: true,
      kind: true,
      status: true,
      priority: true,
      dueOn: true,
      updatedAt: true,
      createdAt: true,
      responsibleId: true,
      project: { select: { id: true, code: true, name: true } },
      milestone: { select: { id: true, title: true } },
      assignees: { select: { employee: { select: { fullName: true } } } },
    },
  });
}
export type TicketRowData = Awaited<ReturnType<typeof listTickets>>[number];

/** The newest reply on each ticket, so whoever delegated the work sees where it stands without opening it. */
export async function latestReplies(ticketIds: string[]) {
  if (!ticketIds.length) return new Map<string, { by: string; body: string; at: Date }>();
  const rows = await db.ticketEvent.findMany({
    where: { ticketId: { in: ticketIds }, type: "comment" },
    orderBy: [{ ticketId: "asc" }, { createdAt: "desc" }],
    distinct: ["ticketId"],
    select: { ticketId: true, actorId: true, body: true, createdAt: true },
  });
  const users = await db.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.actorId))] } }, select: { id: true, name: true } });
  const names = new Map(users.map((u) => [u.id, u.name]));
  return new Map(rows.map((r) => [r.ticketId, { by: names.get(r.actorId) ?? "Someone", body: (r.body ?? "").slice(0, 200), at: r.createdAt }]));
}

export async function ticketViewCounts(actor: Actor) {
  const views: TicketView[] = ["mine", "delegated", "approvals", "all"];
  const out: Partial<Record<TicketView, number>> = {};
  await Promise.all(
    views.map(async (v) => {
      const w = viewWhere(actor, v);
      out[v] = w ? await db.ticket.count({ where: { AND: [w, browsable(actor)] } }) : 0;
    }),
  );
  return out;
}

export async function getTicket(actor: Actor, id: string) {
  const t = await db.ticket.findUnique({
    where: { id },
    include: {
      project: { select: { id: true, code: true, name: true, kind: true, status: true, client: { select: { id: true, name: true } } } },
      assignees: { include: { employee: { select: { id: true, fullName: true, userId: true, designation: { select: { name: true } } } } } },
      events: { orderBy: { createdAt: "asc" } },
      route: { select: { id: true, kind: true, projectId: true, autoApprove: true } },
      milestone: { select: { id: true, title: true, status: true, dueOn: true } },
    },
  });
  if (!t || !canReadTicket(actor, t)) return null;
  const userIds = [t.openedById, t.responsibleId, ...t.events.map((e) => e.actorId)].filter(Boolean) as string[];
  const users = await db.user.findMany({ where: { id: { in: [...new Set(userIds)] } }, select: { id: true, name: true } });
  return { ...t, names: new Map(users.map((u) => [u.id, u.name])), can: ticketAbilities(actor, t) };
}

/** Everyone who can be given work (CEOs included), people on the project first. */
export async function assignablePeople(projectId?: string) {
  const people = await db.employee.findMany({
    where: { status: { not: "EXITED" }, userId: { not: null } },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, designation: { select: { name: true } }, projectMembers: projectId ? { where: { projectId, removedAt: null }, select: { role: { select: { name: true } } } } : { take: 0, select: { role: { select: { name: true } } } } },
  });
  // Project members first.
  return people
    .map((p) => ({ id: p.id, name: p.fullName, detail: p.projectMembers[0]?.role.name ?? p.designation?.name ?? null, member: p.projectMembers.length > 0 }))
    .sort((a, b) => Number(b.member) - Number(a.member) || a.name.localeCompare(b.name));
}

export async function listRoutes(actor: Actor) {
  const routes = await db.ticketRoute.findMany({
    orderBy: [{ projectId: { sort: "asc", nulls: "first" } }, { kind: { sort: "asc", nulls: "first" } }],
    include: { project: { select: { id: true, code: true, name: true } }, assignee: { select: { id: true, fullName: true } } },
  });
  const owners = await db.user.findMany({ where: { id: { in: routes.map((r) => r.ownerUserId) } }, select: { id: true, name: true } });
  const names = new Map(owners.map((o) => [o.id, o.name]));
  return routes.map((r) => ({ ...r, ownerName: names.get(r.ownerUserId) ?? "Unknown", editable: r.projectId ? actor.can("tickets.routing.manage", r.projectId) : actor.can("tickets.routing.manage") }));
}

/** People who may own routed tickets (have an account). Approval rights are re-checked on save. */
export async function routeOwnerOptions() {
  return db.user.findMany({ where: { disabledAt: null, employee: { isNot: null } }, orderBy: { name: "asc" }, select: { id: true, name: true } });
}

// ── Board ──────────────────────────────────────────────────────────────────

export type BoardScope = "mine" | "all" | "opened";
export const DONE_ON_BOARD = 30;

/** Cards for a board: every active ticket in scope plus the most recently finished ones, with what the viewer may do. */
export async function boardTickets(actor: Actor, f: TicketFilters & { scope: BoardScope }) {
  const scope: Prisma.TicketWhereInput =
    f.scope === "mine"
      ? { OR: [{ responsibleId: actor.userId }, { assignees: { some: { employee: { userId: actor.userId } } } }] }
      : f.scope === "opened"
        ? { openedById: actor.userId }
        : {};
  const where = (status: Prisma.TicketWhereInput): Prisma.TicketWhereInput => ({ AND: [browsable(actor), scope, status, ...filterWhere(actor, f)] });
  const select = {
    id: true,
    number: true,
    title: true,
    kind: true,
    status: true,
    priority: true,
    dueOn: true,
    updatedAt: true,
    closedAt: true,
    projectId: true,
    openedById: true,
    responsibleId: true,
    project: { select: { id: true, code: true, name: true } },
    milestone: { select: { id: true, title: true } },
    assignees: { orderBy: { createdAt: "asc" }, select: { employee: { select: { fullName: true, userId: true } } } },
  } satisfies Prisma.TicketSelect;
  const [active, done, doneTotal] = await Promise.all([
    db.ticket.findMany({ where: where({ status: { in: ACTIVE_TICKET_STATUSES } }), orderBy: [{ priority: "asc" }, { dueOn: { sort: "asc", nulls: "last" } }, { updatedAt: "desc" }], take: 500, select }),
    db.ticket.findMany({ where: where({ status: "DONE" }), orderBy: { closedAt: { sort: "desc", nulls: "last" } }, take: DONE_ON_BOARD, select }),
    db.ticket.count({ where: where({ status: "DONE" }) }),
  ]);
  const cards = [...active, ...done].map((t) => ({
    id: t.id,
    ref: `${t.project.code}-${t.number}`,
    title: t.title,
    kind: t.kind as TicketKind,
    status: t.status as TicketStatus,
    priority: t.priority,
    dueOn: t.dueOn ? t.dueOn.toISOString().slice(0, 10) : null,
    project: t.project,
    milestone: t.milestone,
    assignees: t.assignees.map((a) => a.employee.fullName),
    can: ticketAbilities(actor, t),
  }));
  return { cards, doneTotal };
}
export type BoardCard = Awaited<ReturnType<typeof boardTickets>>["cards"][number];

/** People to filter tickets by: the project's team first (when given), then everyone else with an account. */
export async function assigneeFilterOptions(projectId?: string) {
  const people = await db.employee.findMany({
    where: { status: { not: "EXITED" }, userId: { not: null } },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, projectMembers: projectId ? { where: { projectId, removedAt: null }, select: { id: true } } : { take: 0, select: { id: true } } },
  });
  return people.map((p) => ({ id: p.id, name: p.fullName, member: p.projectMembers.length > 0 }));
}
