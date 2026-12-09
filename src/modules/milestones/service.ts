import "server-only";
import { db, type Tx } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { audit, diff } from "@/platform/audit";
import { dispatchSoon, emit } from "@/platform/events/outbox";
import { AppError, ForbiddenError, NotFoundError } from "@/platform/errors";
import { dateOnly, toISODate, todayISO } from "@/platform/lib/dates";
import { ACTIVE_TICKET_STATUSES } from "@/modules/work/ticket-schema";
import {
  checkInput,
  closeInput,
  isClosedMilestone,
  milestoneEditInput,
  milestoneInput,
  reasonInput,
  rescheduleInput,
  riskInput,
  splitChecks,
  type MilestoneChange,
  type MilestoneStatus,
} from "./schema";

// ── Access ─────────────────────────────────────────────────────────────────

type MilestoneRow = { id: string; projectId: string; status: MilestoneStatus; owner: { userId: string | null } | null };

/**
 * Project leads (projects.update on the project) plan and close milestones. The owner, who answers for it, can start
 * it, tick its checklist, flag it at risk and mark it done; moving the due date stays with the leads.
 */
export function milestoneAbilities(actor: Actor, m: MilestoneRow) {
  const manage = actor.can("projects.update", m.projectId);
  const owner = Boolean(m.owner?.userId) && m.owner?.userId === actor.userId;
  const closed = isClosedMilestone(m.status);
  return {
    manage,
    owner,
    edit: manage && !closed,
    reschedule: manage && !closed,
    start: (manage || owner) && m.status === "PLANNED",
    risk: (manage || owner) && !closed,
    tick: (manage || owner) && !closed,
    checks: (manage || owner) && !closed,
    scope: manage && !closed,
    complete: (manage || owner) && !closed,
    cancel: manage && !closed,
    reopen: manage && closed,
    remove: manage && m.status === "PLANNED",
  };
}
export type MilestoneCan = ReturnType<typeof milestoneAbilities>;

async function load(id: string) {
  const m = await db.projectMilestone.findUnique({
    where: { id },
    include: { project: { select: { id: true, code: true, name: true, status: true } }, owner: { select: { id: true, fullName: true, userId: true } } },
  });
  if (!m) throw new NotFoundError("Milestone");
  return m;
}

const LOCKED = "This milestone is closed. Reopen it first (with a reason) to change it.";

function must(ok: boolean, message?: string) {
  if (!ok) throw new ForbiddenError(message);
}

async function lockRow(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<{ status: MilestoneStatus }[]>`SELECT status FROM project_milestones WHERE id = ${id}::uuid FOR UPDATE`;
  if (!rows.length) throw new NotFoundError("Milestone");
  return rows[0].status;
}

async function changed(tx: Tx, milestoneId: string, change: MilestoneChange | "owner_set", byUserId: string | null, extra: { note?: string | null; from?: string | null; to?: string | null } = {}) {
  await emit(tx, "milestone.changed", { milestoneId, change, byUserId, note: extra.note ?? null, from: extra.from ?? null, to: extra.to ?? null });
}

async function checkOwner(ownerId: string | null) {
  if (!ownerId) return null;
  const e = await db.employee.findUnique({ where: { id: ownerId }, select: { id: true, status: true, fullName: true } });
  if (!e || e.status === "EXITED") throw new AppError("Choose an active person as the owner.", "INVALID", { ownerId: "Choose an active person." });
  return e;
}

const OPEN_PROJECT = ["LEAD", "QUOTED", "ACTIVE", "ON_HOLD"];

// ── Create / edit / delete ─────────────────────────────────────────────────

export async function createMilestone(actor: Actor, projectId: string, raw: Record<string, unknown>) {
  actor.require("projects.update", projectId);
  const input = milestoneInput.parse(raw);
  const project = await db.project.findUnique({ where: { id: projectId }, select: { id: true, code: true, status: true } });
  if (!project) throw new NotFoundError("Project");
  if (!OPEN_PROJECT.includes(project.status)) throw new AppError("This project is finished. Reopen it to plan new milestones.", "CONFLICT");
  const owner = await checkOwner(input.ownerId);
  const today = todayISO();
  const startNow = Boolean(input.startOn && input.startOn <= today);
  const m = await db.$transaction(async (tx) => {
    const last = await tx.projectMilestone.findFirst({ where: { projectId }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    const m = await tx.projectMilestone.create({
      data: {
        projectId,
        title: input.title,
        goal: input.goal ?? null,
        kind: input.kind,
        ownerId: owner?.id ?? null,
        startOn: input.startOn ? dateOnly(input.startOn) : null,
        dueOn: input.dueOn ? dateOnly(input.dueOn) : null,
        originalDueOn: input.dueOn ? dateOnly(input.dueOn) : null,
        status: startNow ? "IN_PROGRESS" : "PLANNED",
        startedAt: startNow ? new Date() : null,
        sortOrder: (last?.sortOrder ?? -1) + 1,
        createdById: actor.userId,
      },
    });
    const checks = splitChecks(input.checks);
    if (checks.length) await tx.milestoneCheck.createMany({ data: checks.map((title, i) => ({ milestoneId: m.id, title, sortOrder: i })) });
    await audit(tx, actor.userId, {
      action: "milestone.create",
      entity: "milestone",
      entityId: m.id,
      summary: `Milestone planned on ${project.code}: ${m.title}${input.dueOn ? ` (due ${input.dueOn})` : ""}`,
      data: { projectId, kind: input.kind, dueOn: input.dueOn ?? null, ownerId: owner?.id ?? null },
    });
    if (startNow) await changed(tx, m.id, "started", actor.userId);
    if (owner) await changed(tx, m.id, "owner_set", actor.userId);
    return m;
  });
  dispatchSoon();
  return m;
}

export async function updateMilestone(actor: Actor, id: string, raw: Record<string, unknown>) {
  const m = await load(id);
  const can = milestoneAbilities(actor, m);
  must(can.manage);
  if (!can.edit) throw new AppError(LOCKED, "CONFLICT");
  const input = milestoneEditInput.parse(raw);
  if (input.startOn && m.dueOn && input.startOn > toISODate(m.dueOn)!) throw new AppError("The start can't be after the due date.", "INVALID", { startOn: "After the due date." });
  const owner = input.ownerId !== m.ownerId ? await checkOwner(input.ownerId) : null;
  const data = { title: input.title, goal: input.goal ?? null, kind: input.kind, ownerId: input.ownerId, startOn: input.startOn ? dateOnly(input.startOn) : null };
  const startNow = m.status === "PLANNED" && Boolean(input.startOn && input.startOn <= todayISO());
  await db.$transaction(async (tx) => {
    await tx.projectMilestone.update({ where: { id }, data: { ...data, ...(startNow ? { status: "IN_PROGRESS", startedAt: new Date() } : {}) } });
    await audit(tx, actor.userId, { action: "milestone.update", entity: "milestone", entityId: id, summary: `Milestone edited: ${input.title}`, data: diff(m, data) });
    if (startNow) await changed(tx, id, "started", actor.userId);
    if (owner) await changed(tx, id, "owner_set", actor.userId);
  });
  dispatchSoon();
}

/** Only an empty plan can be deleted; anything with work attached is cancelled instead, so its history stays. */
export async function deleteMilestone(actor: Actor, id: string) {
  const m = await load(id);
  must(milestoneAbilities(actor, m).manage);
  if (m.status !== "PLANNED") throw new AppError("Only a planned milestone can be deleted. Cancel it instead, so its history stays.", "CONFLICT");
  const [tickets, reqs] = await Promise.all([db.ticket.count({ where: { milestoneId: id } }), db.projectRequirement.count({ where: { milestoneId: id } })]);
  if (tickets || reqs) throw new AppError("Tickets or requirements are linked to this milestone. Cancel it instead, or move them first.", "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.projectMilestone.delete({ where: { id } });
    await audit(tx, actor.userId, { action: "milestone.delete", entity: "project", entityId: m.projectId, summary: `Milestone deleted: ${m.title}`, data: { milestoneId: id, title: m.title } });
  });
}

// ── Dates and status ───────────────────────────────────────────────────────

export async function rescheduleMilestone(actor: Actor, id: string, raw: Record<string, unknown>) {
  const m = await load(id);
  const can = milestoneAbilities(actor, m);
  must(can.manage, "Only the project's leads can move a due date. Flag the milestone at risk to tell them.");
  if (!can.reschedule) throw new AppError(LOCKED, "CONFLICT");
  const input = rescheduleInput.parse(raw);
  const from = toISODate(m.dueOn);
  if (from === input.dueOn) return;
  if (from && !input.reason) throw new AppError("Say why the date moves. The team sees the reason.", "INVALID", { reason: "Required when a date moves." });
  if (m.startOn && input.dueOn < toISODate(m.startOn)!) throw new AppError("The due date can't be before the start.", "INVALID", { dueOn: "Before the start." });
  const later = Boolean(from && input.dueOn > from);
  await db.$transaction(async (tx) => {
    await tx.projectMilestone.update({
      where: { id },
      data: { dueOn: dateOnly(input.dueOn), originalDueOn: m.originalDueOn ?? dateOnly(input.dueOn), slipCount: later ? { increment: 1 } : undefined },
    });
    await audit(tx, actor.userId, {
      action: "milestone.reschedule",
      entity: "milestone",
      entityId: id,
      summary: from ? `Due date moved ${from} → ${input.dueOn}: ${input.reason}` : `Due date set to ${input.dueOn}`,
      data: { from, to: input.dueOn, reason: input.reason ?? null, later },
    });
    if (from) await changed(tx, id, "rescheduled", actor.userId, { from, to: input.dueOn, note: input.reason });
  });
  dispatchSoon();
}

export async function startMilestone(actor: Actor, id: string) {
  const m = await load(id);
  must(milestoneAbilities(actor, m).start, m.status !== "PLANNED" ? "This milestone has already started." : undefined);
  await db.$transaction(async (tx) => {
    const res = await tx.projectMilestone.updateMany({ where: { id, status: "PLANNED" }, data: { status: "IN_PROGRESS", startedAt: new Date() } });
    if (!res.count) throw new AppError("This milestone just changed. Refresh to see the latest.", "CONFLICT");
    await audit(tx, actor.userId, { action: "milestone.start", entity: "milestone", entityId: id, summary: `Milestone started: ${m.title}` });
    await changed(tx, id, "started", actor.userId);
  });
  dispatchSoon();
}

export async function setMilestoneRisk(actor: Actor, id: string, raw: Record<string, unknown>) {
  const m = await load(id);
  must(milestoneAbilities(actor, m).risk);
  const input = riskInput.parse(raw);
  if (input.atRisk && !input.note) throw new AppError("Say what puts it at risk, so the leads can help.", "INVALID", { note: "Required." });
  if (input.atRisk === m.atRisk && (input.note ?? null) === m.riskNote) return;
  await db.$transaction(async (tx) => {
    await tx.projectMilestone.update({ where: { id }, data: { atRisk: input.atRisk, riskNote: input.atRisk ? input.note! : null } });
    await audit(tx, actor.userId, {
      action: input.atRisk ? "milestone.at_risk" : "milestone.on_track",
      entity: "milestone",
      entityId: id,
      summary: input.atRisk ? `Flagged at risk: ${input.note}` : `Back on track${input.note ? `: ${input.note}` : ""}`,
      data: { note: input.note ?? null },
    });
    // Editing the reason of a milestone that is already at risk doesn't broadcast again.
    if (input.atRisk !== m.atRisk) await changed(tx, id, input.atRisk ? "at_risk" : "back_on_track", actor.userId, { note: input.note });
  });
  dispatchSoon();
}

/** Open tickets of a closing milestone go to another open milestone of the project, or out of any milestone. */
async function moveOpenTickets(tx: Tx, actor: Actor, m: { id: string; projectId: string; title: string }, moveTo: string | null, decided: boolean) {
  const open = await tx.ticket.findMany({ where: { milestoneId: m.id, status: { in: ACTIVE_TICKET_STATUSES } }, select: { id: true } });
  if (!open.length) return 0;
  if (!decided)
    throw new AppError(`${open.length} ticket${open.length === 1 ? " is" : "s are"} still open. Choose where ${open.length === 1 ? "it goes" : "they go"}.`, "INVALID", {
      moveTo: "Choose where the open tickets go.",
    });
  let target: { id: string; title: string } | null = null;
  if (moveTo) {
    const t = await tx.projectMilestone.findUnique({ where: { id: moveTo }, select: { id: true, title: true, projectId: true, status: true } });
    if (!t || t.projectId !== m.projectId || t.id === m.id) throw new AppError("Choose a milestone of this project.", "INVALID", { moveTo: "Choose a milestone of this project." });
    if (isClosedMilestone(t.status)) throw new AppError(`“${t.title}” is closed. Choose an open milestone.`, "INVALID", { moveTo: "That milestone is closed." });
    target = t;
  }
  const ids = open.map((t) => t.id);
  await tx.ticket.updateMany({ where: { id: { in: ids } }, data: { milestoneId: target?.id ?? null } });
  await tx.ticketEvent.createMany({ data: ids.map((ticketId) => ({ ticketId, actorId: actor.userId, type: "milestone", data: { from: m.id, to: target?.id ?? null, fromTitle: m.title, toTitle: target?.title ?? null } })) });
  return ids.length;
}

function parseClose(raw: Record<string, unknown>) {
  const decided = typeof raw.moveTo === "string" && raw.moveTo !== "";
  return { ...closeInput.parse(raw), decided };
}

export async function completeMilestone(actor: Actor, id: string, raw: Record<string, unknown>) {
  const m = await load(id);
  const can = milestoneAbilities(actor, m);
  must(can.manage || can.owner);
  if (!can.complete) throw new AppError("This milestone is already closed.", "CONFLICT");
  const input = parseClose(raw);
  const moved = await db.$transaction(async (tx) => {
    const status = await lockRow(tx, id);
    if (isClosedMilestone(status)) throw new AppError("This milestone is already closed.", "CONFLICT");
    const [checks, reqs] = await Promise.all([
      tx.milestoneCheck.findMany({ where: { milestoneId: id, done: false }, select: { title: true } }),
      tx.projectRequirement.findMany({ where: { milestoneId: id, done: false }, select: { title: true } }),
    ]);
    if (checks.length)
      throw new AppError(`Tick every “done when” item first, or remove the ones that no longer apply: ${checks.map((c) => c.title).slice(0, 3).join("; ")}${checks.length > 3 ? "…" : ""}`, "CONFLICT");
    if (reqs.length)
      throw new AppError(`${reqs.length} linked requirement${reqs.length === 1 ? " isn't" : "s aren't"} done yet: ${reqs.map((r) => r.title).slice(0, 3).join("; ")}. Tick them or unlink them first.`, "CONFLICT");
    const moved = await moveOpenTickets(tx, actor, m, input.moveTo, input.decided);
    const now = new Date();
    await tx.projectMilestone.update({ where: { id }, data: { status: "DONE", doneAt: now, startedAt: m.startedAt ?? now, atRisk: false, riskNote: null, closingNote: input.note ?? null } });
    await audit(tx, actor.userId, {
      action: "milestone.done",
      entity: "milestone",
      entityId: id,
      summary: `Milestone done: ${m.title}${moved ? ` (${moved} open ticket${moved === 1 ? "" : "s"} moved on)` : ""}${input.note ? `. ${input.note}` : ""}`,
      data: { note: input.note ?? null, moved, moveTo: input.moveTo },
    });
    await changed(tx, id, "done", actor.userId, { note: input.note });
    return moved;
  });
  dispatchSoon();
  return { moved };
}

export async function cancelMilestone(actor: Actor, id: string, raw: Record<string, unknown>) {
  const m = await load(id);
  const can = milestoneAbilities(actor, m);
  must(can.manage);
  if (!can.cancel) throw new AppError("This milestone is already closed.", "CONFLICT");
  const input = parseClose(raw);
  if (!input.note) throw new AppError("Say why it's cancelled. The team sees the reason.", "INVALID", { note: "Required." });
  const moved = await db.$transaction(async (tx) => {
    const status = await lockRow(tx, id);
    if (isClosedMilestone(status)) throw new AppError("This milestone is already closed.", "CONFLICT");
    const moved = await moveOpenTickets(tx, actor, m, input.moveTo, input.decided);
    await tx.projectMilestone.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: new Date(), atRisk: false, riskNote: null, closingNote: input.note! } });
    await audit(tx, actor.userId, { action: "milestone.cancel", entity: "milestone", entityId: id, summary: `Milestone cancelled: ${m.title}. ${input.note}`, data: { note: input.note!, moved, moveTo: input.moveTo } });
    await changed(tx, id, "cancelled", actor.userId, { note: input.note });
    return moved;
  });
  dispatchSoon();
  return { moved };
}

export async function reopenMilestone(actor: Actor, id: string, raw: Record<string, unknown>) {
  const m = await load(id);
  must(milestoneAbilities(actor, m).reopen, isClosedMilestone(m.status) ? undefined : "This milestone is open.");
  const { reason } = reasonInput.parse(raw);
  if (!OPEN_PROJECT.includes(m.project.status)) throw new AppError("The project is finished. Reopen the project first.", "CONFLICT");
  await db.$transaction(async (tx) => {
    const status = await lockRow(tx, id);
    if (!isClosedMilestone(status)) throw new AppError("This milestone is already open.", "CONFLICT");
    await tx.projectMilestone.update({ where: { id }, data: { status: m.startedAt ? "IN_PROGRESS" : "PLANNED", doneAt: null, cancelledAt: null, closingNote: null } });
    await audit(tx, actor.userId, { action: "milestone.reopen", entity: "milestone", entityId: id, summary: `Milestone reopened: ${reason}`, data: { from: status, reason } });
    await changed(tx, id, "reopened", actor.userId, { note: reason });
  });
  dispatchSoon();
}

// ── Done-when checklist ────────────────────────────────────────────────────

export async function addCheck(actor: Actor, milestoneId: string, raw: Record<string, unknown>) {
  const m = await load(milestoneId);
  const can = milestoneAbilities(actor, m);
  must(can.manage || can.owner);
  if (!can.checks) throw new AppError(LOCKED, "CONFLICT");
  const { title } = checkInput.parse(raw);
  await db.$transaction(async (tx) => {
    const last = await tx.milestoneCheck.findFirst({ where: { milestoneId }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    await tx.milestoneCheck.create({ data: { milestoneId, title, sortOrder: (last?.sortOrder ?? -1) + 1 } });
    await audit(tx, actor.userId, { action: "milestone.check.add", entity: "milestone", entityId: milestoneId, summary: `“Done when” item added: ${title}` });
  });
}

async function loadCheck(id: string) {
  const c = await db.milestoneCheck.findUnique({ where: { id } });
  if (!c) throw new NotFoundError("Checklist item");
  return { c, m: await load(c.milestoneId) };
}

export async function toggleCheck(actor: Actor, id: string, done: boolean) {
  const { c, m } = await loadCheck(id);
  const can = milestoneAbilities(actor, m);
  must(can.manage || can.owner, "Only the milestone's owner or the project's leads can tick this.");
  if (!can.tick) throw new AppError(LOCKED, "CONFLICT");
  if (c.done === done) return;
  await db.$transaction(async (tx) => {
    await tx.milestoneCheck.update({ where: { id }, data: { done, doneAt: done ? new Date() : null, doneById: done ? actor.userId : null } });
    await audit(tx, actor.userId, { action: done ? "milestone.check.done" : "milestone.check.reopen", entity: "milestone", entityId: m.id, summary: `${done ? "Ticked" : "Unticked"}: ${c.title}` });
  });
}

export async function removeCheck(actor: Actor, id: string) {
  const { c, m } = await loadCheck(id);
  const can = milestoneAbilities(actor, m);
  must(can.manage, "Only the project's leads can remove a “done when” item.");
  if (!can.checks) throw new AppError(LOCKED, "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.milestoneCheck.delete({ where: { id } });
    await audit(tx, actor.userId, { action: "milestone.check.remove", entity: "milestone", entityId: m.id, summary: `“Done when” item removed: ${c.title}` });
  });
}

// ── Scope: tickets and requirements ────────────────────────────────────────

async function targetMilestone(milestoneId: string | null, projectId: string) {
  if (!milestoneId) return null;
  const m = await db.projectMilestone.findUnique({ where: { id: milestoneId }, select: { id: true, title: true, projectId: true, status: true } });
  if (!m || m.projectId !== projectId) throw new AppError("Choose a milestone of this ticket's project.", "INVALID", { milestoneId: "Choose a milestone of this project." });
  if (isClosedMilestone(m.status)) throw new AppError(`“${m.title}” is closed. Choose an open milestone, or reopen it first.`, "CONFLICT", { milestoneId: "That milestone is closed." });
  return m;
}

/** Puts tickets into a milestone (from the milestone page). Only open tickets of the same project. */
export async function addTicketsToMilestone(actor: Actor, milestoneId: string, ticketIds: string[]) {
  const m = await load(milestoneId);
  const can = milestoneAbilities(actor, m);
  must(can.manage);
  if (!can.scope) throw new AppError(LOCKED, "CONFLICT");
  const ids = [...new Set(ticketIds)].slice(0, 200);
  if (!ids.length) throw new AppError("Choose at least one ticket.", "INVALID");
  const tickets = await db.ticket.findMany({ where: { id: { in: ids } }, select: { id: true, projectId: true, status: true, milestoneId: true, number: true } });
  if (tickets.some((t) => t.projectId !== m.projectId)) throw new AppError("Only tickets of this project can go into its milestones.", "INVALID");
  const movable = tickets.filter((t) => (ACTIVE_TICKET_STATUSES as string[]).includes(t.status) && t.milestoneId !== milestoneId);
  if (!movable.length) return 0;
  const fromIds = [...new Set(movable.map((t) => t.milestoneId).filter(Boolean) as string[])];
  const from = await db.projectMilestone.findMany({ where: { id: { in: fromIds } }, select: { id: true, title: true, status: true } });
  if (from.some((f) => isClosedMilestone(f.status))) throw new AppError("Some of these tickets belong to a closed milestone.", "CONFLICT");
  const titles = new Map(from.map((f) => [f.id, f.title]));
  await db.$transaction(async (tx) => {
    await tx.ticket.updateMany({ where: { id: { in: movable.map((t) => t.id) } }, data: { milestoneId } });
    await tx.ticketEvent.createMany({
      data: movable.map((t) => ({ ticketId: t.id, actorId: actor.userId, type: "milestone", data: { from: t.milestoneId, to: milestoneId, fromTitle: t.milestoneId ? (titles.get(t.milestoneId) ?? null) : null, toTitle: m.title } })),
    });
    await audit(tx, actor.userId, {
      action: "milestone.tickets.add",
      entity: "milestone",
      entityId: milestoneId,
      summary: `${movable.length} ticket${movable.length === 1 ? "" : "s"} added: ${movable.map((t) => `${m.project.code}-${t.number}`).join(", ")}`,
    });
  });
  return movable.length;
}

/** Sets or clears one ticket's milestone (ticket page, ticket form). Ticket leads and project leads may do it. */
export async function setTicketMilestone(actor: Actor, ticketId: string, milestoneId: string | null, canEditTicket: boolean) {
  const t = await db.ticket.findUnique({ where: { id: ticketId }, select: { id: true, projectId: true, number: true, status: true, milestoneId: true, project: { select: { code: true } } } });
  if (!t) throw new NotFoundError("Ticket");
  if (!canEditTicket && !actor.can("projects.update", t.projectId)) throw new ForbiddenError("Only the ticket's responsible person or a project lead can change its milestone.");
  if (t.milestoneId === milestoneId) return;
  if (!(ACTIVE_TICKET_STATUSES as string[]).includes(t.status)) throw new AppError("This ticket is closed. Its milestone stays as it was.", "CONFLICT");
  const [target, current] = await Promise.all([
    targetMilestone(milestoneId, t.projectId),
    t.milestoneId ? db.projectMilestone.findUnique({ where: { id: t.milestoneId }, select: { id: true, title: true, status: true } }) : null,
  ]);
  if (current && isClosedMilestone(current.status)) throw new AppError(`“${current.title}” is closed. Reopen it to change its tickets.`, "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.ticket.update({ where: { id: ticketId }, data: { milestoneId: target?.id ?? null } });
    await tx.ticketEvent.create({ data: { ticketId, actorId: actor.userId, type: "milestone", data: { from: current?.id ?? null, to: target?.id ?? null, fromTitle: current?.title ?? null, toTitle: target?.title ?? null } } });
    await audit(tx, actor.userId, {
      action: "ticket.milestone",
      entity: "ticket",
      entityId: ticketId,
      summary: target ? `${t.project.code}-${t.number} → milestone “${target.title}”` : `${t.project.code}-${t.number} taken out of “${current?.title}”`,
    });
  });
}

export async function setRequirementMilestone(actor: Actor, requirementId: string, milestoneId: string | null) {
  const r = await db.projectRequirement.findUnique({ where: { id: requirementId }, select: { id: true, title: true, projectId: true, milestoneId: true } });
  if (!r) throw new NotFoundError("Requirement");
  actor.require("projects.update", r.projectId);
  if (r.milestoneId === milestoneId) return;
  const [target, current] = await Promise.all([
    targetMilestone(milestoneId, r.projectId),
    r.milestoneId ? db.projectMilestone.findUnique({ where: { id: r.milestoneId }, select: { id: true, title: true, status: true } }) : null,
  ]);
  if (current && isClosedMilestone(current.status)) throw new AppError(`“${current.title}” is closed. Reopen it to change its scope.`, "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.projectRequirement.update({ where: { id: requirementId }, data: { milestoneId: target?.id ?? null } });
    const entityId = target?.id ?? current!.id;
    await audit(tx, actor.userId, { action: "milestone.requirement", entity: "milestone", entityId, summary: target ? `Requirement added: ${r.title}` : `Requirement taken out: ${r.title}` });
  });
}
