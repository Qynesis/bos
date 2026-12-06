import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { audit } from "@/platform/audit";
import { dispatchSoon, emit } from "@/platform/events/outbox";
import { AppError, ForbiddenError, NotFoundError } from "@/platform/errors";
import { channelAccess } from "./access";
import { channelInput, messageInput } from "./schema";

function requireManager(actor: Actor) {
  actor.require("messages.use");
  if (!actor.can("messages.channels.manage")) throw new ForbiddenError("Only HR and admins create and manage channels.");
}

async function activeUserIds(ids: string[]) {
  const users = await db.user.findMany({ where: { id: { in: ids }, disabledAt: null }, select: { id: true } });
  return users.map((u) => u.id);
}

export async function createChannel(actor: Actor, raw: Record<string, unknown>, memberIds: string[]) {
  requireManager(actor);
  const input = channelInput.parse({ ...raw, formal: raw.formal === "on" || raw.formal === true });
  const members = await activeUserIds([...new Set([...memberIds, actor.userId])]);
  return db.$transaction(async (tx) => {
    const ch = await tx.channel.create({
      data: { kind: "GROUP", name: input.name, description: input.description ?? null, formal: input.formal, postPolicy: input.postPolicy, createdById: actor.userId },
    });
    await tx.channelMember.createMany({ data: members.map((userId) => ({ channelId: ch.id, userId, role: userId === actor.userId ? "ADMIN" : "MEMBER", addedById: actor.userId })) });
    await audit(tx, actor.userId, {
      action: "channel.create",
      entity: "channel",
      entityId: ch.id,
      summary: `Created ${input.formal ? "formal " : ""}channel “${ch.name}” with ${members.length} people`,
    });
    return ch;
  });
}

async function getManageable(actor: Actor, channelId: string) {
  const ch = await db.channel.findUnique({ where: { id: channelId } });
  if (!ch) throw new NotFoundError("Channel");
  const access = await channelAccess(actor, channelId);
  if (!access.admin) throw new ForbiddenError("Only this channel's admins can change it.");
  return ch;
}

export async function updateChannel(actor: Actor, channelId: string, raw: Record<string, unknown>) {
  const ch = await getManageable(actor, channelId);
  const input = channelInput.parse({ ...raw, formal: raw.formal === "on" || raw.formal === true });
  if (ch.formal && !input.formal) throw new AppError("A formal channel stays formal: its messages are an official record.", "CONFLICT");
  if (ch.kind !== "GROUP" && input.name !== ch.name && ch.kind === "PROJECT") throw new AppError("Project channels are named after their project.", "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.channel.update({ where: { id: channelId }, data: { name: input.name, description: input.description ?? null, formal: input.formal, postPolicy: input.postPolicy } });
    await audit(tx, actor.userId, { action: "channel.update", entity: "channel", entityId: channelId, summary: `Updated channel “${input.name}”${!ch.formal && input.formal ? " (now formal)" : ""}` });
  });
}

export async function setChannelArchived(actor: Actor, channelId: string, archived: boolean) {
  const ch = await getManageable(actor, channelId);
  if (ch.kind === "GENERAL") throw new AppError("The company channel can't be archived.", "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.channel.update({ where: { id: channelId }, data: { archivedAt: archived ? new Date() : null } });
    await audit(tx, actor.userId, { action: archived ? "channel.archive" : "channel.unarchive", entity: "channel", entityId: channelId, summary: `${archived ? "Archived" : "Reopened"} “${ch.name}”` });
  });
}

export async function addChannelMembers(actor: Actor, channelId: string, userIds: string[]) {
  const ch = await getManageable(actor, channelId);
  if (ch.kind !== "GROUP") throw new AppError("Company and project channels include people automatically.", "CONFLICT");
  const ids = await activeUserIds(userIds);
  if (!ids.length) return;
  await db.$transaction(async (tx) => {
    await tx.channelMember.createMany({ data: ids.map((userId) => ({ channelId, userId, addedById: actor.userId })), skipDuplicates: true });
    await audit(tx, actor.userId, { action: "channel.members.add", entity: "channel", entityId: channelId, summary: `Added ${ids.length} people to “${ch.name}”`, data: { userIds: ids } });
  });
}

export async function removeChannelMember(actor: Actor, channelId: string, userId: string) {
  const ch = await getManageable(actor, channelId);
  const admins = await db.channelMember.count({ where: { channelId, role: "ADMIN", userId: { not: userId } } });
  const target = await db.channelMember.findUnique({ where: { channelId_userId: { channelId, userId } } });
  if (!target) return;
  if (target.role === "ADMIN" && admins === 0 && !actor.can("messages.channels.manage")) throw new AppError("Make someone else an admin first.", "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.channelMember.delete({ where: { channelId_userId: { channelId, userId } } });
    await audit(tx, actor.userId, { action: "channel.members.remove", entity: "channel", entityId: channelId, summary: `Removed someone from “${ch.name}”`, data: { userId } });
  });
}

export async function setChannelRole(actor: Actor, channelId: string, userId: string, role: "MEMBER" | "ADMIN") {
  const ch = await getManageable(actor, channelId);
  await db.$transaction(async (tx) => {
    await tx.channelMember.update({ where: { channelId_userId: { channelId, userId } }, data: { role } });
    await audit(tx, actor.userId, { action: "channel.members.role", entity: "channel", entityId: channelId, summary: `${role === "ADMIN" ? "Made an admin" : "Removed admin"} in “${ch.name}”`, data: { userId, role } });
  });
}

/** Mentions: "@Name" or "@First" matching someone who can read the channel. */
async function findMentions(channelId: string, body: string, authorId: string) {
  if (!body.includes("@")) return [];
  const ch = await db.channel.findUnique({ where: { id: channelId }, select: { kind: true, projectId: true, members: { select: { userId: true } } } });
  if (!ch) return [];
  const where =
    ch.kind === "GROUP"
      ? { id: { in: ch.members.map((m) => m.userId) } }
      : ch.kind === "PROJECT"
        ? { employee: { projectMembers: { some: { projectId: ch.projectId!, removedAt: null } } } }
        : {};
  const users = await db.user.findMany({ where: { ...where, disabledAt: null, id: { not: authorId } }, select: { id: true, name: true } });
  const text = body.toLowerCase();
  return users
    .filter((u) => {
      const full = u.name.toLowerCase();
      const first = full.split(/\s+/)[0];
      return text.includes(`@${full}`) || new RegExp(`@${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(text);
    })
    .map((u) => u.id);
}

export async function postMessage(actor: Actor, channelId: string, raw: Record<string, unknown>) {
  const access = await channelAccess(actor, channelId);
  if (!access.read) throw new NotFoundError("Channel");
  if (!access.post) throw new ForbiddenError(access.reason ?? "You can't post here.");
  const input = messageInput.parse(raw);
  if (input.replyToId) {
    const parent = await db.message.findUnique({ where: { id: input.replyToId }, select: { channelId: true } });
    if (!parent || parent.channelId !== channelId) throw new AppError("The message you replied to isn't in this channel.", "INVALID");
  }
  const mentions = await findMentions(channelId, input.body, actor.userId);
  const m = await db.$transaction(async (tx) => {
    const m = await tx.message.create({ data: { channelId, authorId: actor.userId, body: input.body, replyToId: input.replyToId ?? null } });
    await tx.channel.update({ where: { id: channelId }, data: { updatedAt: new Date() } });
    await tx.channelRead.upsert({ where: { userId_channelId: { userId: actor.userId, channelId } }, create: { userId: actor.userId, channelId, lastReadAt: m.createdAt }, update: { lastReadAt: m.createdAt } });
    if (mentions.length) await emit(tx, "message.posted", { messageId: m.id, mentions });
    return m;
  });
  if (mentions.length) dispatchSoon();
  return { id: m.id, createdAt: m.createdAt.toISOString() };
}

export async function editMessage(actor: Actor, messageId: string, body: string) {
  const m = await db.message.findUnique({ where: { id: messageId }, include: { channel: { select: { formal: true } } } });
  if (!m || m.deletedAt) throw new NotFoundError("Message");
  if (m.authorId !== actor.userId) throw new ForbiddenError("You can only edit your own messages.");
  if (m.channel.formal) throw new AppError("Messages in formal channels can't be edited. Post a correction instead.", "CONFLICT");
  const input = messageInput.parse({ body });
  await db.message.update({ where: { id: messageId }, data: { body: input.body, editedAt: new Date() } });
}

export async function deleteMessage(actor: Actor, messageId: string) {
  const m = await db.message.findUnique({ where: { id: messageId }, include: { channel: { select: { formal: true, name: true } } } });
  if (!m || m.deletedAt) throw new NotFoundError("Message");
  const admin = (await channelAccess(actor, m.channelId)).admin;
  if (m.authorId !== actor.userId && !admin) throw new ForbiddenError("You can only delete your own messages.");
  if (m.channel.formal) throw new AppError("Messages in formal channels are kept as the record and can't be deleted.", "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.message.update({ where: { id: messageId }, data: { deletedAt: new Date() } });
    if (m.authorId !== actor.userId)
      await audit(tx, actor.userId, { action: "message.delete", entity: "channel", entityId: m.channelId, summary: `Deleted someone's message in “${m.channel.name}”` });
  });
}

export async function markRead(actor: Actor, channelId: string) {
  if (!(await channelAccess(actor, channelId)).read) return;
  const now = new Date();
  await db.channelRead.upsert({ where: { userId_channelId: { userId: actor.userId, channelId } }, create: { userId: actor.userId, channelId, lastReadAt: now }, update: { lastReadAt: now } });
}
