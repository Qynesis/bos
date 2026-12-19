import "server-only";
import { db, type Tx } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { audit } from "@/platform/audit";
import { dispatchSoon, emit } from "@/platform/events/outbox";
import { AppError, ForbiddenError, NotFoundError } from "@/platform/errors";
import { dateOnly } from "@/platform/lib/dates";
import { loadAccess } from "@/platform/auth/actor";
import { hasPermission } from "@/platform/authz/engine";
import type { Prisma } from "@/generated/prisma/client";
import {
  boardMove,
  commentInput,
  quickTicketInput,
  routeInput,
  ticketEditInput,
  ticketInput,
  ticketKindLabel,
  ticketStatusLabel,
  type BoardOp,
  type TicketInput,
  type TicketKind,
  type TicketStatus,
} from "./ticket-schema";

// ── Routing ────────────────────────────────────────────────────────────────

/** Most specific active rule: project+kind → project → company+kind → company. */
export async function resolveRoute(tx: Tx | typeof db, projectId: string, kind: TicketKind) {
  const rules = await tx.ticketRoute.findMany({
    where: { active: true, OR: [{ projectId }, { projectId: null }], AND: [{ OR: [{ kind }, { kind: null }] }] },
  });
  const score = (r: (typeof rules)[number]) => (r.projectId ? 2 : 0) + (r.kind ? 1 : 0);
  return rules.sort((a, b) => score(b) - score(a))[0] ?? null;
}

function canManageRoutes(actor: Actor, projectId: string | null) {
  return projectId ? actor.can("tickets.routing.manage", projectId) : actor.can("tickets.routing.manage");
}

async function validateRouteTargets(ownerUserId: string, assigneeId: string | null, projectId: string | null) {
  const owner = await db.user.findUnique({ where: { id: ownerUserId }, select: { id: true, name: true, disabledAt: true } });
  if (!owner || owner.disabledAt) throw new AppError("Choose an active person.", "INVALID", { ownerUserId: "Choose an active person." });
  const access = await loadAccess(owner.id);
  if (!hasPermission(access, "tickets.approve", projectId))
    throw new AppError(`${owner.name} can't approve tickets${projectId ? " on this project" : " company-wide"}. Give them a role that can, or choose someone else.`, "INVALID", {
      ownerUserId: "This person can't approve tickets here.",
    });
  if (assigneeId) {
    const e = await db.employee.findUnique({ where: { id: assigneeId }, select: { status: true, userId: true } });
    if (!e || e.status === "EXITED" || !e.userId) throw new AppError("The person to assign needs an active account.", "INVALID", { assigneeId: "Needs an active account." });
  }
  return owner;
}

export async function saveRoute(actor: Actor, id: string | null, raw: Record<string, unknown>) {
  const input = routeInput.parse({ ...raw, autoApprove: raw.autoApprove === "on" || raw.autoApprove === true });
  if (!canManageRoutes(actor, input.projectId)) throw new ForbiddenError();
  const owner = await validateRouteTargets(input.ownerUserId, input.assigneeId, input.projectId);
  const clash = await db.ticketRoute.findFirst({ where: { active: true, projectId: input.projectId, kind: input.kind, ...(id ? { id: { not: id } } : {}) } });
  if (clash) throw new AppError("A rule for this project and kind already exists. Edit that rule instead.", "CONFLICT");
  const data = { projectId: input.projectId, kind: input.kind, ownerUserId: input.ownerUserId, assigneeId: input.assigneeId, autoApprove: input.autoApprove, note: input.note ?? null };
  return db.$transaction(async (tx) => {
    const r = id ? await tx.ticketRoute.update({ where: { id }, data }) : await tx.ticketRoute.create({ data: { ...data, createdById: actor.userId } });
    await audit(tx, actor.userId, {
      action: id ? "ticket.route.update" : "ticket.route.create",
      entity: "ticket_route",
      entityId: r.id,
      summary: `${input.kind ? ticketKindLabel[input.kind] : "All"} tickets${input.projectId ? " on a project" : " company-wide"} → ${owner.name}${input.autoApprove ? " (auto-approved)" : ""}`,
      data: data as Prisma.InputJsonValue,
    });
    return r;
  });
}

export async function setRouteActive(actor: Actor, id: string, active: boolean) {
  const r = await db.ticketRoute.findUnique({ where: { id } });
  if (!r) throw new NotFoundError("Rule");
  if (!canManageRoutes(actor, r.projectId)) throw new ForbiddenError();
  await db.$transaction(async (tx) => {
    await tx.ticketRoute.update({ where: { id }, data: { active } });
    await audit(tx, actor.userId, { action: active ? "ticket.route.enable" : "ticket.route.disable", entity: "ticket_route", entityId: id, summary: `${active ? "Turned on" : "Turned off"} a ticket routing rule` });
  });
}

// ── Access helpers ─────────────────────────────────────────────────────────

type TicketRow = { id: string; projectId: string; openedById: string; responsibleId: string | null; status: TicketStatus; assignees: { employee: { userId: string | null } }[] };

export function involvement(actor: Actor, t: TicketRow) {
  const assignee = t.assignees.some((a) => a.employee.userId === actor.userId);
  return { opener: t.openedById === actor.userId, responsible: t.responsibleId === actor.userId, assignee };
}

export function canReadTicket(actor: Actor, t: TicketRow) {
  const i = involvement(actor, t);
  return (
    i.opener ||
    i.responsible ||
    i.assignee ||
    actor.can("tickets.view_all") ||
    actor.can("projects.view_all") ||
    actor.can("projects.directory.view") ||
    actor.access.memberProjectIds.has(t.projectId)
  );
}

export function ticketAbilities(actor: Actor, t: TicketRow) {
  const i = involvement(actor, t);
  const any = actor.can("tickets.update_any", t.projectId);
  const approve = actor.can("tickets.approve", t.projectId);
  const assign = actor.can("tickets.assign", t.projectId) || i.responsible;
  const lead = any || i.responsible;
  const open = t.status === "OPEN";
  const closed = t.status === "DONE" || t.status === "REJECTED";
  return {
    approve: open && approve,
    reject: open && approve,
    assign: !open && !closed && assign,
    start: !open && !closed && t.status !== "IN_PROGRESS" && (i.assignee || lead),
    review: t.status === "IN_PROGRESS" && (i.assignee || lead),
    done: !open && !closed && lead,
    reopen: t.status === "DONE" && (lead || i.opener),
    edit: (open && i.opener) || lead,
    comment: i.opener || i.responsible || i.assignee || any || actor.can("tickets.create", t.projectId) || actor.can("tickets.view_all"),
  };
}

async function loadTicket(id: string) {
  const t = await db.ticket.findUnique({ where: { id }, include: { assignees: { include: { employee: { select: { id: true, userId: true, fullName: true } } } }, project: { select: { code: true } } } });
  if (!t) throw new NotFoundError("Ticket");
  return t;
}

async function event(tx: Tx, ticketId: string, actorId: string, type: string, body?: string | null, data?: Prisma.InputJsonValue) {
  return tx.ticketEvent.create({ data: { ticketId, actorId, type, body: body ?? null, data } });
}

/** The first action by someone other than the opener counts as the first response (support analytics). */
async function markResponded(tx: Tx, t: { id: string; openedById: string; firstResponseAt: Date | null }, actorId: string) {
  if (!t.firstResponseAt && t.openedById !== actorId) await tx.ticket.update({ where: { id: t.id }, data: { firstResponseAt: new Date() } });
}

// ── Use cases ──────────────────────────────────────────────────────────────

export async function openTicket(actor: Actor, raw: TicketInput) {
  const input = ticketInput.parse(raw);
  actor.require("tickets.create", input.projectId);
  // Choosing people now means approving it yourself, so it takes the same rights as approving and assigning later.
  const assignees = [...new Set(input.assigneeIds)];
  const delegated = assignees.length > 0;
  if (delegated && !(actor.can("tickets.approve", input.projectId) && actor.can("tickets.assign", input.projectId)))
    throw new ForbiddenError("You can open this ticket, but someone who approves tickets here has to assign it.");
  const project = await db.project.findUnique({ where: { id: input.projectId }, select: { id: true, code: true, status: true } });
  if (!project) throw new NotFoundError("Project");
  if (project.status === "CANCELLED" || project.status === "CLOSED") throw new AppError("This is closed. Reopen it before adding tickets.", "CONFLICT");
  if (input.milestoneId) {
    const ms = await db.projectMilestone.findUnique({ where: { id: input.milestoneId }, select: { projectId: true, status: true, title: true } });
    if (!ms || ms.projectId !== project.id) throw new AppError("Choose a milestone of this project.", "INVALID", { milestoneId: "Choose a milestone of this project." });
    if (ms.status === "DONE" || ms.status === "CANCELLED") throw new AppError(`“${ms.title}” is closed. Choose an open milestone.`, "INVALID", { milestoneId: "That milestone is closed." });
  }

  const ticket = await db.$transaction(async (tx) => {
    // Lock the project row so two tickets opened at once get distinct numbers.
    await tx.$queryRaw`SELECT id FROM projects WHERE id = ${project.id}::uuid FOR UPDATE`;
    const last = await tx.ticket.findFirst({ where: { projectId: project.id }, orderBy: { number: "desc" }, select: { number: true } });
    if (delegated) await assertAssignable(tx, assignees);
    // An explicit delegation wins over routing rules.
    const route = delegated ? null : await resolveRoute(tx, project.id, input.kind);
    const auto = Boolean(route?.autoApprove);
    const t = await tx.ticket.create({
      data: {
        projectId: project.id,
        number: (last?.number ?? 0) + 1,
        title: input.title,
        body: input.body ?? null,
        kind: input.kind,
        priority: input.priority,
        dueOn: input.dueOn ? dateOnly(input.dueOn) : null,
        openedById: actor.userId,
        routeId: route?.id ?? null,
        status: auto || delegated ? "APPROVED" : "OPEN",
        responsibleId: delegated ? actor.userId : auto ? route!.ownerUserId : null,
        approvedAt: auto || delegated ? new Date() : null,
        milestoneId: input.milestoneId ?? null,
      },
    });
    await event(tx, t.id, actor.userId, "opened", null, { kind: input.kind, priority: input.priority });
    if (route) {
      await event(tx, t.id, actor.userId, "routed", null, { routeId: route.id, ownerUserId: route.ownerUserId, autoApprove: auto });
      if (route.assigneeId) {
        await tx.ticketAssignee.create({ data: { ticketId: t.id, employeeId: route.assigneeId } });
        await event(tx, t.id, actor.userId, "assigned", null, { add: [route.assigneeId], remove: [] });
      }
    }
    if (delegated) {
      await tx.ticketAssignee.createMany({ data: assignees.map((employeeId) => ({ ticketId: t.id, employeeId })) });
      await event(tx, t.id, actor.userId, "approved");
      await event(tx, t.id, actor.userId, "assigned", null, { add: assignees, remove: [] });
    }
    await audit(tx, actor.userId, { action: "ticket.open", entity: "ticket", entityId: t.id, summary: `Opened ${project.code}-${t.number} “${t.title}”${delegated ? " and assigned it" : ""}` });
    await emit(tx, "ticket.opened", { ticketId: t.id });
    if (delegated) await emit(tx, "ticket.assigned", { ticketId: t.id, employeeIds: assignees, byUserId: actor.userId });
    if (auto) await emit(tx, "ticket.approved", { ticketId: t.id, byUserId: route!.ownerUserId });
    if (route?.assigneeId) await emit(tx, "ticket.assigned", { ticketId: t.id, employeeIds: [route.assigneeId], byUserId: actor.userId });
    return t;
  });
  dispatchSoon();
  return ticket;
}

/** Approving = taking responsibility for the ticket's delegation and outcome (PM rule). Optionally assign now. */
export async function approveTicket(actor: Actor, id: string, assigneeIds: string[] = [], note?: string) {
  const t = await loadTicket(id);
  if (!ticketAbilities(actor, t).approve) throw new ForbiddenError(t.status !== "OPEN" ? "This ticket is no longer waiting for approval." : undefined);
  await db.$transaction(async (tx) => {
    const res = await tx.ticket.updateMany({ where: { id, status: "OPEN" }, data: { status: "APPROVED", responsibleId: actor.userId, approvedAt: new Date() } });
    if (res.count === 0) throw new AppError("Someone else just handled this ticket. Refresh to see the latest.", "CONFLICT");
    await event(tx, id, actor.userId, "approved", note ?? null);
    await markResponded(tx, t, actor.userId);
    if (assigneeIds.length) await setAssigneesTx(tx, actor, t, assigneeIds);
    await audit(tx, actor.userId, { action: "ticket.approve", entity: "ticket", entityId: id, summary: `Approved ${t.project.code}-${t.number} and took responsibility` });
    await emit(tx, "ticket.approved", { ticketId: id, byUserId: actor.userId });
  });
  dispatchSoon();
}

export async function rejectTicket(actor: Actor, id: string, reason: string) {
  const t = await loadTicket(id);
  if (!ticketAbilities(actor, t).reject) throw new ForbiddenError();
  if (!reason?.trim()) throw new AppError("Say why, so the person who opened it understands.", "INVALID", { reason: "Required." });
  await db.$transaction(async (tx) => {
    const res = await tx.ticket.updateMany({ where: { id, status: "OPEN" }, data: { status: "REJECTED", responsibleId: actor.userId, closedAt: new Date() } });
    if (res.count === 0) throw new AppError("Someone else just handled this ticket. Refresh to see the latest.", "CONFLICT");
    await event(tx, id, actor.userId, "rejected", reason.trim());
    await markResponded(tx, t, actor.userId);
    await audit(tx, actor.userId, { action: "ticket.reject", entity: "ticket", entityId: id, summary: `Rejected ${t.project.code}-${t.number}: ${reason.trim()}` });
    await emit(tx, "ticket.rejected", { ticketId: id, reason: reason.trim(), byUserId: actor.userId });
  });
  dispatchSoon();
}

/** Everyone on a ticket needs an active account, whatever their role: staff, managers and CEOs alike. */
async function assertAssignable(tx: Tx, employeeIds: string[]) {
  if (employeeIds.length > 20) throw new AppError("Assign at most 20 people.", "INVALID");
  if (!employeeIds.length) return;
  const ok = await tx.employee.count({ where: { id: { in: employeeIds }, status: { not: "EXITED" }, userId: { not: null } } });
  if (ok !== employeeIds.length) throw new AppError("Everyone you assign needs an active BOS account.", "INVALID");
}

async function setAssigneesTx(tx: Tx, actor: Actor, t: Awaited<ReturnType<typeof loadTicket>>, employeeIds: string[]) {
  const wanted = [...new Set(employeeIds)];
  await assertAssignable(tx, wanted);
  const current = t.assignees.map((a) => a.employeeId);
  const add = wanted.filter((x) => !current.includes(x));
  const remove = current.filter((x) => !wanted.includes(x));
  if (!add.length && !remove.length) return [];
  if (remove.length) await tx.ticketAssignee.deleteMany({ where: { ticketId: t.id, employeeId: { in: remove } } });
  if (add.length) await tx.ticketAssignee.createMany({ data: add.map((employeeId) => ({ ticketId: t.id, employeeId })) });
  await event(tx, t.id, actor.userId, "assigned", null, { add, remove });
  await markResponded(tx, t, actor.userId);
  if (add.length) await emit(tx, "ticket.assigned", { ticketId: t.id, employeeIds: add, byUserId: actor.userId });
  return add;
}

export async function assignTicket(actor: Actor, id: string, employeeIds: string[]) {
  const t = await loadTicket(id);
  if (!ticketAbilities(actor, t).assign) throw new ForbiddenError(t.status === "OPEN" ? "Approve the ticket before assigning people." : undefined);
  await db.$transaction(async (tx) => {
    await setAssigneesTx(tx, actor, t, employeeIds);
    await audit(tx, actor.userId, { action: "ticket.assign", entity: "ticket", entityId: id, summary: `Updated who works on ${t.project.code}-${t.number}` });
  });
  dispatchSoon();
}

export async function moveTicket(actor: Actor, id: string, to: "IN_PROGRESS" | "IN_REVIEW" | "DONE" | "REOPEN", note?: string) {
  const t = await loadTicket(id);
  const can = ticketAbilities(actor, t);
  const allowed = { IN_PROGRESS: can.start, IN_REVIEW: can.review, DONE: can.done, REOPEN: can.reopen }[to];
  if (!allowed) throw new ForbiddenError();
  const status: TicketStatus = to === "REOPEN" ? "IN_PROGRESS" : to;
  await db.$transaction(async (tx) => {
    const res = await tx.ticket.updateMany({ where: { id, status: t.status }, data: { status, closedAt: status === "DONE" ? new Date() : null } });
    if (res.count === 0) throw new AppError("This ticket just changed. Refresh to see the latest.", "CONFLICT");
    await event(tx, id, actor.userId, to === "REOPEN" ? "reopened" : "status", note ?? null, { from: t.status, to: status });
    // A closed milestone only holds closed work: a reopened ticket leaves it (the milestone's record stays as delivered).
    if (to === "REOPEN" && t.milestoneId) {
      const ms = await tx.projectMilestone.findUnique({ where: { id: t.milestoneId }, select: { id: true, title: true, status: true } });
      if (ms && (ms.status === "DONE" || ms.status === "CANCELLED")) {
        await tx.ticket.update({ where: { id }, data: { milestoneId: null } });
        await event(tx, id, actor.userId, "milestone", "Its milestone is already closed, so the reopened ticket left it.", { from: ms.id, to: null, fromTitle: ms.title, toTitle: null });
      }
    }
    await markResponded(tx, t, actor.userId);
    await audit(tx, actor.userId, { action: "ticket.status", entity: "ticket", entityId: id, summary: `${t.project.code}-${t.number}: ${ticketStatusLabel[t.status]} → ${ticketStatusLabel[status]}` });
    await emit(tx, "ticket.status_changed", { ticketId: id, status, byUserId: actor.userId });
  });
  dispatchSoon();
}

export async function commentOnTicket(actor: Actor, id: string, raw: Record<string, unknown>) {
  const t = await loadTicket(id);
  if (!canReadTicket(actor, t) || !ticketAbilities(actor, t).comment) throw new ForbiddenError("You can't reply on this ticket. Ask its responsible person to add you.");
  const { body } = commentInput.parse(raw);
  await db.$transaction(async (tx) => {
    const e = await event(tx, id, actor.userId, "comment", body);
    await markResponded(tx, t, actor.userId);
    await tx.ticket.update({ where: { id }, data: { updatedAt: new Date() } });
    await emit(tx, "ticket.commented", { ticketId: id, eventId: e.id, byUserId: actor.userId });
  });
  dispatchSoon();
}

export async function editTicket(actor: Actor, id: string, raw: Record<string, unknown>) {
  const t = await loadTicket(id);
  if (!ticketAbilities(actor, t).edit) throw new ForbiddenError();
  const input = ticketEditInput.parse(raw);
  const data = { title: input.title, body: input.body ?? null, kind: input.kind, priority: input.priority, dueOn: input.dueOn ? dateOnly(input.dueOn) : null };
  const changed = Object.entries(data)
    .filter(([k, v]) => JSON.stringify(v instanceof Date ? v.toISOString() : v) !== JSON.stringify((t as Record<string, unknown>)[k] instanceof Date ? ((t as Record<string, unknown>)[k] as Date).toISOString() : (t as Record<string, unknown>)[k]))
    .map(([k]) => k);
  if (!changed.length) return;
  await db.$transaction(async (tx) => {
    await tx.ticket.update({ where: { id }, data });
    await event(tx, id, actor.userId, "edited", null, { fields: changed });
    await audit(tx, actor.userId, { action: "ticket.edit", entity: "ticket", entityId: id, summary: `Edited ${t.project.code}-${t.number} (${changed.join(", ")})` });
  });
}

// ── Board ──────────────────────────────────────────────────────────────────

/** A card dropped on another board column. The rules are `boardMove`; each op is the regular use case. */
export async function moveOnBoard(actor: Actor, id: string, to: TicketStatus): Promise<BoardOp> {
  const t = await loadTicket(id);
  if (!canReadTicket(actor, t)) throw new NotFoundError("Ticket");
  const move = boardMove(t.status, to, ticketAbilities(actor, t));
  if (!move) throw new AppError("The ticket is already there.", "CONFLICT");
  if ("error" in move) throw new AppError(move.error, "FORBIDDEN");
  if (move.op === "APPROVE") await approveTicket(actor, id);
  else await moveTicket(actor, id, move.op);
  return move.op;
}

/**
 * Board quick add: a title in a column. Anything past Open is approved by the person adding it (they take
 * responsibility), then moved along with the regular use cases, so the timeline reads like it happened by hand.
 */
export async function quickAddTicket(actor: Actor, raw: Record<string, unknown>) {
  const input = quickTicketInput.parse(raw);
  if (input.status === "DONE") throw new AppError("Add the ticket to an earlier column, then mark it done.", "INVALID");
  if (input.status !== "OPEN" && !actor.can("tickets.approve", input.projectId))
    throw new AppError("You can add tickets to Open only. A manager approves them from there.", "FORBIDDEN");
  const opened = await openTicket(actor, { projectId: input.projectId, title: input.title, kind: input.kind, priority: 2 });
  if (input.status === "OPEN") return { id: opened.id, status: opened.status as TicketStatus, note: null };
  if (opened.status === "OPEN") await approveTicket(actor, opened.id);
  const path: TicketStatus[] = input.status === "IN_REVIEW" ? ["IN_PROGRESS", "IN_REVIEW"] : input.status === "IN_PROGRESS" ? ["IN_PROGRESS"] : [];
  for (const step of path) {
    const t = await loadTicket(opened.id);
    const move = boardMove(t.status, step, ticketAbilities(actor, t));
    if (!move || "error" in move) {
      // A routing rule gave it to someone else; leave it where it is.
      return { id: t.id, status: t.status, note: `A routing rule made someone else responsible, so it stays in ${ticketStatusLabel[t.status]}.` };
    }
    await moveTicket(actor, t.id, move.op as "IN_PROGRESS" | "IN_REVIEW");
  }
  return { id: opened.id, status: input.status as TicketStatus, note: null };
}
