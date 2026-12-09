import "server-only";
import { db } from "@/platform/db";
import type { Prisma } from "@/generated/prisma/client";

/** An automatic post in a channel (rendered as a card, kept in the formal record like any message). */
export type Notice = {
  type: "milestone" | "announcement";
  title: string;
  text?: string | null;
  /** In-app link, e.g. /manage/projects/…/milestones/…. */
  url: string;
  tone?: "neutral" | "accent" | "success" | "warning" | "danger";
  /** Posted by BOS itself (a date passed), not by a person's action. */
  auto?: boolean;
};

/**
 * Posts a notice once per dedupe key (outbox handlers may run twice). The author is the person who caused it,
 * or for automatic posts any account allowed to stand in (shown as "BOS").
 */
export async function postNotice(channelId: string, authorId: string, notice: Notice, dedupeKey: string) {
  const body = [notice.title, notice.text].filter(Boolean).join("\n");
  await db.$transaction(async (tx) => {
    const res = await tx.message.createMany({
      data: [{ channelId, authorId, body, notice: notice as unknown as Prisma.InputJsonValue, dedupeKey }],
      skipDuplicates: true,
    });
    if (res.count) await tx.channel.update({ where: { id: channelId }, data: { updatedAt: new Date() } });
  });
}

/** The company-wide channel, if there is one. */
export async function generalChannelId() {
  const ch = await db.channel.findFirst({ where: { kind: "GENERAL", archivedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true } });
  return ch?.id ?? null;
}
