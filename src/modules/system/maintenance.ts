import "server-only";
import { db } from "@/platform/db";
import type { Prisma } from "@/generated/prisma/client";
import { removeUnusedUploads } from "@/modules/research/service";

const DAY = 24 * 60 * 60_000;

/** How long finished work is kept. The audit trail, ledger and other records are never cleaned up. */
export const RETENTION = {
  sentEventsDays: 30,
  readNotificationsDays: 180,
};

export async function readSetting<T>(key: string): Promise<T | null> {
  const row = await db.systemSetting.findUnique({ where: { key } });
  return (row?.value as T | undefined) ?? null;
}

export async function writeSetting(key: string, value: Prisma.InputJsonValue) {
  await db.systemSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

export type TickRecord = { at: string; dispatched: number; reminded: number; milestones?: { started: number; dueSoon: number; overdue: number } | null; cleaned: Record<string, number> | null; ms: number };

/**
 * Removes expired and finished rows that only grow: expired sign-in sessions and reset tokens, old rate-limit
 * counters, delivered outbox events, long-read notifications and research uploads that never became part of a post. Runs at most once an hour (called by the cron).
 */
export async function housekeeping(now = new Date()): Promise<Record<string, number> | null> {
  const last = await readSetting<{ at: string }>("maintenance.lastRun");
  if (last && now.getTime() - new Date(last.at).getTime() < 60 * 60_000) return null;
  await writeSetting("maintenance.lastRun", { at: now.toISOString() });

  const [uploads, sessions, verifications, rateLimits, events, notifications] = await Promise.all([
    removeUnusedUploads(new Date(now.getTime() - DAY)),
    db.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.verification.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.rateLimit.deleteMany({ where: { lastRequest: { lt: BigInt(now.getTime() - DAY) } } }),
    db.outboxEvent.deleteMany({ where: { processedAt: { lt: new Date(now.getTime() - RETENTION.sentEventsDays * DAY) } } }),
    db.notification.deleteMany({ where: { readAt: { lt: new Date(now.getTime() - RETENTION.readNotificationsDays * DAY) } } }),
  ]);
  const cleaned = { uploads, sessions: sessions.count, verifications: verifications.count, rateLimits: rateLimits.count, events: events.count, notifications: notifications.count };
  if (Object.values(cleaned).some(Boolean)) console.info("[maintenance] cleaned", JSON.stringify(cleaned));
  return cleaned;
}
