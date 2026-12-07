import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { audit } from "@/platform/audit";
import { AppError } from "@/platform/errors";
import { dateOnly, todayISO } from "@/platform/lib/dates";
import { reportInput, type ReportInput } from "./schema";

/** Dhaka calendar date `days` before today. */
export function dhakaDaysAgo(days: number) {
  const t = dateOnly(todayISO());
  return new Date(t.getTime() - days * 86400_000).toISOString().slice(0, 10);
}

/** A report can be written for today or yesterday (for people who finish after midnight). */
export function editableDates() {
  return [todayISO(), dhakaDaysAgo(1)];
}

export async function submitReport(actor: Actor, raw: ReportInput) {
  actor.require("reports.daily.submit");
  if (!actor.employeeId) throw new AppError("Your account isn't linked to a staff record. Ask HR to link it.");
  const input = reportInput.parse(raw);
  if (!editableDates().includes(input.date)) throw new AppError("You can only write today's or yesterday's report.", "INVALID", { date: "Choose today or yesterday." });

  const projectIds = [...new Set(input.items.map((i) => i.projectId).filter((x): x is string => Boolean(x)))];
  const ticketIds = [...new Set(input.items.map((i) => i.ticketId).filter((x): x is string => Boolean(x)))];
  const [projects, tickets] = await Promise.all([
    db.project.findMany({ where: { id: { in: projectIds } }, select: { id: true } }),
    db.ticket.findMany({ where: { id: { in: ticketIds } }, select: { id: true, projectId: true } }),
  ]);
  if (projects.length !== projectIds.length) throw new AppError("One of the projects no longer exists. Pick it again.");
  const ticketProject = new Map(tickets.map((t) => [t.id, t.projectId]));
  const items = input.items.map((i) => {
    if (i.ticketId && !ticketProject.has(i.ticketId)) throw new AppError("One of the tickets no longer exists. Pick it again.");
    const projectId = i.projectId ?? (i.ticketId ? ticketProject.get(i.ticketId) : undefined);
    if (i.ticketId && projectId !== ticketProject.get(i.ticketId)) throw new AppError("A ticket must belong to the project on the same row.");
    return { projectId: projectId ?? null, ticketId: i.ticketId ?? null, summary: i.summary, hours: i.hours ?? null, blockers: i.blockers ?? null };
  });
  const totalHours = items.reduce((s, i) => s + (i.hours ?? 0), 0);
  if (totalHours > 24) throw new AppError("The hours add up to more than 24.", "INVALID", { items: "Check the hours." });

  const employeeId = actor.employeeId;
  const date = dateOnly(input.date);
  return db.$transaction(async (tx) => {
    const existing = await tx.dailyReport.findUnique({ where: { employeeId_date: { employeeId, date } }, select: { id: true } });
    const report = existing
      ? await tx.dailyReport.update({ where: { id: existing.id }, data: { mood: input.mood ?? null, notes: input.notes ?? null } })
      : await tx.dailyReport.create({ data: { employeeId, date, mood: input.mood ?? null, notes: input.notes ?? null } });
    if (existing) await tx.dailyReportItem.deleteMany({ where: { reportId: report.id } });
    await tx.dailyReportItem.createMany({ data: items.map((i) => ({ ...i, reportId: report.id })) });
    await audit(tx, actor.userId, {
      action: existing ? "report.update" : "report.submit",
      entity: "daily_report",
      entityId: report.id,
      summary: `${existing ? "Updated" : "Submitted"} the daily report for ${input.date}`,
      data: { items: items.length, hours: totalHours },
    });
    return { id: report.id, updated: Boolean(existing) };
  });
}
