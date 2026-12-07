import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";

export const INBOX_LIMIT = 200;

/** The signed-in person's notifications, newest first. */
export async function listNotifications(actor: Actor, show: "unread" | "all") {
  const where = { userId: actor.userId, ...(show === "unread" ? { readAt: null } : {}) };
  const [rows, unread, total] = await Promise.all([
    db.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: INBOX_LIMIT, select: { id: true, type: true, title: true, body: true, url: true, readAt: true, createdAt: true } }),
    db.notification.count({ where: { userId: actor.userId, readAt: null } }),
    db.notification.count({ where: { userId: actor.userId } }),
  ]);
  return { rows, unread, total };
}

/** Only links inside BOS are followed, so a stored URL can never send someone to another site. */
export function safeInternalUrl(url: string | null | undefined) {
  return url && url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/\\") ? url : null;
}

/** Marks one of my notifications read and returns where it points. Someone else's id behaves like a missing one. */
export async function openNotification(actor: Actor, id: string) {
  const n = await db.notification.findFirst({ where: { id, userId: actor.userId }, select: { id: true, url: true, readAt: true } });
  if (!n) return null;
  if (!n.readAt) await db.notification.update({ where: { id: n.id }, data: { readAt: new Date() } });
  return { url: safeInternalUrl(n.url) };
}

export async function setNotificationRead(actor: Actor, id: string, read: boolean) {
  await db.notification.updateMany({ where: { id, userId: actor.userId }, data: { readAt: read ? new Date() : null } });
}

export async function markAllRead(actor: Actor) {
  const { count } = await db.notification.updateMany({ where: { userId: actor.userId, readAt: null }, data: { readAt: new Date() } });
  return { count };
}

/** Deletes my read notifications; unread ones stay. Notifications are personal, so this isn't audited. */
export async function clearRead(actor: Actor) {
  const { count } = await db.notification.deleteMany({ where: { userId: actor.userId, readAt: { not: null } } });
  return { count };
}
