import "server-only";
import { db } from "@/platform/db";
import { NOT_SUPER_ADMIN } from "@/platform/authz/hidden";
import type { Actor } from "@/platform/auth/actor";
import { channelAccess, channelWhere } from "./access";
import type { Notice } from "./notices";

export type ChannelSummary = {
  id: string;
  kind: "GENERAL" | "PROJECT" | "GROUP";
  name: string;
  formal: boolean;
  announce: boolean;
  archived: boolean;
  projectCode: string | null;
  unread: number;
  last: { author: string; body: string; at: string; deleted: boolean } | null;
};

/** Channels the actor can read, with unread counts and the latest message, for the inbox list. */
export async function listChannels(actor: Actor): Promise<ChannelSummary[]> {
  const where = channelWhere(actor);
  if (!where) return [];
  const channels = await db.channel.findMany({
    where,
    select: {
      id: true,
      kind: true,
      name: true,
      formal: true,
      postPolicy: true,
      archivedAt: true,
      updatedAt: true,
      project: { select: { code: true } },
      messages: { orderBy: { createdAt: "desc" }, take: 1, select: { body: true, createdAt: true, deletedAt: true, notice: true, author: { select: { name: true } } } },
    },
  });
  if (!channels.length) return [];
  const ids = channels.map((c) => c.id);
  const unreadRows = await db.$queryRaw<{ channel_id: string; n: bigint }[]>`
    SELECT m.channel_id, count(*)::bigint AS n FROM messages m
    LEFT JOIN channel_reads r ON r.channel_id = m.channel_id AND r.user_id = ${actor.userId}
    WHERE m.channel_id = ANY(${ids}::uuid[]) AND m.deleted_at IS NULL AND m.author_id <> ${actor.userId}
      AND (r.last_read_at IS NULL OR m.created_at > r.last_read_at)
    GROUP BY m.channel_id`;
  const unread = new Map(unreadRows.map((r) => [r.channel_id, Number(r.n)]));
  const rank = { GENERAL: 0, PROJECT: 1, GROUP: 1 } as const;
  return channels
    .map((c) => {
      const m = c.messages[0];
      return {
        id: c.id,
        kind: c.kind,
        name: c.name,
        formal: c.formal,
        announce: c.postPolicy === "ADMINS",
        archived: Boolean(c.archivedAt),
        projectCode: c.project?.code ?? null,
        unread: c.archivedAt ? 0 : (unread.get(c.id) ?? 0),
        last: m ? { author: (m.notice as Notice | null)?.auto ? "BOS" : m.author.name, body: m.deletedAt ? "" : m.body.slice(0, 160), at: m.createdAt.toISOString(), deleted: Boolean(m.deletedAt) } : null,
        sortAt: (m?.createdAt ?? c.updatedAt).getTime(),
      };
    })
    .sort((a, b) => rank[a.kind] - rank[b.kind] || b.sortAt - a.sortAt)
    .map(({ sortAt: _s, ...c }) => c);
}

export type MessageDTO = {
  id: string;
  authorId: string;
  author: string;
  body: string;
  at: string;
  editedAt: string | null;
  deleted: boolean;
  replyTo: { id: string; author: string; body: string; deleted: boolean } | null;
  /** Automatic post (milestone update, announcement), shown as a card. */
  notice: Notice | null;
};

const messageSelect = {
  id: true,
  authorId: true,
  body: true,
  createdAt: true,
  editedAt: true,
  deletedAt: true,
  notice: true,
  author: { select: { name: true } },
  replyTo: { select: { id: true, body: true, deletedAt: true, author: { select: { name: true } } } },
} as const;

type Row = {
  id: string;
  authorId: string;
  body: string;
  createdAt: Date;
  editedAt: Date | null;
  deletedAt: Date | null;
  notice: unknown;
  author: { name: string };
  replyTo: { id: string; body: string; deletedAt: Date | null; author: { name: string } } | null;
};

function toDTO(m: Row): MessageDTO {
  return {
    id: m.id,
    authorId: m.authorId,
    author: m.author.name,
    body: m.deletedAt ? "" : m.body,
    at: m.createdAt.toISOString(),
    editedAt: m.editedAt?.toISOString() ?? null,
    deleted: Boolean(m.deletedAt),
    notice: (m.notice as Notice | null) ?? null,
    replyTo: m.replyTo ? { id: m.replyTo.id, author: m.replyTo.author.name, body: m.replyTo.deletedAt ? "" : m.replyTo.body.slice(0, 200), deleted: Boolean(m.replyTo.deletedAt) } : null,
  };
}

export const PAGE_SIZE = 50;

/**
 * Messages for one channel. `before`: an older page (scrolling back). `after`: everything created, edited or deleted
 * since that moment (polling). Returns null when the actor can't read the channel.
 */
export async function listMessages(actor: Actor, channelId: string, opts: { before?: string; after?: string } = {}) {
  // Polling cursor: the server clock minus an overlap, so a message committed while we read is never missed.
  const cursor = new Date(Date.now() - 5_000).toISOString();
  const access = await channelAccess(actor, channelId);
  if (!access.read) return null;
  if (opts.after) {
    const after = new Date(opts.after);
    if (Number.isNaN(after.getTime())) return { messages: [], hasMore: false, access, cursor };
    const rows = await db.message.findMany({
      where: { channelId, OR: [{ createdAt: { gt: after } }, { editedAt: { gt: after } }, { deletedAt: { gt: after } }] },
      orderBy: { createdAt: "asc" },
      take: 500,
      select: messageSelect,
    });
    return { messages: rows.map(toDTO), hasMore: false, access, cursor };
  }
  const before = opts.before ? new Date(opts.before) : undefined;
  const rows = await db.message.findMany({
    where: { channelId, ...(before && !Number.isNaN(before.getTime()) ? { createdAt: { lt: before } } : {}) },
    orderBy: { createdAt: "desc" },
    take: PAGE_SIZE + 1,
    select: messageSelect,
  });
  const hasMore = rows.length > PAGE_SIZE;
  return { messages: rows.slice(0, PAGE_SIZE).reverse().map(toDTO), hasMore, access, cursor };
}

export type ChannelMemberDTO = { userId: string; name: string; detail: string | null; role: "MEMBER" | "ADMIN" | null };

/** Channel facts for the conversation header and the info sheet. */
export async function getChannel(actor: Actor, channelId: string) {
  const access = await channelAccess(actor, channelId);
  if (!access.read) return null;
  const ch = await db.channel.findUniqueOrThrow({
    where: { id: channelId },
    include: { project: { select: { id: true, code: true, name: true } }, members: { include: { user: { select: { id: true, name: true, disabledAt: true, employee: { select: { designation: { select: { name: true } } } } } } } } },
  });
  let members: ChannelMemberDTO[];
  let audience: string;
  if (ch.kind === "GROUP") {
    members = ch.members
      .filter((m) => !m.user.disabledAt)
      .map((m) => ({ userId: m.userId, name: m.user.name, detail: m.user.employee?.designation?.name ?? null, role: m.role }))
      .sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === "ADMIN" ? -1 : 1));
    audience = `${members.length} ${members.length === 1 ? "member" : "members"}`;
  } else if (ch.kind === "PROJECT") {
    const team = await db.projectMember.findMany({
      where: { projectId: ch.projectId!, removedAt: null, employee: { user: { disabledAt: null } } },
      select: { employee: { select: { userId: true, user: { select: { name: true } } } }, role: { select: { name: true } } },
    });
    const seen = new Map<string, ChannelMemberDTO>();
    for (const t of team) {
      if (!t.employee.userId || !t.employee.user) continue;
      const prev = seen.get(t.employee.userId);
      seen.set(t.employee.userId, { userId: t.employee.userId, name: t.employee.user.name, detail: prev ? `${prev.detail}, ${t.role.name}` : t.role.name, role: null });
    }
    members = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
    audience = `Project team · ${members.length} ${members.length === 1 ? "person" : "people"}`;
  } else {
    const users = await db.user.findMany({
      where: { disabledAt: null, ...(actor.access.isSuperAdmin ? {} : NOT_SUPER_ADMIN) },
      select: { id: true, name: true, employee: { select: { designation: { select: { name: true } } } } },
      orderBy: { name: "asc" },
    });
    members = users.map((u) => ({ userId: u.id, name: u.name, detail: u.employee?.designation?.name ?? null, role: null }));
    audience = `Everyone · ${members.length} ${members.length === 1 ? "person" : "people"}`;
  }
  const read = await db.channelRead.findUnique({ where: { userId_channelId: { userId: actor.userId, channelId } }, select: { lastReadAt: true } });
  return {
    id: ch.id,
    kind: ch.kind,
    name: ch.name,
    description: ch.description,
    formal: ch.formal,
    postPolicy: ch.postPolicy,
    archived: Boolean(ch.archivedAt),
    project: ch.project,
    createdAt: ch.createdAt.toISOString(),
    members,
    audience,
    access,
    lastReadAt: read?.lastReadAt.toISOString() ?? null,
  };
}

export type ChannelDetail = NonNullable<Awaited<ReturnType<typeof getChannel>>>;

/** Active people who can be added to a group channel. */
export async function channelPeopleOptions() {
  const users = await db.user.findMany({
    where: { disabledAt: null, ...NOT_SUPER_ADMIN },
    select: { id: true, name: true, email: true, employee: { select: { designation: { select: { name: true } } } } },
    orderBy: { name: "asc" },
  });
  return users.map((u) => ({ id: u.id, name: u.name, detail: u.employee?.designation?.name ?? u.email }));
}

/** Plain-text transcript of a channel (formal record export). */
export async function channelTranscript(channelId: string) {
  const ch = await db.channel.findUniqueOrThrow({ where: { id: channelId }, select: { name: true, kind: true, formal: true, project: { select: { code: true, name: true } } } });
  const rows = await db.message.findMany({ where: { channelId }, orderBy: { createdAt: "asc" }, select: messageSelect });
  return { channel: ch, messages: rows.map(toDTO) };
}
