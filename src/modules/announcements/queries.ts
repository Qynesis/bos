import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import type { Prisma } from "@/generated/prisma/client";
import { dateOnly, todayISO, toISODate } from "@/platform/lib/dates";
import { audienceWhere, canManageAnnouncement } from "./service";
import type { Audience } from "./schema";
import { projectVisibility } from "@/modules/projects/queries";

/** Announcements addressed to the person (live audience rules), not withdrawn. */
async function mineWhere(actor: Actor): Promise<Prisma.AnnouncementWhereInput> {
  const me = actor.employeeId ? await db.employee.findUnique({ where: { id: actor.employeeId }, select: { departmentId: true, status: true } }) : null;
  if (!me || me.status === "EXITED") return { id: { in: [] } };
  const or: Prisma.AnnouncementWhereInput[] = [{ audience: "EVERYONE" }, { audience: "PROJECT", projectId: { in: [...actor.access.memberProjectIds] } }];
  if (me.departmentId) or.push({ audience: "DEPARTMENT", departmentId: me.departmentId });
  return { OR: or };
}

/** What the person can list: their own audience, plus everything they could post (to follow up on read receipts). */
async function visibleWhere(actor: Actor): Promise<Prisma.AnnouncementWhereInput> {
  if (actor.can("announcements.post")) return {};
  const projectPosts = [...actor.access.projects.entries()].filter(([, s]) => s.has("announcements.post")).map(([id]) => id);
  return { OR: [await mineWhere(actor), { authorId: actor.userId }, ...(projectPosts.length ? [{ projectId: { in: projectPosts } }] : [])] };
}

const listSelect = (userId: string) =>
  ({
    id: true,
    title: true,
    body: true,
    audience: true,
    departmentId: true,
    projectId: true,
    pinnedUntil: true,
    requireAck: true,
    authorId: true,
    withdrawnAt: true,
    createdAt: true,
    author: { select: { name: true } },
    department: { select: { name: true } },
    project: { select: { id: true, name: true, code: true } },
    reads: { where: { userId }, select: { seenAt: true, ackAt: true } },
    _count: { select: { reads: true } },
  }) satisfies Prisma.AnnouncementSelect;

type ListRow = Prisma.AnnouncementGetPayload<{ select: ReturnType<typeof listSelect> }>;

function toItem(actor: Actor, a: ListRow, today: string) {
  const mine = a.reads[0];
  const pinned = Boolean(a.pinnedUntil && toISODate(a.pinnedUntil)! >= today && !a.withdrawnAt);
  return {
    id: a.id,
    title: a.title,
    excerpt: a.body.length > 220 ? `${a.body.slice(0, 220).trimEnd()}…` : a.body,
    audience: a.audience as Audience,
    department: a.department,
    project: a.project,
    pinned,
    pinnedUntil: toISODate(a.pinnedUntil),
    requireAck: a.requireAck,
    author: a.author.name,
    mineAuthor: a.authorId === actor.userId,
    withdrawn: Boolean(a.withdrawnAt),
    at: a.createdAt.toISOString(),
    seen: Boolean(mine),
    acked: Boolean(mine?.ackAt),
    manage: canManageAnnouncement(actor, { audience: a.audience as Audience, projectId: a.projectId, authorId: a.authorId }),
  };
}
export type AnnouncementItem = ReturnType<typeof toItem>;

export async function listAnnouncements(actor: Actor, opts: { take?: number } = {}) {
  const where = await visibleWhere(actor);
  const rows = await db.announcement.findMany({ where, orderBy: { createdAt: "desc" }, take: opts.take ?? 200, select: listSelect(actor.userId) });
  const today = todayISO();
  const items = rows.map((a) => toItem(actor, a, today)).filter((a) => !a.withdrawn || a.manage);
  // Pinned first, then newest.
  return items.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.at.localeCompare(a.at));
}

/**
 * For the home screen banner: pinned announcements and ones still waiting for the person's "Got it".
 * Their own posts are left out.
 */
export async function bannerAnnouncements(actor: Actor) {
  const today = todayISO();
  const since = new Date(Date.now() - 60 * 86_400_000);
  const rows = await db.announcement.findMany({
    where: {
      AND: [
        await mineWhere(actor),
        { withdrawnAt: null, authorId: { not: actor.userId }, createdAt: { gte: since } },
        { OR: [{ pinnedUntil: { gte: dateOnly(today) } }, { requireAck: true, reads: { none: { userId: actor.userId, ackAt: { not: null } } } }] },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: listSelect(actor.userId),
  });
  return rows.map((a) => toItem(actor, a, today));
}

/** Unread count for the sidebar: announcements addressed to me that I haven't opened (last 60 days). */
export async function unreadAnnouncements(actor: Actor) {
  const since = new Date(Date.now() - 60 * 86_400_000);
  return db.announcement.count({
    where: { AND: [await mineWhere(actor), { withdrawnAt: null, authorId: { not: actor.userId }, createdAt: { gte: since }, reads: { none: { userId: actor.userId } } }] },
  });
}

/** One announcement, with read receipts for the people who manage it. Null when the person can't see it. */
export async function getAnnouncement(actor: Actor, id: string) {
  const a = await db.announcement.findUnique({ where: { id }, select: { ...listSelect(actor.userId), withdrawnById: true } });
  if (!a) return null;
  const today = todayISO();
  const item = toItem(actor, a, today);
  const inAudience = (await db.user.count({ where: { AND: [{ id: actor.userId }, audienceWhere(a as never)] } })) > 0;
  if (!item.manage && !inAudience) return null;
  if (a.withdrawnAt && !item.manage) return null;
  let receipts: { id: string; name: string; seenAt: string | null; ackAt: string | null }[] | null = null;
  if (item.manage) {
    const people = await db.user.findMany({
      where: audienceWhere({ audience: a.audience as Audience, departmentId: a.departmentId, projectId: a.projectId }),
      orderBy: { name: "asc" },
      select: { id: true, name: true, announcementReads: { where: { announcementId: id }, select: { seenAt: true, ackAt: true } } },
    });
    receipts = people
      .filter((p) => p.id !== a.authorId)
      .map((p) => ({ id: p.id, name: p.name, seenAt: p.announcementReads[0]?.seenAt.toISOString() ?? null, ackAt: p.announcementReads[0]?.ackAt?.toISOString() ?? null }));
  }
  const withdrawnBy = a.withdrawnById ? await db.user.findUnique({ where: { id: a.withdrawnById }, select: { name: true } }) : null;
  return { ...item, body: a.body, inAudience, receipts, withdrawnAt: a.withdrawnAt?.toISOString() ?? null, withdrawnBy: withdrawnBy?.name ?? null };
}
export type AnnouncementDetail = NonNullable<Awaited<ReturnType<typeof getAnnouncement>>>;

/** Audiences the person can post to. */
export async function postOptions(actor: Actor) {
  const company = actor.can("announcements.post");
  const projectIds = company ? null : [...actor.access.projects.entries()].filter(([, s]) => s.has("announcements.post")).map(([id]) => id);
  const [departments, projects] = await Promise.all([
    company ? db.department.findMany({ where: { archived: false }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    db.project.findMany({
      where: { AND: [projectVisibility(actor), { status: { in: ["LEAD", "QUOTED", "ACTIVE", "ON_HOLD"] } }, projectIds ? { id: { in: projectIds } } : {}] },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
  ]);
  return { company, departments, projects };
}
export type PostOptions = Awaited<ReturnType<typeof postOptions>>;
