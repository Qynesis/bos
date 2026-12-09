"use server";
import { requireActor } from "@/platform/auth/actor";
import { runAction } from "@/platform/action";
import { formToObject } from "@/platform/lib/zod";
import * as M from "@/modules/milestones/service";
import { ticketAbilities } from "@/modules/work/tickets-service";
import { db } from "@/platform/db";
import { NotFoundError } from "@/platform/errors";
import type { TicketStatus } from "@/modules/work/ticket-schema";

export async function createMilestoneAction(projectId: string, form: FormData) {
  const actor = await requireActor();
  return runAction(async () => ({ id: (await M.createMilestone(actor, projectId, formToObject(form))).id }), "Milestone planned");
}

export async function updateMilestoneAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => M.updateMilestone(actor, id, formToObject(form)).then(() => null), "Milestone saved");
}

export async function rescheduleMilestoneAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => M.rescheduleMilestone(actor, id, formToObject(form)).then(() => null), "Due date changed. The team has been told");
}

export async function startMilestoneAction(id: string) {
  const actor = await requireActor();
  return runAction(() => M.startMilestone(actor, id).then(() => null), "Milestone started");
}

export async function setRiskAction(id: string, atRisk: boolean, form: FormData) {
  const actor = await requireActor();
  return runAction(
    () => M.setMilestoneRisk(actor, id, { atRisk, note: String(form.get("note") ?? form.get("reason") ?? "") }).then(() => null),
    atRisk ? "Flagged at risk. The team has been told" : "Marked back on track",
  );
}

export async function completeMilestoneAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => M.completeMilestone(actor, id, formToObject(form)), "Milestone done. The team has been told");
}

export async function cancelMilestoneAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => M.cancelMilestone(actor, id, formToObject(form)), "Milestone cancelled");
}

export async function reopenMilestoneAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => M.reopenMilestone(actor, id, formToObject(form)).then(() => null), "Milestone reopened");
}

export async function deleteMilestoneAction(id: string) {
  const actor = await requireActor();
  return runAction(() => M.deleteMilestone(actor, id).then(() => null), "Milestone deleted");
}

export async function addCheckAction(milestoneId: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => M.addCheck(actor, milestoneId, formToObject(form)).then(() => null));
}

export async function toggleCheckAction(id: string, done: boolean) {
  const actor = await requireActor();
  return runAction(() => M.toggleCheck(actor, id, done).then(() => null));
}

export async function removeCheckAction(id: string) {
  const actor = await requireActor();
  return runAction(() => M.removeCheck(actor, id).then(() => null), "Item removed");
}

export async function addTicketsAction(milestoneId: string, form: FormData) {
  const actor = await requireActor();
  const ids = form.getAll("ticketId").map(String);
  return runAction(() => M.addTicketsToMilestone(actor, milestoneId, ids), "Tickets added");
}

/** Ticket page / ticket rows: the ticket's responsible person or a project lead. */
export async function setTicketMilestoneAction(ticketId: string, milestoneId: string | null) {
  const actor = await requireActor();
  return runAction(async () => {
    const t = await db.ticket.findUnique({ where: { id: ticketId }, select: { id: true, projectId: true, openedById: true, responsibleId: true, status: true, assignees: { select: { employee: { select: { userId: true } } } } } });
    if (!t) throw new NotFoundError("Ticket");
    await M.setTicketMilestone(actor, ticketId, milestoneId, ticketAbilities(actor, { ...t, status: t.status as TicketStatus }).edit);
    return null;
  }, milestoneId ? "Milestone set" : "Taken out of the milestone");
}

export async function linkRequirementAction(milestoneId: string, requirementId: string, link: boolean) {
  const actor = await requireActor();
  return runAction(() => M.setRequirementMilestone(actor, requirementId, link ? milestoneId : null).then(() => null), link ? "Requirement linked" : "Requirement unlinked");
}
