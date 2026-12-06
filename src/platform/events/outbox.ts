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

/** Processes pending events. Handlers must be idempotent: an event may run again after a crash. */
export async function dispatchOutbox(limit = 50): Promise<number> {
  await ensureHandlers();
  const events = await db.outboxEvent.findMany({
    where: { processedAt: null, attempts: { lt: 5 } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  let done = 0;
  for (const ev of events) {
    // Claim the event so parallel dispatchers (after() + cron) don't both run it.
    const claimed = await db.outboxEvent.updateMany({
      where: { id: ev.id, processedAt: null, attempts: ev.attempts },
      data: { attempts: { increment: 1 } },
    });
    if (claimed.count === 0) continue;
    try {
      for (const h of handlers.get(ev.type as EventType) ?? []) await h(ev.payload as never, { eventId: ev.id });
      await db.outboxEvent.update({ where: { id: ev.id }, data: { processedAt: new Date(), lastError: null } });
      done++;
    } catch (e) {
      console.error(`[outbox] ${ev.type} ${ev.id} failed`, e);
      await db.outboxEvent.update({ where: { id: ev.id }, data: { lastError: String(e).slice(0, 2000) } });
    }
  }
  return done;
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
