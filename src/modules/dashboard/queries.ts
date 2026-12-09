import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import type { Prisma } from "@/generated/prisma/client";
import { dateOnly, dhakaISO, todayISO } from "@/platform/lib/dates";
import { DEFAULT_CURRENCY } from "@/platform/money";
import { shellCounts } from "@/modules/notifications/queries";
import { browsable, viewWhere } from "@/modules/work/tickets-queries";
import { ACTIVE_TICKET_STATUSES } from "@/modules/work/ticket-schema";
import { listProjects, projectVisibility } from "@/modules/projects/queries";
import { OPEN_PROJECT_STATUSES } from "@/modules/projects/schema";
import { addDays, teamDay, weekStart } from "@/modules/reports/queries";
import { documentVisibility } from "@/modules/documents/queries";
import { financeOverview } from "@/modules/finance/queries";

/**
 * The home dashboard. Every section is computed only when the person may see it (null otherwise), using the same
 * visibility rules as the module pages it links to, so the dashboard never shows more than those pages would.
 */
export async function dashboard(actor: Actor) {
  const today = todayISO();
  const [focus, myTickets, deadlines, delivery, team, sales, finance] = await Promise.all([
    focusCounts(actor, today),
    myOpenTickets(actor),
    upcomingDeadlines(actor, today),
    deliveryStats(actor, today),
    actor.can("reports.daily.view_team") ? teamStats(actor, today) : null,
    salesStats(actor, today),
    actor.can("finance.view") ? financeStats(actor, today) : null,
  ]);
  return { today, focus, myTickets, deadlines, delivery, team, sales, finance };
}
export type Dashboard = Awaited<ReturnType<typeof dashboard>>;

// ───────── today ─────────

async function focusCounts(actor: Actor, today: string) {
  const mine = viewWhere(actor, "mine")!;
  const approvals = viewWhere(actor, "approvals");
  const [counts, myOpen, myLate, report, newRequests] = await Promise.all([
    shellCounts(actor),
    db.ticket.count({ where: mine }),
    db.ticket.count({ where: { AND: [mine, { dueOn: { lt: dateOnly(today) } }] } }),
    actor.employeeId && actor.can("reports.daily.submit")
      ? db.dailyReport.findUnique({ where: { employeeId_date: { employeeId: actor.employeeId, date: dateOnly(today) } }, select: { id: true } }).then((r) => Boolean(r))
      : null,
    actor.can("clients.view") ? db.intake.count({ where: { status: "NEW" } }) : null,
  ]);
  return {
    myOpen,
    myLate,
    approvals: approvals ? counts.approvals : null,
    messages: actor.can("messages.use") ? counts.messages : null,
    notifications: counts.notifications,
    /** true / false when the person files daily reports, null when they don't. */
    reportFiled: report,
    /** Friday is the weekend: no report is expected. */
    weekend: dateOnly(today).getUTCDay() === 5,
    newRequests,
  };
}

async function myOpenTickets(actor: Actor) {
  const rows = await db.ticket.findMany({
    where: viewWhere(actor, "mine")!,
    orderBy: [{ dueOn: { sort: "asc", nulls: "last" } }, { priority: "asc" }, { createdAt: "asc" }],
    take: 7,
    select: { id: true, number: true, title: true, status: true, kind: true, priority: true, dueOn: true, project: { select: { code: true, name: true } } },
  });
  return rows.map((t) => ({ ...t, key: `${t.project.code}-${t.number}` }));
}

/** Delivery dates and milestones in the next 30 days, plus anything already late, on open projects the person can see. */
async function upcomingDeadlines(actor: Actor, today: string) {
  const until = dateOnly(addDays(today, 30));
  const scope: Prisma.ProjectWhereInput = { AND: [projectVisibility(actor), { status: { in: OPEN_PROJECT_STATUSES } }] };
  const [projects, milestones] = await Promise.all([
    db.project.findMany({
      where: { AND: [scope, { OR: [{ internalDeliveryOn: { lte: until } }, { clientDeliveryOn: { lte: until } }] }] },
      select: { id: true, code: true, name: true, internalDeliveryOn: true, clientDeliveryOn: true, client: { select: { name: true } } },
    }),
    db.projectMilestone.findMany({
      where: { status: { in: ["PLANNED", "IN_PROGRESS"] }, dueOn: { lte: until }, project: scope },
      select: { id: true, title: true, dueOn: true, kind: true, atRisk: true, project: { select: { id: true, code: true, name: true } } },
    }),
  ]);
  type Item = { id: string; date: Date; what: string; project: { id: string; code: string; name: string }; client?: string; href: string; milestone?: { atRisk: boolean; client: boolean } };
  const items: Item[] = [];
  for (const p of projects) {
    const project = { id: p.id, code: p.code, name: p.name };
    if (p.internalDeliveryOn && p.internalDeliveryOn <= until) items.push({ id: `${p.id}:internal`, date: p.internalDeliveryOn, what: "Internal delivery", project, client: p.client.name, href: `/manage/projects/${p.id}` });
    if (p.clientDeliveryOn && p.clientDeliveryOn <= until) items.push({ id: `${p.id}:client`, date: p.clientDeliveryOn, what: "Delivery to client", project, client: p.client.name, href: `/manage/projects/${p.id}` });
  }
  for (const m of milestones)
    items.push({ id: m.id, date: m.dueOn!, what: m.title, project: m.project, href: `/manage/projects/${m.project.id}/milestones/${m.id}`, milestone: { atRisk: m.atRisk, client: m.kind === "CLIENT" } });
  items.sort((a, b) => a.date.getTime() - b.date.getTime());
  return { items: items.slice(0, 8), more: Math.max(0, items.length - 8) };
}

// ───────── delivery ─────────

const WEEKS = 12;

async function deliveryStats(actor: Actor, today: string) {
  const scope = browsable(actor);
  const everything = Object.keys(scope).length === 0;
  const firstWeek = addDays(weekStart(today), -7 * (WEEKS - 1));
  // Week boundaries are Dhaka calendar days; widen the query by a day and bucket by Dhaka date.
  const since = new Date(dateOnly(firstWeek).getTime() - 86400_000);
  const [byStatus, recent, projects, overdue] = await Promise.all([
    db.ticket.groupBy({ by: ["status"], where: { AND: [scope, { status: { in: ACTIVE_TICKET_STATUSES } }] }, _count: true }),
    db.ticket.findMany({
      where: { AND: [scope, { OR: [{ createdAt: { gte: since } }, { closedAt: { gte: since } }] }] },
      select: { createdAt: true, closedAt: true, status: true },
    }),
    listProjects(actor, { status: "open", scope: actor.can("projects.view_all") ? "all" : "mine" }),
    db.ticket.count({ where: { AND: [scope, { status: { in: ACTIVE_TICKET_STATUSES } }, { dueOn: { lt: dateOnly(today) } }] } }),
  ]);

  const weeks = Array.from({ length: WEEKS }, (_, i) => addDays(firstWeek, i * 7));
  const opened = new Map<string, number>();
  const closed = new Map<string, number>();
  for (const t of recent) {
    const o = weekStart(dhakaISO(t.createdAt));
    if (o >= firstWeek) opened.set(o, (opened.get(o) ?? 0) + 1);
    if (t.closedAt && t.status === "DONE") {
      const c = weekStart(dhakaISO(t.closedAt));
      if (c >= firstWeek) closed.set(c, (closed.get(c) ?? 0) + 1);
    }
  }
  const status = Object.fromEntries(byStatus.map((s) => [s.status, s._count])) as Record<string, number>;
  const open = ACTIVE_TICKET_STATUSES.reduce((s, k) => s + (status[k] ?? 0), 0);
  if (!everything && open === 0 && recent.length === 0 && projects.length === 0) return null;

  const active = projects
    .filter((p) => p.status === "ACTIVE" || p.status === "ON_HOLD")
    .sort((a, b) => (a.internalDeliveryOn?.getTime() ?? Infinity) - (b.internalDeliveryOn?.getTime() ?? Infinity));
  return {
    everything,
    open,
    overdue,
    byStatus: ACTIVE_TICKET_STATUSES.map((k) => ({ status: k, count: status[k] ?? 0 })),
    weeks: weeks.map((w) => ({ week: w, opened: opened.get(w) ?? 0, closed: closed.get(w) ?? 0 })),
    closedThisWeek: closed.get(weekStart(today)) ?? 0,
    projectCounts: { active: projects.filter((p) => p.status === "ACTIVE").length, pipeline: projects.filter((p) => p.status === "LEAD" || p.status === "QUOTED").length, onHold: projects.filter((p) => p.status === "ON_HOLD").length },
    projects: active.slice(0, 8).map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      status: p.status,
      client: p.client.name,
      internalDeliveryOn: p.internalDeliveryOn,
      clientDeliveryOn: p.clientDeliveryOn,
      openTickets: p._count.tickets,
      requirements: { done: p.requirements.length, total: p._count.requirements },
      team: p.members.length,
    })),
    moreProjects: Math.max(0, active.length - 8),
  };
}

// ───────── team ─────────

const TEAM_DAYS = 14;

async function teamStats(actor: Actor, today: string) {
  const first = addDays(today, -(TEAM_DAYS - 1));
  const [day, rows] = await Promise.all([
    teamDay(actor, today),
    db.$queryRaw<{ date: Date; reports: bigint; hours: string | null }[]>`
      SELECT r.date, count(DISTINCT r.id)::bigint AS reports, sum(i.hours)::text AS hours
      FROM daily_reports r LEFT JOIN daily_report_items i ON i.report_id = r.id
      WHERE r.date >= ${dateOnly(first)}::date AND r.date <= ${dateOnly(today)}::date
      GROUP BY r.date`,
  ]);
  const byDate = new Map(rows.map((r) => [r.date.toISOString().slice(0, 10), { reports: Number(r.reports), hours: Number(r.hours ?? 0) }]));
  const people = day.submitted.length + day.missing.length;
  return {
    people,
    filed: day.submitted.length,
    missing: day.missing.slice(0, 6),
    moreMissing: Math.max(0, day.missing.length - 6),
    hoursToday: day.hours,
    blockers: day.blockers.slice(0, 5),
    moreBlockers: Math.max(0, day.blockers.length - 5),
    days: Array.from({ length: TEAM_DAYS }, (_, i) => {
      const date = addDays(first, i);
      const v = byDate.get(date) ?? { reports: 0, hours: 0 };
      return { date, weekend: dateOnly(date).getUTCDay() === 5, ...v };
    }),
  };
}

// ───────── sales ─────────

const SALES_MONTHS = 6;

async function salesStats(actor: Actor, today: string) {
  const canDocs = actor.can("documents.view");
  const canClients = actor.can("clients.view");
  if (!canDocs && !canClients) return null;

  const [y, m] = today.split("-").map(Number);
  const monthStart = new Date(Date.UTC(y, m - 1, 1));
  const firstMonth = new Date(Date.UTC(y, m - SALES_MONTHS, 1));
  const ninetyDays = dateOnly(addDays(today, -90));

  const docScope = documentVisibility(actor);
  const [issued, waiting, recentQuotes, pipeline, leads] = await Promise.all([
    canDocs
      ? db.document.findMany({
          where: { AND: [docScope, { kind: { in: ["QUOTATION", "INVOICE"] }, status: { in: ["ISSUED", "ACCEPTED"] }, issuedAt: { gte: new Date(firstMonth.getTime() - 6 * 3600_000) } }] },
          select: { kind: true, currency: true, totalMinor: true, issuedAt: true },
        })
      : [],
    canDocs
      ? db.document.findMany({
          where: { AND: [docScope, { kind: "QUOTATION", status: "ISSUED" }] },
          orderBy: { issuedAt: "asc" },
          take: 6,
          select: { id: true, number: true, title: true, currency: true, totalMinor: true, issuedAt: true, client: { select: { name: true } } },
        })
      : [],
    canDocs ? db.document.groupBy({ by: ["status"], where: { AND: [docScope, { kind: "QUOTATION", issuedAt: { gte: ninetyDays } }] }, _count: true }) : [],
    canClients ? db.project.groupBy({ by: ["status"], where: { AND: [projectVisibility(actor), { status: { in: ["LEAD", "QUOTED"] } }] }, _count: true }) : [],
    canClients && actor.can("clients.internal.view")
      ? db.client.findMany({ where: { status: "LEAD", expectedValueMinor: { not: null } }, select: { expectedValueMinor: true, expectedCurrency: true, conversionChance: true } })
      : null,
  ]);

  // One currency for the chart and tiles: BDT unless nothing was issued in it.
  const currencies = [...new Set(issued.map((d) => d.currency))];
  const currency = currencies.includes(DEFAULT_CURRENCY) || currencies.length === 0 ? DEFAULT_CURRENCY : currencies[0];
  const months = Array.from({ length: SALES_MONTHS }, (_, i) => new Date(Date.UTC(y, m - SALES_MONTHS + i, 1)).toISOString().slice(0, 7));
  const quoted = new Map<string, number>();
  const invoiced = new Map<string, number>();
  let quotesThisMonth = 0;
  let invoicesThisMonth = 0;
  for (const d of issued) {
    if (!d.issuedAt) continue;
    const k = dhakaISO(d.issuedAt).slice(0, 7);
    if (k === months.at(-1)) {
      if (d.kind === "QUOTATION") quotesThisMonth++;
      else invoicesThisMonth++;
    }
    if (d.currency !== currency) continue;
    const map = d.kind === "QUOTATION" ? quoted : invoiced;
    map.set(k, (map.get(k) ?? 0) + Number(d.totalMinor));
  }
  const q = Object.fromEntries(recentQuotes.map((r) => [r.status, r._count])) as Record<string, number>;
  const decided = (q.ACCEPTED ?? 0) + (q.ISSUED ?? 0) + (q.VOID ?? 0);
  const p = Object.fromEntries(pipeline.map((r) => [r.status, r._count])) as Record<string, number>;
  const weighted = leads
    ?.filter((l) => (l.expectedCurrency ?? DEFAULT_CURRENCY) === DEFAULT_CURRENCY)
    .reduce((s, l) => s + Math.round((Number(l.expectedValueMinor) * (l.conversionChance ?? 50)) / 100), 0);

  return {
    canDocs,
    canClients,
    currency,
    otherCurrencies: currencies.filter((c) => c !== currency),
    thisMonth: { quoted: quoted.get(months.at(-1)!) ?? 0, invoiced: invoiced.get(months.at(-1)!) ?? 0, quotes: quotesThisMonth, invoices: invoicesThisMonth, since: monthStart.toISOString().slice(0, 10) },
    months: months.map((k) => ({ month: k, quoted: quoted.get(k) ?? 0, invoiced: invoiced.get(k) ?? 0 })),
    acceptance: { accepted: q.ACCEPTED ?? 0, waiting: q.ISSUED ?? 0, total: decided },
    waiting: waiting.map((d) => ({ id: d.id, number: d.number, title: d.title, client: d.client?.name ?? null, currency: d.currency, totalMinor: Number(d.totalMinor), issuedAt: d.issuedAt })),
    pipeline: { leads: p.LEAD ?? 0, quoted: p.QUOTED ?? 0 },
    weightedLeads: weighted ?? null,
    leadsCount: leads?.length ?? null,
  };
}

// ───────── finance ─────────

async function financeStats(actor: Actor, today: string) {
  const data = await financeOverview(actor, { from: `${today.slice(0, 7)}-01`, to: today });
  const cur = data.currencies.find((c) => c.currency === DEFAULT_CURRENCY) ?? data.currencies[0];
  if (!cur) return { empty: true as const };
  return {
    empty: false as const,
    currency: cur.currency,
    income: cur.income,
    expense: cur.expense,
    net: cur.net,
    receivable: cur.receivable,
    receivableCount: data.receivables.filter((r) => r.currency === cur.currency).length,
    months: cur.months.slice(-6),
    otherCurrencies: data.currencies.filter((c) => c.currency !== cur.currency).map((c) => c.currency),
  };
}
