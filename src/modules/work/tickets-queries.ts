import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import type { Prisma } from "@/generated/prisma/client";
import { canReadTicket, ticketAbilities } from "./tickets-service";
import { ACTIVE_TICKET_STATUSES, TICKET_KINDS, type TicketKind } from "./ticket-schema";

export type TicketView = "mine" | "approvals" | "opened" | "all" | "closed";

/** Projects whose tickets the person may browse beyond their own involvement. */
function browsable(actor: Actor): Prisma.TicketWhereInput {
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
    case "approvals": {
      const scope = approvableProjects(actor);
      return scope ? { AND: [scope, { status: "OPEN" }] } : null;
    }
    case "opened":
      return { openedById: actor.userId };
    case "closed":
      return { AND: [browsable(actor), { status: { in: ["DONE", "REJECTED"] } }] };
    default:
      return { AND: [browsable(actor), active] };
  }
}

export async function listTickets(actor: Actor, f: { view: TicketView; projectId?: string; kind?: string; q?: string }) {
  const base = viewWhere(actor, f.view);
  if (!base) return [];
  const and: Prisma.TicketWhereInput[] = [base, browsable(actor)];
  if (f.projectId) and.push({ projectId: f.projectId });
  if (f.kind && (TICKET_KINDS as readonly string[]).includes(f.kind)) and.push({ kind: f.kind as TicketKind });
  if (f.q) {
    const n = Number(f.q.replace(/^.*-/, ""));
    and.push({ OR: [{ title: { contains: f.q, mode: "insensitive" } }, ...(Number.isInteger(n) && n > 0 ? [{ number: n }] : [])] });
  }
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
      assignees: { select: { employee: { select: { fullName: true } } } },
    },
  });
}
export type TicketRowData = Awaited<ReturnType<typeof listTickets>>[number];

export async function ticketViewCounts(actor: Actor) {
  const views: TicketView[] = ["mine", "approvals", "all"];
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
      project: { select: { id: true, code: true, name: true, status: true, client: { select: { id: true, name: true } } } },
      assignees: { include: { employee: { select: { id: true, fullName: true, userId: true, designation: { select: { name: true } } } } } },
      events: { orderBy: { createdAt: "asc" } },
      route: { select: { id: true, kind: true, projectId: true, autoApprove: true } },
    },
  });
  if (!t || !canReadTicket(actor, t)) return null;
  const userIds = [t.openedById, t.responsibleId, ...t.events.map((e) => e.actorId)].filter(Boolean) as string[];
  const users = await db.user.findMany({ where: { id: { in: [...new Set(userIds)] } }, select: { id: true, name: true } });
  return { ...t, names: new Map(users.map((u) => [u.id, u.name])), can: ticketAbilities(actor, t) };
}

export async function assignablePeople(projectId: string) {
  const people = await db.employee.findMany({
    where: { status: { not: "EXITED" }, userId: { not: null } },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, designation: { select: { name: true } }, projectMembers: { where: { projectId, removedAt: null }, select: { role: { select: { name: true } } } } },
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
