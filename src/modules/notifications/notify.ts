import "server-only";
import { db } from "@/platform/db";
import { actionEmail, sendMail } from "@/platform/mail";
import { appUrl } from "@/platform/lib/tokens";

/** Notification types people can switch email off for (in-app always shows). */
export const EMAIL_TYPES = {
  "ticket.opened": "A ticket needs my approval",
  "ticket.assigned": "A ticket is assigned to me",
  "ticket.updated": "Updates on tickets I'm involved in",
  "project.member": "I'm added to a project",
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
  await db.notification.createMany({
    data: fresh.map((u) => ({ userId: u.id, type: input.type, title: input.title, body: input.body ?? null, url: input.url ?? null, dedupeKey: input.dedupeKey ?? null })),
    skipDuplicates: true,
  });
  if (input.email === false || !(input.type in EMAIL_TYPES)) return;
  for (const u of fresh) {
    const prefs = (u.preferences ?? {}) as { email?: Record<string, boolean> };
    if (prefs.email?.[input.type] === false) continue;
    await sendMail({
      to: u.email,
      subject: input.title,
      html: actionEmail({
        heading: input.title,
        intro: input.body ?? "",
        action: input.url ? { label: "Open in BOS", url: appUrl(input.url) } : undefined,
        outro: "You can choose which emails you get in Account → Notifications.",
      }),
    }).catch((e) => console.error("[notify] email failed", e));
  }
}
