import { z } from "zod";
import { optDate, optStr, reqStr } from "@/platform/lib/zod";
import type { Tone } from "@/platform/ui/badge";

export const MILESTONE_STATUSES = ["PLANNED", "IN_PROGRESS", "DONE", "CANCELLED"] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];
export const MILESTONE_KINDS = ["INTERNAL", "CLIENT"] as const;
export type MilestoneKind = (typeof MILESTONE_KINDS)[number];

export const milestoneStatusLabel: Record<MilestoneStatus, string> = { PLANNED: "Planned", IN_PROGRESS: "In progress", DONE: "Done", CANCELLED: "Cancelled" };
export const milestoneKindLabel: Record<MilestoneKind, string> = { INTERNAL: "Internal checkpoint", CLIENT: "Client delivery" };
export const milestoneKindShort: Record<MilestoneKind, string> = { INTERNAL: "Internal", CLIENT: "Client delivery" };

/** Days before the due date when "due soon" starts (and the broadcast goes out). */
export const DUE_SOON_DAYS = 3;

export const isClosedMilestone = (s: MilestoneStatus) => s === "DONE" || s === "CANCELLED";

/**
 * One word for where a milestone stands, in this order of importance:
 * done / cancelled → late → at risk → due soon → in progress / planned.
 */
export type MilestoneHealth = "done" | "cancelled" | "late" | "at_risk" | "due_soon" | "in_progress" | "planned";

export function milestoneHealth(m: { status: MilestoneStatus; atRisk: boolean; dueOn: string | null }, today: string): MilestoneHealth {
  if (m.status === "DONE") return "done";
  if (m.status === "CANCELLED") return "cancelled";
  const days = m.dueOn ? dayDiff(today, m.dueOn) : null;
  if (days !== null && days < 0) return "late";
  if (m.atRisk) return "at_risk";
  if (days !== null && days <= DUE_SOON_DAYS) return "due_soon";
  return m.status === "IN_PROGRESS" ? "in_progress" : "planned";
}

export const healthLabel: Record<MilestoneHealth, string> = {
  done: "Done",
  cancelled: "Cancelled",
  late: "Late",
  at_risk: "At risk",
  due_soon: "Due soon",
  in_progress: "In progress",
  planned: "Planned",
};
export const healthTone: Record<MilestoneHealth, Tone> = {
  done: "success",
  cancelled: "neutral",
  late: "danger",
  at_risk: "warning",
  due_soon: "warning",
  in_progress: "accent",
  planned: "neutral",
};

/** Whole days from `from` to `to` (both YYYY-MM-DD); negative when `to` is earlier. */
export function dayDiff(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** "12 days left", "due today", "3 days late". */
export function dueText(dueOn: string | null, today: string): string | null {
  if (!dueOn) return null;
  const d = dayDiff(today, dueOn);
  if (d === 0) return "Due today";
  if (d === 1) return "Due tomorrow";
  if (d > 1) return `${d} days left`;
  return d === -1 ? "1 day late" : `${-d} days late`;
}

/**
 * Progress counts closed tickets (done; rejected ones drop out of the scope) and ticked "done when" items.
 * Requirements are shown separately: they are the client's view of the same work.
 */
export function milestoneProgress(c: { ticketsDone: number; ticketsOpen: number; checksDone: number; checksTotal: number }) {
  const done = c.ticketsDone + c.checksDone;
  const total = c.ticketsDone + c.ticketsOpen + c.checksTotal;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

// ── Inputs ─────────────────────────────────────────────────────────────────

const uuidOrNone = z
  .string()
  .optional()
  .transform((v) => (v && v !== "none" ? v : null))
  .refine((v) => v === null || /^[0-9a-f-]{36}$/i.test(v), "Invalid selection.");

export const milestoneInput = z
  .object({
    title: reqStr("Milestone", 200),
    goal: optStr(2000),
    kind: z.enum(MILESTONE_KINDS).default("INTERNAL"),
    ownerId: uuidOrNone,
    startOn: optDate,
    dueOn: optDate,
    /** One "done when" item per line (create only). */
    checks: optStr(4000),
  })
  .refine((v) => !v.startOn || !v.dueOn || v.startOn <= v.dueOn, { path: ["dueOn"], message: "The due date can't be before the start." });

export const milestoneEditInput = z.object({
  title: reqStr("Milestone", 200),
  goal: optStr(2000),
  kind: z.enum(MILESTONE_KINDS).default("INTERNAL"),
  ownerId: uuidOrNone,
  startOn: optDate,
});

export const rescheduleInput = z.object({
  dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the new due date."),
  reason: optStr(1000),
});

export const riskInput = z.object({ atRisk: z.boolean(), note: optStr(1000) });

/** Where open tickets go when a milestone closes: another milestone of the project, or none. */
export const closeInput = z.object({
  note: optStr(2000),
  moveTo: uuidOrNone,
});

export const reasonInput = z.object({ reason: reqStr("Reason", 1000) });

export const checkInput = z.object({ title: reqStr("Item", 300) });

/** Lines of a "done when" textarea → checklist items. */
export function splitChecks(text: string | null | undefined): string[] {
  return (text ?? "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•]|\[ ?\]|\d+[.)])\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 50);
}

/** What changed, for broadcasts (outbox `milestone.changed`). */
export const MILESTONE_CHANGES = ["started", "due_soon", "overdue", "rescheduled", "at_risk", "back_on_track", "done", "cancelled", "reopened"] as const;
export type MilestoneChange = (typeof MILESTONE_CHANGES)[number];
