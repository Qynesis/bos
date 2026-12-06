import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Who reads which channel (docs/03-architecture.md → Messaging):
 * - GENERAL (company-wide): everyone with messages.use.
 * - PROJECT: the project's current members, and people who can open every project.
 * - GROUP: its members. People with messages.channels.manage administer every group (and can read it).
 */
export function channelWhere(actor: Actor): Prisma.ChannelWhereInput | null {
  if (!actor.can("messages.use")) return null;
  if (actor.can("messages.channels.manage") && actor.can("projects.view_all")) return {};
  const or: Prisma.ChannelWhereInput[] = [{ kind: "GENERAL" }, { kind: "GROUP", members: { some: { userId: actor.userId } } }];
  if (actor.can("messages.channels.manage")) or.push({ kind: "GROUP" });
  if (actor.can("projects.view_all")) or.push({ kind: "PROJECT" });
  else or.push({ kind: "PROJECT", projectId: { in: [...actor.access.memberProjectIds] } });
  return { OR: or };
}

export async function visibleChannelIds(actor: Actor): Promise<string[]> {
  const where = channelWhere(actor);
  if (!where) return [];
  const rows = await db.channel.findMany({ where, select: { id: true } });
  return rows.map((r) => r.id);
}

export type ChannelAccess = { read: boolean; post: boolean; admin: boolean; reason?: string };

export async function channelAccess(actor: Actor, channelId: string): Promise<ChannelAccess> {
  const none = { read: false, post: false, admin: false };
  const where = channelWhere(actor);
  if (!where) return none;
  const ch = await db.channel.findFirst({
    where: { AND: [{ id: channelId }, where] },
    select: { kind: true, projectId: true, postPolicy: true, archivedAt: true, members: { where: { userId: actor.userId }, select: { role: true } } },
  });
  if (!ch) return none;
  const manager = actor.can("messages.channels.manage");
  const admin = manager || ch.members[0]?.role === "ADMIN";
  if (ch.archivedAt) return { read: true, post: false, admin, reason: "This channel is archived." };
  if (ch.postPolicy === "ADMINS" && !admin) return { read: true, post: false, admin, reason: "Only channel admins post here." };
  return { read: true, post: true, admin };
}

export async function canReadChannel(actor: Actor, channelId: string): Promise<boolean> {
  return (await channelAccess(actor, channelId)).read;
}
