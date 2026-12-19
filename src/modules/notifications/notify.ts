import "server-only";
import { db } from "@/platform/db";
import { actionEmail, queueMail } from "@/platform/mail";
import { appUrl } from "@/platform/lib/tokens";
import { dispatchSoon } from "@/platform/events/outbox";

/** Notification types people can switch email off for (in-app always shows). */
export const EMAIL_TYPES = {
  "ticket.opened": "A ticket needs my approval",
  "ticket.assigned": "A ticket is assigned to me",
  "ticket.updated": "Updates on tickets I'm involved in",
  "project.member": "I'm added to a project",
  "milestone.update": "Milestone updates on my projects",
  "research.update": "Replies on my research posts, and finished research",
  "announcement": "Announcements",
  "message.mention": "Someone mentions me in a message",
  "document.issued": "A quotation or invoice is issued",
  "report.reminder": "Daily report reminder",
} as const;
export type NotificationType = keyof typeof EMAIL_TYPES | "intake.new" | "ledger.recorded";

type Input = {
  type: NotificationType;
  title: string;
  body?: string;
  url?: string;
  email?: boolean;
  exclude?: string | null;
  /** Email even if the person turned this type off (announcements that ask for a "Got it"). */
  forceEmail?: boolean;
  /** Usually the outbox event id: makes the call idempotent per user. */
  dedupeKey?: string;
};

/**
 * In-app notification for each user (deduplicated), plus email when the type allows it and the person hasn't turned
 * it off in Account → Notifications. Called from outbox handlers, so it must tolerate running twice.
 */
export async function notify(userIds: (string | null | undefined)[], input: Input) {
  const ids = [...new Set(userIds.filter((x): x is string => Boolean(x) && x !== input.exclude))];
  if (!ids.length) return;
  const users = await db.user.findMany({ where: { id: { in: ids }, disabledAt: null }, select: { id: true, email: true, name: true, preferences: true } });
  if (!users.length) return;
  let fresh = users;
  if (input.dedupeKey) {
    const seen = await db.notification.findMany({ where: { dedupeKey: input.dedupeKey, userId: { in: users.map((u) => u.id) } }, select: { userId: true } });
    const done = new Set(seen.map((s) => s.userId));
    fresh = users.filter((u) => !done.has(u.id));
  }
  if (!fresh.length) return;
  const emailable = input.email !== false && input.type in EMAIL_TYPES;
  // In-app rows and queued emails commit together: a retry of the calling event finds them done and skips both.
  // Only people whose row was really inserted get an email, so two runs racing each other can't email twice.
  const mailTo = await db.$transaction(async (tx) => {
    const created = await tx.notification.createManyAndReturn({
      data: fresh.map((u) => ({ userId: u.id, type: input.type, title: input.title, body: input.body ?? null, url: input.url ?? null, dedupeKey: input.dedupeKey ?? null })),
      skipDuplicates: true,
      select: { userId: true },
    });
    if (!emailable) return [];
    const inserted = new Set(created.map((c) => c.userId));
    const to = fresh.filter((u) => inserted.has(u.id) && (input.forceEmail || ((u.preferences ?? {}) as { email?: Record<string, boolean> }).email?.[input.type] !== false));
    for (const u of to) {
      await queueMail(tx, {
        to: u.email,
        subject: input.title,
        html: actionEmail({
          heading: input.title,
          intro: input.body ?? "",
          action: input.url ? { label: "Open in BOS", url: appUrl(input.url) } : undefined,
          outro: "You can choose which emails you get in Account → Notifications.",
        }),
      });
    }
    return to;
  });
  // Emails go out with the dispatcher run that is already in progress or the next one (cron or after()).
  if (mailTo.length) dispatchSoon();
}
