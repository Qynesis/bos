import "server-only";
import { unreadAnnouncements } from "@/modules/announcements/queries";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { visibleChannelIds } from "@/modules/messaging/access";

/** Badge counts for the sidebar: unread notifications, unread messages, tickets waiting for my approval. */
export async function shellCounts(actor: Actor) {
  const [notifications, approvals, messages, announcements] = await Promise.all([
    db.notification.count({ where: { userId: actor.userId, readAt: null } }),
    countApprovals(actor),
    unreadMessages(actor),
    unreadAnnouncements(actor),
  ]);
  return { notifications, approvals, messages, announcements };
}

async function countApprovals(actor: Actor) {
  if (actor.can("tickets.approve")) return db.ticket.count({ where: { status: "OPEN" } });
  const projectIds = [...actor.access.projects.entries()].filter(([, s]) => s.has("tickets.approve")).map(([id]) => id);
  if (!projectIds.length) return 0;
  return db.ticket.count({ where: { status: "OPEN", projectId: { in: projectIds } } });
}

async function unreadMessages(actor: Actor) {
  if (!actor.can("messages.use")) return 0;
  const ids = await visibleChannelIds(actor);
  if (!ids.length) return 0;
  const rows = await db.$queryRaw<{ n: bigint }[]>`
    SELECT count(*)::bigint AS n FROM messages m
    LEFT JOIN channel_reads r ON r.channel_id = m.channel_id AND r.user_id = ${actor.userId}
    WHERE m.channel_id = ANY(${ids}::uuid[]) AND m.deleted_at IS NULL AND m.author_id <> ${actor.userId}
      AND (r.last_read_at IS NULL OR m.created_at > r.last_read_at)`;
  return Number(rows[0]?.n ?? 0);
}
