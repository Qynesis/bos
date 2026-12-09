import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { toISODate, todayISO } from "@/platform/lib/dates";
import { canOpenProject, userNames } from "@/modules/projects/queries";
import { ticketAbilities } from "@/modules/work/tickets-service";
import { ACTIVE_TICKET_STATUSES, type TicketKind, type TicketStatus } from "@/modules/work/ticket-schema";
import { milestoneAbilities } from "./service";
import { isClosedMilestone, milestoneHealth, milestoneProgress, type MilestoneKind, type MilestoneStatus } from "./schema";

const ACTIVE = ACTIVE_TICKET_STATUSES as string[];

/** Every milestone of a project with its progress, in due order (undated last). */
export async function projectMilestones(projectId: string) {
  const [rows, counts] = await Promise.all([
    db.projectMilestone.findMany({
      where: { projectId },
      orderBy: [{ dueOn: { sort: "asc", nulls: "last" } }, { sortOrder: "asc" }],
      include: {
        owner: { select: { id: true, fullName: true } },
        checks: { select: { done: true } },
        requirements: { select: { done: true } },
      },
    }),
    db.ticket.groupBy({ by: ["milestoneId", "status"], where: { projectId, milestoneId: { not: null } }, _count: true }),
  ]);
  const today = todayISO();
  return rows.map((m) => {
    const mine = counts.filter((c) => c.milestoneId === m.id);
    const ticketsOpen = mine.filter((c) => ACTIVE.includes(c.status)).reduce((s, c) => s + c._count, 0);
    const ticketsDone = mine.filter((c) => c.status === "DONE").reduce((s, c) => s + c._count, 0);
    const checksDone = m.checks.filter((c) => c.done).length;
    const dueOn = toISODate(m.dueOn);
    const status = m.status as MilestoneStatus;
    return {
      id: m.id,
      title: m.title,
      goal: m.goal,
      kind: m.kind as MilestoneKind,
      status,
      owner: m.owner ? { id: m.owner.id, name: m.owner.fullName } : null,
      startOn: toISODate(m.startOn),
      dueOn,
      originalDueOn: toISODate(m.originalDueOn),
      slipCount: m.slipCount,
      atRisk: m.atRisk,
      riskNote: m.riskNote,
      doneAt: m.doneAt?.toISOString() ?? null,
      cancelledAt: m.cancelledAt?.toISOString() ?? null,
      ticketsOpen,
      ticketsDone,
      checksDone,
      checksTotal: m.checks.length,
      reqDone: m.requirements.filter((r) => r.done).length,
      reqTotal: m.requirements.length,
      health: milestoneHealth({ status, atRisk: m.atRisk, dueOn }, today),
      progress: milestoneProgress({ ticketsDone, ticketsOpen, checksDone, checksTotal: m.checks.length }),
    };
  });
}
export type MilestoneCard = Awaited<ReturnType<typeof projectMilestones>>[number];

/** Open milestones of a project, for pickers (ticket forms, "move open tickets to"). */
export async function milestoneOptions(projectId: string) {
  const rows = await db.projectMilestone.findMany({
    where: { projectId, status: { in: ["PLANNED", "IN_PROGRESS"] } },
    orderBy: [{ dueOn: { sort: "asc", nulls: "last" } }, { sortOrder: "asc" }],
    select: { id: true, title: true, dueOn: true },
  });
  return rows.map((m) => ({ id: m.id, title: m.title, dueOn: toISODate(m.dueOn) }));
}
export type MilestoneOption = Awaited<ReturnType<typeof milestoneOptions>>[number];

/** Open tickets of the project that aren't in this milestone yet, for "Add tickets". */
export async function ticketsForScope(projectId: string, milestoneId: string) {
  const rows = await db.ticket.findMany({
    where: { projectId, status: { in: ACTIVE_TICKET_STATUSES }, OR: [{ milestoneId: null }, { milestoneId: { not: milestoneId }, milestone: { status: { in: ["PLANNED", "IN_PROGRESS"] } } }] },
    orderBy: [{ milestoneId: { sort: "asc", nulls: "first" } }, { number: "asc" }],
    take: 300,
    select: { id: true, number: true, title: true, status: true, milestone: { select: { title: true } } },
  });
  return rows.map((t) => ({ id: t.id, number: t.number, title: t.title, status: t.status as TicketStatus, milestone: t.milestone?.title ?? null }));
}

/** A milestone for its page: scope, checklist, history and what the viewer may do. */
export async function getMilestone(actor: Actor, id: string) {
  const m = await db.projectMilestone.findUnique({
    where: { id },
    include: {
      project: { select: { id: true, code: true, name: true, status: true, channel: { select: { id: true } } } },
      owner: { select: { id: true, fullName: true, userId: true, designation: { select: { name: true } } } },
      checks: { orderBy: { sortOrder: "asc" } },
      requirements: { orderBy: { sortOrder: "asc" }, select: { id: true, title: true, done: true } },
      tickets: {
        orderBy: [{ priority: "asc" }, { number: "asc" }],
        select: {
          id: true,
          number: true,
          title: true,
          kind: true,
          status: true,
          priority: true,
          dueOn: true,
          projectId: true,
          openedById: true,
          responsibleId: true,
          assignees: { select: { employee: { select: { fullName: true, userId: true } } } },
        },
      },
    },
  });
  if (!m || !canOpenProject(actor, m.projectId)) return null;
  const history = await db.auditLog.findMany({
    where: { entity: "milestone", entityId: id },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, actorId: true, action: true, summary: true, data: true, createdAt: true },
  });
  const names = await userNames([...history.map((h) => h.actorId), ...m.checks.map((c) => c.doneById)]);
  const status = m.status as MilestoneStatus;
  const dueOn = toISODate(m.dueOn);
  const today = todayISO();
  const tickets = m.tickets.map((t) => ({
    id: t.id,
    ref: `${m.project.code}-${t.number}`,
    title: t.title,
    kind: t.kind as TicketKind,
    status: t.status as TicketStatus,
    priority: t.priority,
    dueOn: toISODate(t.dueOn),
    assignees: t.assignees.map((a) => a.employee.fullName),
    canEdit: ticketAbilities(actor, { ...t, status: t.status as TicketStatus }).edit,
  }));
  const ticketsOpen = tickets.filter((t) => ACTIVE.includes(t.status)).length;
  const ticketsDone = tickets.filter((t) => t.status === "DONE").length;
  const checksDone = m.checks.filter((c) => c.done).length;
  return {
    id: m.id,
    title: m.title,
    goal: m.goal,
    kind: m.kind as MilestoneKind,
    status,
    project: { id: m.project.id, code: m.project.code, name: m.project.name, status: m.project.status, channelId: m.project.channel?.id ?? null },
    owner: m.owner ? { id: m.owner.id, name: m.owner.fullName, designation: m.owner.designation?.name ?? null } : null,
    startOn: toISODate(m.startOn),
    dueOn,
    originalDueOn: toISODate(m.originalDueOn),
    slipCount: m.slipCount,
    atRisk: m.atRisk,
    riskNote: m.riskNote,
    startedAt: m.startedAt?.toISOString() ?? null,
    doneAt: m.doneAt?.toISOString() ?? null,
    cancelledAt: m.cancelledAt?.toISOString() ?? null,
    closingNote: m.closingNote,
    createdAt: m.createdAt.toISOString(),
    checks: m.checks.map((c) => ({ id: c.id, title: c.title, done: c.done, doneBy: c.doneById ? (names.get(c.doneById) ?? null) : null, doneAt: c.doneAt?.toISOString() ?? null })),
    requirements: m.requirements,
    tickets,
    history: history.map((h) => ({ id: String(h.id), action: h.action, summary: h.summary ?? "", actor: h.actorId ? (names.get(h.actorId) ?? "Someone") : "BOS", at: h.createdAt.toISOString(), data: h.data as Record<string, unknown> | null })),
    health: milestoneHealth({ status, atRisk: m.atRisk, dueOn }, today),
    progress: milestoneProgress({ ticketsDone, ticketsOpen, checksDone, checksTotal: m.checks.length }),
    ticketsOpen,
    closed: isClosedMilestone(status),
    can: milestoneAbilities(actor, { id: m.id, projectId: m.projectId, status, owner: m.owner }),
  };
}
export type MilestoneDetail = NonNullable<Awaited<ReturnType<typeof getMilestone>>>;

/** Project requirements with the milestone each counts towards (for linking them from the milestone page). */
export async function requirementsForScope(projectId: string) {
  const rows = await db.projectRequirement.findMany({
    where: { projectId },
    orderBy: { sortOrder: "asc" },
    select: { id: true, title: true, done: true, milestoneId: true, milestone: { select: { title: true, status: true } } },
  });
  return rows.map((r) => ({ id: r.id, title: r.title, done: r.done, milestoneId: r.milestoneId, other: r.milestone?.title ?? null, otherClosed: r.milestone ? isClosedMilestone(r.milestone.status as MilestoneStatus) : false }));
}

/** People who can own a milestone: the project's team first, then everyone active. */
export async function ownerOptions(projectId: string) {
  const people = await db.employee.findMany({
    where: { status: { not: "EXITED" } },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, projectMembers: { where: { projectId, removedAt: null }, select: { role: { select: { name: true } } } } },
  });
  return people
    .map((p) => ({ id: p.id, name: p.fullName, role: p.projectMembers[0]?.role.name ?? null }))
    .sort((a, b) => Number(Boolean(b.role)) - Number(Boolean(a.role)) || a.name.localeCompare(b.name));
}

/** Every milestone of a project (closed ones too), for the ticket filter. */
export async function milestoneFilterOptions(projectId: string) {
  const rows = await db.projectMilestone.findMany({ where: { projectId }, orderBy: [{ dueOn: { sort: "asc", nulls: "last" } }, { sortOrder: "asc" }], select: { id: true, title: true, status: true } });
  return rows.map((m) => ({ id: m.id, title: m.title, open: !isClosedMilestone(m.status as MilestoneStatus) }));
}

/** Open tickets of a project that don't count towards any milestone. */
export async function unplannedTicketCount(projectId: string) {
  return db.ticket.count({ where: { projectId, milestoneId: null, status: { in: ACTIVE_TICKET_STATUSES } } });
}
