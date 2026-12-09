import "server-only";
import { db } from "@/platform/db";
import { audit } from "@/platform/audit";
import { emit } from "@/platform/events/outbox";
import { dateOnly, toISODate, todayISO } from "@/platform/lib/dates";
import { DUE_SOON_DAYS, dayDiff } from "./schema";

const RUNNING_PROJECT = { status: { in: ["LEAD", "QUOTED", "ACTIVE"] as ("LEAD" | "QUOTED" | "ACTIVE")[] } };

/**
 * Daily milestone upkeep, run by the cron (idempotent, cheap to repeat):
 * - planned milestones whose start date has come are started,
 * - "due in 3 days" and "overdue" go out once per due date (moving the date re-arms them).
 * Projects on hold or finished are left alone.
 */
export async function milestoneSweep(today = todayISO()) {
  const day = dateOnly(today);
  let started = 0;
  let dueSoon = 0;
  let overdue = 0;

  const toStart = await db.projectMilestone.findMany({ where: { status: "PLANNED", startOn: { lte: day }, project: RUNNING_PROJECT }, select: { id: true, title: true } });
  for (const m of toStart) {
    await db.$transaction(async (tx) => {
      const res = await tx.projectMilestone.updateMany({ where: { id: m.id, status: "PLANNED" }, data: { status: "IN_PROGRESS", startedAt: new Date() } });
      if (!res.count) return;
      await audit(tx, null, { action: "milestone.start", entity: "milestone", entityId: m.id, summary: `Milestone started (start date reached): ${m.title}` });
      await emit(tx, "milestone.changed", { milestoneId: m.id, change: "started", byUserId: null, note: null, from: null, to: null });
      started++;
    });
  }

  const soonEdge = dateOnly(new Date(day.getTime() + DUE_SOON_DAYS * 86_400_000).toISOString().slice(0, 10));
  const active = await db.projectMilestone.findMany({
    where: { status: { in: ["PLANNED", "IN_PROGRESS"] }, dueOn: { not: null, lte: soonEdge }, project: RUNNING_PROJECT },
    select: { id: true, dueOn: true, dueSoonSentFor: true, overdueSentFor: true },
  });
  for (const m of active) {
    const due = toISODate(m.dueOn)!;
    const days = dayDiff(today, due);
    if (days < 0 && toISODate(m.overdueSentFor) !== due) {
      await db.$transaction(async (tx) => {
        const res = await tx.projectMilestone.updateMany({ where: { id: m.id, OR: [{ overdueSentFor: null }, { overdueSentFor: { not: m.dueOn! } }] }, data: { overdueSentFor: m.dueOn } });
        if (res.count) await emit(tx, "milestone.changed", { milestoneId: m.id, change: "overdue", byUserId: null, note: null, from: null, to: due });
      });
      overdue++;
    } else if (days >= 0 && toISODate(m.dueSoonSentFor) !== due) {
      await db.$transaction(async (tx) => {
        const res = await tx.projectMilestone.updateMany({ where: { id: m.id, OR: [{ dueSoonSentFor: null }, { dueSoonSentFor: { not: m.dueOn! } }] }, data: { dueSoonSentFor: m.dueOn } });
        if (res.count) await emit(tx, "milestone.changed", { milestoneId: m.id, change: "due_soon", byUserId: null, note: null, from: null, to: due });
      });
      dueSoon++;
    }
  }
  return { started, dueSoon, overdue };
}
