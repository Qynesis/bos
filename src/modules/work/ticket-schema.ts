import { z } from "zod";
import { optDate, optStr, reqStr } from "@/platform/lib/zod";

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
});
export type TicketInput = z.input<typeof ticketInput>;

export const ticketEditInput = ticketInput.omit({ projectId: true });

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
