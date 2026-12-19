import "server-only";
import { after } from "next/server";
import { db, type Tx } from "@/platform/db";
import type { Prisma } from "@/generated/prisma/client";

/** Business events (docs/03-architecture.md → Events). Payloads carry ids, not snapshots. */
export type EventMap = {
  "employee.invited": { invitationId: string; url: string };
  "intake.submitted": { intakeId: string; clientId: string; via: "STAFF" | "LINK" };
  "project.created": { projectId: string };
  "project.member_assigned": { projectId: string; employeeId: string; roleName: string };
  "ticket.opened": { ticketId: string };
  "ticket.approved": { ticketId: string; byUserId: string };
  "ticket.rejected": { ticketId: string; reason: string; byUserId: string };
  "ticket.assigned": { ticketId: string; employeeIds: string[]; byUserId: string };
  "ticket.status_changed": { ticketId: string; status: string; byUserId: string };
  "ticket.commented": { ticketId: string; eventId: string; byUserId: string };
  "document.issued": { documentId: string; issueId: string };
  "document.accepted": { documentId: string };
  "ledger.recorded": { entryId: string };
  "message.posted": { messageId: string; mentions: string[] };
  "reports.daily_reminder": { date: string };
  /** A milestone moved (modules/milestones): broadcast to the project's team and its channel. byUserId null = the cron. */
  "milestone.changed": {
    milestoneId: string;
    change: "started" | "due_soon" | "overdue" | "rescheduled" | "at_risk" | "back_on_track" | "done" | "cancelled" | "reopened" | "owner_set";
    byUserId: string | null;
    note: string | null;
    from: string | null;
    to: string | null;
  };
  "announcement.posted": { announcementId: string };
  /** R&D (modules/research). */
  "research.posted": { entryId: string };
  "research.commented": { commentId: string };
  "research.finished": { projectId: string; byUserId: string };
  /** One email. Sent by the dispatcher so an SMTP outage means a retry, not a lost message. */
  "mail.send": { to: string; subject: string; html: string; text?: string };
};
export type EventType = keyof EventMap;

/** ctx.eventId is stable across retries: use it as a dedupe key for side effects. */
type Handler<T extends EventType> = (payload: EventMap[T], ctx: { eventId: string }) => Promise<void>;
const handlers = new Map<EventType, Handler<EventType>[]>();

export function on<T extends EventType>(type: T, handler: Handler<T>) {
  const list = handlers.get(type) ?? [];
  list.push(handler as Handler<EventType>);
  handlers.set(type, list);
}

/** Records an event inside the caller's transaction (transactional outbox). */
export async function emit<T extends EventType>(tx: Tx, type: T, payload: EventMap[T]) {
  await tx.outboxEvent.create({ data: { type, payload: payload as Prisma.InputJsonValue } });
}

let loaded: Promise<unknown> | null = null;
async function ensureHandlers() {
  loaded ??= import("@/modules/notifications/handlers");
  await loaded;
}

/** After this many failed runs an event is parked: Settings → System lists it with a "Try again" button. */
export const MAX_ATTEMPTS = 8;
/** A claimed event isn't picked up by another dispatcher for this long (covers a crash mid-run). */
const LEASE_MS = 5 * 60_000;

/** Wait before the next try after `attempts` failures: 1, 2, 4 … minutes, at most an hour (about 2 hours in all). */
export function backoffMs(attempts: number) {
  return Math.min(60, 2 ** Math.max(0, attempts - 1)) * 60_000;
}

/** Processes events that are due. Handlers must be idempotent: an event may run again after a crash. */
export async function dispatchOutbox(limit = 50): Promise<number> {
  await ensureHandlers();
  let done = 0;
  // A few rounds, so events written by handlers (e.g. the emails a notification queues) go out in the same run.
  for (let round = 0; round < 3 && done < limit; round++) {
    const ran = await dispatchBatch(limit - done);
    if (ran.tried === 0) break;
    done += ran.done;
  }
  return done;
}

async function dispatchBatch(limit: number): Promise<{ tried: number; done: number }> {
  const events = await db.outboxEvent.findMany({
    where: { processedAt: null, attempts: { lt: MAX_ATTEMPTS }, nextAttemptAt: { lte: new Date() } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  let done = 0;
  for (const ev of events) {
    // Claim the event so parallel dispatchers (after() + cron) don't both run it.
    const claimed = await db.outboxEvent.updateMany({
      where: { id: ev.id, processedAt: null, attempts: ev.attempts },
      data: { attempts: { increment: 1 }, nextAttemptAt: new Date(Date.now() + LEASE_MS) },
    });
    if (claimed.count === 0) continue;
    try {
      for (const h of handlers.get(ev.type as EventType) ?? []) await h(ev.payload as never, { eventId: ev.id });
      await db.outboxEvent.update({
        where: { id: ev.id },
        // Sent emails keep only the address and subject: the body may hold a one-time link.
        data: { processedAt: new Date(), lastError: null, ...(ev.type === "mail.send" ? { payload: redactMail(ev.payload) } : {}) },
      });
      done++;
    } catch (e) {
      console.error(`[outbox] ${ev.type} ${ev.id} failed (attempt ${ev.attempts + 1}/${MAX_ATTEMPTS})`, e);
      await db.outboxEvent.update({
        where: { id: ev.id },
        data: { lastError: String(e).slice(0, 2000), nextAttemptAt: new Date(Date.now() + backoffMs(ev.attempts + 1)) },
      });
    }
  }
  return { tried: events.length, done };
}

function redactMail(payload: Prisma.JsonValue): Prisma.InputJsonValue {
  const p = (payload ?? {}) as { to?: string; subject?: string };
  return { to: p.to ?? "", subject: p.subject ?? "", html: "", sent: true };
}

/** Puts a parked event (too many failures) back in line. */
export async function retryOutboxEvent(id: string) {
  await db.outboxEvent.updateMany({ where: { id, processedAt: null }, data: { attempts: 0, nextAttemptAt: new Date(), lastError: null } });
}

/** Dispatch right after the response is sent (cron is the safety net). */
export function dispatchSoon() {
  try {
    after(async () => {
      await dispatchOutbox().catch((e) => console.error("[outbox] dispatch failed", e));
    });
  } catch {
    // Outside a request scope (scripts/tests): the cron or the caller dispatches.
  }
}
