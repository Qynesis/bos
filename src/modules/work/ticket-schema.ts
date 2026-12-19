import { z } from "zod";
import { optDate, optStr, optUuid, reqStr } from "@/platform/lib/zod";

export const TICKET_KINDS = ["TASK", "ISSUE", "CHANGE_REQUEST", "SUPPORT"] as const;
export type TicketKind = (typeof TICKET_KINDS)[number];
export const TICKET_STATUSES = ["OPEN", "APPROVED", "IN_PROGRESS", "IN_REVIEW", "DONE", "REJECTED"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const ACTIVE_TICKET_STATUSES: TicketStatus[] = ["OPEN", "APPROVED", "IN_PROGRESS", "IN_REVIEW"];

export const ticketKindLabel: Record<TicketKind, string> = { TASK: "Task", ISSUE: "Issue", CHANGE_REQUEST: "Change request", SUPPORT: "Support" };
export const ticketStatusLabel: Record<TicketStatus, string> = {
  OPEN: "Waiting for approval",
  APPROVED: "Approved",
  IN_PROGRESS: "In progress",
  IN_REVIEW: "In review",
  DONE: "Done",
  REJECTED: "Rejected",
};
export const ticketStatusTone: Record<TicketStatus, "neutral" | "accent" | "success" | "warning" | "danger" | "purple"> = {
  OPEN: "warning",
  APPROVED: "purple",
  IN_PROGRESS: "accent",
  IN_REVIEW: "purple",
  DONE: "success",
  REJECTED: "neutral",
};
export const ticketPriorityLabel: Record<number, string> = { 1: "Urgent", 2: "Normal", 3: "Low" };

export const ticketInput = z.object({
  projectId: z.string().uuid("Choose a project."),
  kind: z.enum(TICKET_KINDS).default("TASK"),
  title: reqStr("Title", 200),
  body: optStr(20000),
  priority: z.coerce.number().int().min(1).max(3).default(2),
  dueOn: optDate,
  /** Optional milestone of the same project (open ones only). */
  milestoneId: optUuid,
  /** Delegate straight away. Only for people who can approve tickets there: they become responsible for it. */
  assigneeIds: z.array(z.string().uuid("Choose people from the list.")).max(20, "Assign at most 20 people.").default([]),
});
export type TicketInput = z.input<typeof ticketInput>;

export const ticketEditInput = ticketInput.omit({ projectId: true, milestoneId: true, assigneeIds: true });

export const commentInput = z.object({ body: reqStr("Comment", 20000) });

export const routeInput = z.object({
  projectId: z
    .string()
    .optional()
    .transform((v) => v || null),
  kind: z
    .enum(["", ...TICKET_KINDS])
    .optional()
    .transform((v) => (v ? (v as TicketKind) : null)),
  ownerUserId: z.string().min(1, "Choose who takes responsibility."),
  assigneeId: z
    .string()
    .optional()
    .transform((v) => v || null),
  autoApprove: z.coerce.boolean().default(false),
  note: optStr(500),
});

export const ticketPriorityTone: Record<number, "danger" | "accent" | "neutral"> = { 1: "danger", 2: "accent", 3: "neutral" };

// ── Board ──────────────────────────────────────────────────────────────────

/** What the person may do with a ticket (computed on the server by `ticketAbilities`). */
export type TicketCan = { approve: boolean; reject: boolean; assign: boolean; start: boolean; review: boolean; done: boolean; reopen: boolean; edit: boolean; comment: boolean };

export const BOARD_COLUMNS = ["OPEN", "APPROVED", "IN_PROGRESS", "IN_REVIEW", "DONE"] as const;
export type BoardColumn = (typeof BOARD_COLUMNS)[number];
export const boardColumnLabel: Record<BoardColumn, string> = { OPEN: "Open", APPROVED: "Approved", IN_PROGRESS: "In progress", IN_REVIEW: "In review", DONE: "Done" };
export const boardColumnHint: Record<BoardColumn, string> = {
  OPEN: "Waiting for a manager to approve and take responsibility",
  APPROVED: "Approved, not started yet",
  IN_PROGRESS: "Someone is working on it",
  IN_REVIEW: "Waiting for the responsible person to check",
  DONE: "Finished",
};

export type BoardOp = "APPROVE" | "IN_PROGRESS" | "IN_REVIEW" | "DONE" | "REOPEN";
export const boardOpMessage: Record<BoardOp, string> = {
  APPROVE: "Approved. You're responsible for it now",
  IN_PROGRESS: "Work started",
  IN_REVIEW: "Sent for review",
  DONE: "Ticket done",
  REOPEN: "Ticket reopened",
};

const NO_RIGHT = "You can't move this ticket. Its responsible person, the people assigned to it, or a project lead can.";

/**
 * Which use case a drag from one column to another means, or why it isn't allowed.
 * The same rules run in the browser (to highlight drop targets) and on the server (which enforces them).
 * Returns null when nothing changes.
 */
export function boardMove(from: TicketStatus, to: TicketStatus, can: TicketCan): { op: BoardOp } | { error: string } | null {
  if (from === to) return null;
  if (from === "REJECTED") return { error: "Rejected tickets stay closed. Open a new ticket instead." };
  if (to === "OPEN") return { error: "A ticket can't go back to waiting for approval." };
  if (to === "REJECTED") return { error: "Reject a ticket from its page, so you can say why." };
  if (from === "OPEN") {
    if (to !== "APPROVED") return { error: can.approve ? "Approve it first: move it to Approved, which makes you responsible for it." : "A manager has to approve this ticket before work starts." };
    return can.approve ? { op: "APPROVE" } : { error: "Only someone who can approve tickets on this project can approve it." };
  }
  switch (to) {
    case "APPROVED":
      return { error: "Approved is for tickets nobody has started. Move it to In progress instead." };
    case "IN_PROGRESS":
      if (from === "DONE") return can.reopen ? { op: "REOPEN" } : { error: "Only the responsible person, a project lead or whoever opened it can reopen it." };
      return can.start ? { op: "IN_PROGRESS" } : { error: NO_RIGHT };
    case "IN_REVIEW":
      if (from !== "IN_PROGRESS") return { error: "Start work on it first: move it to In progress." };
      return can.review ? { op: "IN_REVIEW" } : { error: NO_RIGHT };
    case "DONE":
      return can.done ? { op: "DONE" } : { error: "Only the responsible person or a project lead can mark it done." };
  }
}

export const quickTicketInput = z.object({
  projectId: z.string().uuid("Choose a project."),
  title: reqStr("Title", 200),
  kind: z.enum(TICKET_KINDS).default("TASK"),
  status: z.enum(BOARD_COLUMNS).default("OPEN"),
});
