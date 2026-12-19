"use server";
import { requireActor } from "@/platform/auth/actor";
import { runAction } from "@/platform/action";
import { formToObject } from "@/platform/lib/zod";
import { AppError } from "@/platform/errors";
import * as T from "@/modules/work/tickets-service";
import { BOARD_COLUMNS, boardOpMessage, type BoardColumn } from "@/modules/work/ticket-schema";

const ids = (form: FormData, key: string) => form.getAll(key).map(String).filter(Boolean);

export async function openTicketAction(form: FormData) {
  const actor = await requireActor();
  return runAction(async () => {
    const t = await T.openTicket(actor, { ...formToObject(form), assigneeIds: ids(form, "assigneeIds") } as never);
    return { id: t.id, status: t.status };
  }, "Ticket opened");
}

export async function approveTicketAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => T.approveTicket(actor, id, ids(form, "assigneeIds"), String(form.get("note") ?? "") || undefined), "Ticket approved");
}

export async function rejectTicketAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => T.rejectTicket(actor, id, String(form.get("reason") ?? "")), "Ticket rejected");
}

export async function assignTicketAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => T.assignTicket(actor, id, ids(form, "assigneeIds")), "Assignment updated");
}

export async function moveTicketAction(id: string, to: "IN_PROGRESS" | "IN_REVIEW" | "DONE" | "REOPEN") {
  const actor = await requireActor();
  const msg = { IN_PROGRESS: "Work started", IN_REVIEW: "Sent for review", DONE: "Ticket done", REOPEN: "Ticket reopened" }[to];
  return runAction(() => T.moveTicket(actor, id, to), msg);
}

export async function commentTicketAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => T.commentOnTicket(actor, id, formToObject(form)), "Reply posted");
}

export async function editTicketAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => T.editTicket(actor, id, formToObject(form)), "Ticket saved");
}

export async function saveRouteAction(id: string | null, form: FormData) {
  const actor = await requireActor();
  return runAction(() => T.saveRoute(actor, id, formToObject(form)).then(() => null), id ? "Rule saved" : "Rule added");
}

export async function setRouteActiveAction(id: string, active: boolean) {
  const actor = await requireActor();
  return runAction(() => T.setRouteActive(actor, id, active), active ? "Rule turned on" : "Rule turned off");
}

export async function boardMoveAction(id: string, to: BoardColumn) {
  const actor = await requireActor();
  return runAction(async () => {
    if (!(BOARD_COLUMNS as readonly string[]).includes(to)) throw new AppError("Choose one of the board columns.");
    const op = await T.moveOnBoard(actor, id, to);
    return { op, message: boardOpMessage[op] };
  });
}

export async function quickAddTicketAction(form: FormData) {
  const actor = await requireActor();
  return runAction(() => T.quickAddTicket(actor, formToObject(form)), "Ticket added");
}
