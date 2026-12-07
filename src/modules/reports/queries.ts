import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { dateOnly, todayISO } from "@/platform/lib/dates";

const itemSelect = {
  id: true,
  summary: true,
  hours: true,
  blockers: true,
  project: { select: { id: true, code: true, name: true } },
  ticket: { select: { id: true, number: true, title: true, project: { select: { code: true } } } },
} as const;

type RawItem = {
  id: string;
  summary: string;
  hours: { toNumber(): number } | null;
  blockers: string | null;
  project: { id: string; code: string; name: string } | null;
  ticket: { id: string; number: number; title: string; project: { code: string } } | null;
};

function mapItem(i: RawItem) {
  return {
    id: i.id,
    summary: i.summary,
    hours: i.hours ? i.hours.toNumber() : null,
    blockers: i.blockers,
    project: i.project,
    ticket: i.ticket ? { id: i.ticket.id, key: `${i.ticket.project.code}-${i.ticket.number}`, title: i.ticket.title } : null,
  };
}
export type ReportItem = ReturnType<typeof mapItem>;

function iso(d: Date) {
  return d.toISOString().slice(0, 10);
}

export function addDays(isoDate: string, days: number) {
  return iso(new Date(dateOnly(isoDate).getTime() + days * 86400_000));
}

/** Monday of the week containing `isoDate`. */
export function weekStart(isoDate: string) {
  const d = dateOnly(isoDate);
  const dow = (d.getUTCDay() + 6) % 7;
  return addDays(isoDate, -dow);
}

/** Projects and open tickets the person can report on: their current projects and tickets assigned to them. */
export async function reportOptions(actor: Actor) {
  if (!actor.employeeId) return { projects: [], tickets: [] };
  const [members, tickets] = await Promise.all([
    db.projectMember.findMany({
      where: { employeeId: actor.employeeId, removedAt: null, project: { status: { in: ["LEAD", "QUOTED", "ACTIVE", "ON_HOLD"] } } },
      select: { project: { select: { id: true, code: true, name: true } } },
    }),
    db.ticket.findMany({
      where: { assignees: { some: { employeeId: actor.employeeId } }, status: { notIn: ["DONE", "REJECTED"] } },
      orderBy: { updatedAt: "desc" },
      take: 100,
      select: { id: true, number: true, title: true, projectId: true, project: { select: { code: true, name: true } } },
    }),
  ]);
  const projects = new Map(members.map((m) => [m.project.id, m.project]));
  for (const t of tickets) if (!projects.has(t.projectId)) projects.set(t.projectId, { id: t.projectId, code: t.project.code, name: t.project.name });
  return {
    projects: [...projects.values()].sort((a, b) => a.code.localeCompare(b.code)),
    tickets: tickets.map((t) => ({ id: t.id, key: `${t.project.code}-${t.number}`, title: t.title, projectId: t.projectId })),
  };
}
export type ReportOptions = Awaited<ReturnType<typeof reportOptions>>;

export async function myReport(actor: Actor, date: string) {
  if (!actor.employeeId) return null;
  const r = await db.dailyReport.findUnique({ where: { employeeId_date: { employeeId: actor.employeeId, date: dateOnly(date) } }, include: { items: { select: itemSelect } } });
  return r ? { id: r.id, date: iso(r.date), mood: r.mood, notes: r.notes, submittedAt: r.submittedAt, updatedAt: r.updatedAt, items: r.items.map(mapItem) } : null;
}

/** The person's own recent reports plus a 6-week submission calendar. */
export async function myHistory(actor: Actor, days = 42) {
  if (!actor.employeeId) return { reports: [], from: todayISO(), streak: 0 };
  const from = addDays(todayISO(), -(days - 1));
  const rows = await db.dailyReport.findMany({
    where: { employeeId: actor.employeeId, date: { gte: dateOnly(from) } },
    orderBy: { date: "desc" },
    include: { items: { select: itemSelect } },
  });
  const reports = rows.map((r) => ({ id: r.id, date: iso(r.date), mood: r.mood, notes: r.notes, submittedAt: r.submittedAt, items: r.items.map(mapItem) }));
  // Streak: consecutive working days (Friday off) with a report, counting back from today or yesterday.
  const have = new Set(reports.map((r) => r.date));
  let streak = 0;
  let d = have.has(todayISO()) ? todayISO() : addDays(todayISO(), -1);
  for (let i = 0; i < days; i++) {
    const isFriday = dateOnly(d).getUTCDay() === 5;
    if (have.has(d)) streak++;
    else if (!isFriday) break;
    d = addDays(d, -1);
  }
  return { reports, from, streak };
}

async function teamPeople() {
  return db.employee.findMany({
    where: { status: { not: "EXITED" }, userId: { not: null }, user: { disabledAt: null } },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, code: true, designation: { select: { name: true } }, department: { select: { id: true, name: true } } },
  });
}

/** Everyone's report for one day, and who hasn't written one. */
export async function teamDay(actor: Actor, date: string, f: { department?: string; project?: string } = {}) {
  actor.require("reports.daily.view_team");
  const people = (await teamPeople()).filter((p) => !f.department || p.department?.id === f.department);
  const reports = await db.dailyReport.findMany({
    where: { date: dateOnly(date), employeeId: { in: people.map((p) => p.id) }, ...(f.project ? { items: { some: { projectId: f.project } } } : {}) },
    include: { items: { select: itemSelect } },
  });
  const byPerson = new Map(reports.map((r) => [r.employeeId, r]));
  const rows = people.map((p) => {
    const r = byPerson.get(p.id);
    return {
      person: { id: p.id, name: p.fullName, code: p.code, designation: p.designation?.name ?? null, department: p.department?.name ?? null },
      report: r ? { id: r.id, mood: r.mood, notes: r.notes, submittedAt: r.submittedAt, items: r.items.map(mapItem) } : null,
    };
  });
  const submitted = rows.filter((r) => r.report);
  return {
    submitted,
    missing: f.project ? [] : rows.filter((r) => !r.report).map((r) => r.person),
    hours: submitted.reduce((s, r) => s + r.report!.items.reduce((a, i) => a + (i.hours ?? 0), 0), 0),
    blockers: submitted.flatMap((r) => r.report!.items.filter((i) => i.blockers).map((i) => ({ person: r.person.name, personId: r.person.id, item: i }))),
  };
}

/** Hours per person per day for one week (Monday to Sunday). */
export async function teamWeek(actor: Actor, start: string, f: { department?: string } = {}) {
  actor.require("reports.daily.view_team");
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const people = (await teamPeople()).filter((p) => !f.department || p.department?.id === f.department);
  const reports = await db.dailyReport.findMany({
    where: { date: { gte: dateOnly(days[0]), lte: dateOnly(days[6]) }, employeeId: { in: people.map((p) => p.id) } },
    select: { employeeId: true, date: true, items: { select: { hours: true } } },
  });
  const cell = new Map<string, number>();
  for (const r of reports) cell.set(`${r.employeeId}|${iso(r.date)}`, r.items.reduce((s, i) => s + (i.hours ? i.hours.toNumber() : 0), 0));
  return {
    days,
    rows: people.map((p) => ({
      id: p.id,
      name: p.fullName,
      designation: p.designation?.name ?? null,
      cells: days.map((d) => (cell.has(`${p.id}|${d}`) ? cell.get(`${p.id}|${d}`)! : null)),
    })),
  };
}

/** People who should get the evening reminder: active, can sign in, can submit, and haven't written today's report. */
export async function reminderTargets(date: string) {
  const people = await db.employee.findMany({
    where: { status: "ACTIVE", userId: { not: null }, user: { disabledAt: null }, dailyReports: { none: { date: dateOnly(date) } } },
    select: { userId: true },
  });
  return people.map((p) => p.userId!);
}

export async function teamFilterOptions() {
  const [departments, projects] = await Promise.all([
    db.department.findMany({ where: { archived: false }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.project.findMany({ where: { status: { in: ["ACTIVE", "ON_HOLD", "QUOTED"] } }, orderBy: { code: "desc" }, select: { id: true, code: true, name: true } }),
  ]);
  return { departments, projects };
}
