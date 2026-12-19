import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { ForbiddenError } from "@/platform/errors";
import { dateOnly, todayISO } from "@/platform/lib/dates";
import type { LedgerKind, Prisma } from "@/generated/prisma/client";
import { receivedFor } from "./ledger";
import type { ProjectKind } from "@/modules/projects/schema";

export const PAGE_SIZE = 100;

export type LedgerFilter = {
  q?: string;
  kind?: string; // income | expense | corrections
  category?: string;
  project?: string;
  person?: string;
  currency?: string;
  from?: string;
  to?: string;
  page?: string;
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;

function ledgerWhere(f: LedgerFilter): Prisma.LedgerEntryWhereInput {
  const and: Prisma.LedgerEntryWhereInput[] = [];
  if (f.kind === "income") and.push({ kind: "INCOME" });
  else if (f.kind === "expense") and.push({ kind: "EXPENSE" });
  else if (f.kind === "corrections") and.push({ kind: { in: ["REVERSAL", "ADJUSTMENT"] } });
  if (f.category && UUID.test(f.category)) and.push({ categoryId: f.category });
  if (f.project === "none") and.push({ projectId: null });
  else if (f.project && UUID.test(f.project)) and.push({ projectId: f.project });
  if (f.person && UUID.test(f.person)) and.push({ employeeId: f.person });
  if (f.currency && /^[A-Z]{3}$/.test(f.currency)) and.push({ currency: f.currency });
  if (f.from && ISO.test(f.from)) and.push({ occurredOn: { gte: dateOnly(f.from) } });
  if (f.to && ISO.test(f.to)) and.push({ occurredOn: { lte: dateOnly(f.to) } });
  const q = f.q?.trim();
  if (q) {
    const n = Number(q.replace(/^#/, ""));
    and.push({
      OR: [
        ...(Number.isInteger(n) && n > 0 && n < 2 ** 31 ? [{ entryNo: n }] : []),
        { description: { contains: q, mode: "insensitive" } },
        { reference: { contains: q, mode: "insensitive" } },
        { reason: { contains: q, mode: "insensitive" } },
        { client: { name: { contains: q, mode: "insensitive" } } },
        { project: { name: { contains: q, mode: "insensitive" } } },
        { project: { code: { contains: q, mode: "insensitive" } } },
        { employee: { fullName: { contains: q, mode: "insensitive" } } },
        { document: { number: { contains: q, mode: "insensitive" } } },
      ],
    });
  }
  return and.length ? { AND: and } : {};
}

export type LedgerRow = {
  id: string;
  entryNo: number;
  kind: LedgerKind;
  direction: "IN" | "OUT";
  amountMinor: number;
  currency: string;
  category: string;
  occurredOn: string;
  description: string;
  method: string | null;
  reference: string | null;
  project: { id: string; code: string; name: string } | null;
  client: string | null;
  employee: string | null;
  document: { id: string; number: string | null } | null;
  reversedBy: number | null;
  corrects: number | null;
  reverses: number | null;
  files: number;
};

export async function listEntries(actor: Actor, f: LedgerFilter) {
  if (!actor.can("finance.view")) throw new ForbiddenError();
  const where = ledgerWhere(f);
  const page = Math.max(1, Math.min(10_000, Number(f.page) || 1));
  const [rows, total, sums] = await Promise.all([
    db.ledgerEntry.findMany({
      where,
      orderBy: [{ occurredOn: "desc" }, { entryNo: "desc" }],
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      include: {
        category: { select: { name: true } },
        project: { select: { id: true, code: true, name: true } },
        client: { select: { name: true } },
        employee: { select: { fullName: true } },
        document: { select: { id: true, number: true } },
        reversedBy: { select: { entryNo: true } },
        corrects: { select: { entryNo: true } },
        reverses: { select: { entryNo: true } },
        _count: { select: { files: true } },
      },
    }),
    db.ledgerEntry.count({ where }),
    db.ledgerEntry.groupBy({ by: ["currency", "direction"], where, _sum: { amountMinor: true } }),
  ]);
  const totals = new Map<string, { in: number; out: number }>();
  for (const s of sums) {
    const t = totals.get(s.currency) ?? { in: 0, out: 0 };
    t[s.direction === "IN" ? "in" : "out"] += Number(s._sum.amountMinor ?? 0n);
    totals.set(s.currency, t);
  }
  return {
    page,
    total,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    totals: [...totals].map(([currency, t]) => ({ currency, ...t, net: t.in - t.out })),
    rows: rows.map(
      (r): LedgerRow => ({
        id: r.id,
        entryNo: r.entryNo,
        kind: r.kind,
        direction: r.direction,
        amountMinor: Number(r.amountMinor),
        currency: r.currency,
        category: r.category.name,
        occurredOn: r.occurredOn.toISOString().slice(0, 10),
        description: r.description,
        method: r.method,
        reference: r.reference,
        project: r.project,
        client: r.client?.name ?? null,
        employee: r.employee?.fullName ?? null,
        document: r.document,
        reversedBy: r.reversedBy?.entryNo ?? null,
        corrects: r.corrects?.entryNo ?? null,
        reverses: r.reverses?.entryNo ?? null,
        files: r._count.files,
      }),
    ),
  };
}

/** Every row of the filtered ledger for CSV export (capped). */
export async function exportEntries(actor: Actor, f: LedgerFilter) {
  if (!actor.can("finance.view")) throw new ForbiddenError();
  return db.ledgerEntry.findMany({
    where: ledgerWhere(f),
    orderBy: [{ occurredOn: "asc" }, { entryNo: "asc" }],
    take: 50_000,
    include: {
      category: { select: { name: true } },
      project: { select: { code: true, name: true } },
      client: { select: { name: true } },
      employee: { select: { fullName: true } },
      document: { select: { number: true } },
      reverses: { select: { entryNo: true } },
      corrects: { select: { entryNo: true } },
    },
  });
}

export async function ledgerOptions() {
  const [categories, projects, people, currencies, clients, invoices] = await Promise.all([
    db.ledgerCategory.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, key: true, name: true, direction: true, archived: true } }),
    db.project.findMany({ orderBy: { name: "asc" }, select: { id: true, code: true, name: true, currency: true, clientId: true, status: true } }),
    db.employee.findMany({ where: { status: { not: "EXITED" } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, payBasis: true } }),
    db.ledgerEntry.findMany({ distinct: ["currency"], select: { currency: true } }),
    db.client.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, code: true } }),
    db.document.findMany({ where: { kind: "INVOICE", status: { in: ["ISSUED", "ACCEPTED"] } }, orderBy: { issuedAt: "desc" }, take: 300, select: { id: true, number: true, currency: true, totalMinor: true, projectId: true, client: { select: { name: true } } } }),
  ]);
  const received = await receivedFor(invoices.map((i) => i.id));
  return {
    categories,
    projects,
    people,
    clients,
    currencies: currencies.map((c) => c.currency).sort(),
    // Only invoices with money still due can take a payment.
    invoices: invoices
      .map((i) => ({ id: i.id, number: i.number ?? "", currency: i.currency, clientName: i.client?.name ?? null, projectId: i.projectId, dueMinor: Number(i.totalMinor) - (received.get(i.id) ?? 0) }))
      .filter((i) => i.dueMinor > 0),
  };
}
export type LedgerOptions = Awaited<ReturnType<typeof ledgerOptions>>;

export async function getEntry(actor: Actor, id: string) {
  if (!actor.can("finance.view")) throw new ForbiddenError();
  const e = await db.ledgerEntry.findUnique({
    where: { id },
    include: {
      category: true,
      project: { select: { id: true, code: true, name: true } },
      client: { select: { id: true, name: true } },
      employee: { select: { id: true, fullName: true } },
      document: { select: { id: true, number: true, kind: true } },
      reverses: { select: { id: true, entryNo: true } },
      reversedBy: { select: { id: true, entryNo: true, reason: true, occurredOn: true } },
      corrects: { select: { id: true, entryNo: true } },
      corrections: { orderBy: { entryNo: "asc" }, select: { id: true, entryNo: true, kind: true, direction: true, amountMinor: true, reason: true, description: true, occurredOn: true, createdAt: true } },
      files: { orderBy: { createdAt: "asc" }, select: { id: true, name: true, size: true, mime: true, createdAt: true } },
    },
  });
  if (!e) return null;
  const users = await db.user.findMany({ where: { id: { in: [e.createdById] } }, select: { id: true, name: true } });
  let effective = Number(e.amountMinor);
  for (const c of e.corrections) if (c.kind === "ADJUSTMENT") effective += (c.direction === e.direction ? 1 : -1) * Number(c.amountMinor);
  if (e.reversedBy) effective = 0;
  return { ...e, amountMinor: Number(e.amountMinor), effectiveMinor: effective, createdBy: users[0]?.name ?? "Unknown", corrections: e.corrections.map((c) => ({ ...c, amountMinor: Number(c.amountMinor) })) };
}
export type EntryDetail = NonNullable<Awaited<ReturnType<typeof getEntry>>>;

// ───────── overview ─────────

type Bucket = { income: number; expense: number };

/** Income and expenses per currency for a date range, classified by category direction (reversals net out). */
export async function financeOverview(actor: Actor, range: { from: string; to: string }) {
  if (!actor.can("finance.view")) throw new ForbiddenError();
  const from = dateOnly(range.from);
  const to = dateOnly(range.to);
  const cats = new Map((await db.ledgerCategory.findMany({ select: { id: true, name: true, direction: true } })).map((c) => [c.id, c]));

  const byCat = await db.ledgerEntry.groupBy({ by: ["currency", "categoryId", "direction"], where: { occurredOn: { gte: from, lte: to } }, _sum: { amountMinor: true } });
  const perCurrency = new Map<string, Bucket & { categories: Map<string, number> }>();
  for (const r of byCat) {
    const signed = (r.direction === "IN" ? 1 : -1) * Number(r._sum.amountMinor ?? 0n);
    const c = cats.get(r.categoryId);
    const b = perCurrency.get(r.currency) ?? { income: 0, expense: 0, categories: new Map() };
    if (c?.direction === "OUT") {
      b.expense -= signed;
      b.categories.set(r.categoryId, (b.categories.get(r.categoryId) ?? 0) - signed);
    } else b.income += signed;
    perCurrency.set(r.currency, b);
  }

  // Monthly series for the 12 months ending at `to`.
  const series = await db.$queryRaw<{ month: Date; currency: string; dir: string | null; signed: bigint }[]>`
    SELECT date_trunc('month', e.occurred_on)::date AS month, e.currency, c.direction::text AS dir,
           SUM(CASE WHEN e.direction = 'IN' THEN e.amount_minor ELSE -e.amount_minor END)::bigint AS signed
    FROM ledger_entries e JOIN ledger_categories c ON c.id = e.category_id
    WHERE e.occurred_on > (${to}::date - interval '12 months') AND e.occurred_on <= ${to}::date
    GROUP BY 1, 2, 3 ORDER BY 1`;

  // Money owed by clients on issued invoices, any date.
  const invoices = await db.document.findMany({ where: { kind: "INVOICE", status: { in: ["ISSUED", "ACCEPTED"] } }, select: { id: true, number: true, currency: true, totalMinor: true, issuedAt: true, client: { select: { name: true } }, project: { select: { id: true, name: true } } } });
  const received = await receivedFor(invoices.map((i) => i.id));
  const receivables = invoices
    .map((i) => ({ id: i.id, number: i.number, currency: i.currency, client: i.client?.name ?? null, project: i.project, issuedAt: i.issuedAt, dueMinor: Number(i.totalMinor) - (received.get(i.id) ?? 0) }))
    .filter((i) => i.dueMinor > 0)
    .sort((a, b) => (a.issuedAt?.getTime() ?? 0) - (b.issuedAt?.getTime() ?? 0));

  const [count, recent] = await Promise.all([
    db.ledgerEntry.count({ where: { occurredOn: { gte: from, lte: to } } }),
    db.ledgerEntry.findMany({ orderBy: { entryNo: "desc" }, take: 8, include: { category: { select: { name: true } }, project: { select: { code: true, name: true } } } }),
  ]);

  const currencies = [...new Set([...perCurrency.keys(), ...series.map((s) => s.currency), ...receivables.map((r) => r.currency)])].sort((a, b) => (a === "BDT" ? -1 : b === "BDT" ? 1 : a.localeCompare(b)));
  return {
    count,
    currencies: currencies.map((cur) => {
      const b = perCurrency.get(cur) ?? { income: 0, expense: 0, categories: new Map<string, number>() };
      const months = new Map<string, Bucket>();
      for (const s of series.filter((x) => x.currency === cur)) {
        const k = s.month.toISOString().slice(0, 7);
        const m = months.get(k) ?? { income: 0, expense: 0 };
        if (s.dir === "OUT") m.expense -= Number(s.signed);
        else m.income += Number(s.signed);
        months.set(k, m);
      }
      const dues = receivables.filter((r) => r.currency === cur);
      return {
        currency: cur,
        income: b.income,
        expense: b.expense,
        net: b.income - b.expense,
        receivable: dues.reduce((s, r) => s + r.dueMinor, 0),
        expensesByCategory: [...b.categories]
          .map(([id, v]) => ({ id, name: cats.get(id)?.name ?? "Other", amount: v }))
          .filter((c) => c.amount !== 0)
          .sort((x, y) => y.amount - x.amount),
        months: lastMonths(range.to, 12).map((k) => ({ month: k, ...(months.get(k) ?? { income: 0, expense: 0 }) })),
      };
    }),
    receivables,
    recent: recent.map((r) => ({ id: r.id, entryNo: r.entryNo, kind: r.kind, direction: r.direction, amountMinor: Number(r.amountMinor), currency: r.currency, category: r.category.name, occurredOn: r.occurredOn.toISOString().slice(0, 10), description: r.description, project: r.project })),
  };
}

/** "YYYY-MM" for the n months ending with the month of `iso`. */
function lastMonths(iso: string, n: number): string[] {
  const [y, m] = iso.split("-").map(Number);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(d.toISOString().slice(0, 7));
  }
  return out;
}

// ───────── projects: budgets, staff, margin ─────────

export type ProjectMoney = {
  id: string;
  code: string;
  name: string;
  status: string;
  kind: ProjectKind;
  /** null for in-house products and team areas. */
  client: string | null;
  currency: string;
  contract: number | null;
  invoiced: number;
  received: number;
  clientDue: number;
  expenses: number;
  budget: number;
  budgetLeft: number;
  staffAllocated: number;
  staffPaid: number;
  staffDue: number;
  margin: number;
  /** Money recorded on this project in a currency other than the project's (shown, never converted). */
  otherCurrencies: string[];
};

/** Money figures for projects (all visible to finance.view, or the one project with projects.financials.view). */
export async function projectMoney(projectIds?: string[]): Promise<ProjectMoney[]> {
  const projects = await db.project.findMany({
    where: projectIds ? { id: { in: projectIds } } : { status: { not: "CANCELLED" } },
    orderBy: [{ status: "asc" }, { name: "asc" }],
    select: { id: true, code: true, name: true, kind: true, status: true, currency: true, contractMinor: true, client: { select: { name: true } } },
  });
  if (!projects.length) return [];
  const ids = projects.map((p) => p.id);
  const [entries, budgets, staff, invoices] = await Promise.all([
    db.ledgerEntry.groupBy({ by: ["projectId", "currency", "categoryId", "direction"], where: { projectId: { in: ids } }, _sum: { amountMinor: true } }),
    db.budgetAllocation.groupBy({ by: ["projectId", "currency"], where: { projectId: { in: ids } }, _sum: { amountMinor: true } }),
    db.staffAllocation.groupBy({ by: ["projectId", "currency"], where: { projectId: { in: ids } }, _sum: { amountMinor: true } }),
    db.document.groupBy({ by: ["projectId", "currency"], where: { projectId: { in: ids }, kind: "INVOICE", status: { in: ["ISSUED", "ACCEPTED"] } }, _sum: { totalMinor: true } }),
  ]);
  const payouts = await db.ledgerEntry.groupBy({ by: ["projectId", "currency", "direction"], where: { projectId: { in: ids }, employeeId: { not: null }, category: { direction: "OUT" } }, _sum: { amountMinor: true } });
  const cats = new Map((await db.ledgerCategory.findMany({ select: { id: true, direction: true } })).map((c) => [c.id, c.direction]));

  return projects.map((p) => {
    const cur = p.currency;
    let received = 0;
    let expenses = 0;
    const other = new Set<string>();
    for (const e of entries) {
      if (e.projectId !== p.id) continue;
      if (e.currency !== cur) {
        other.add(e.currency);
        continue;
      }
      const signed = (e.direction === "IN" ? 1 : -1) * Number(e._sum.amountMinor ?? 0n);
      if (cats.get(e.categoryId) === "OUT") expenses -= signed;
      else received += signed;
    }
    const sum = <T extends { projectId: string | null; currency: string }>(rows: T[], pick: (r: T) => bigint | null) =>
      rows.filter((r) => r.projectId === p.id && r.currency === cur).reduce((s, r) => s + Number(pick(r) ?? 0n), 0);
    const budget = sum(budgets, (r) => r._sum.amountMinor);
    const staffAllocated = sum(staff, (r) => r._sum.amountMinor);
    const invoiced = sum(invoices, (r) => r._sum.totalMinor);
    const staffPaid = payouts.filter((r) => r.projectId === p.id && r.currency === cur).reduce((s, r) => s + (r.direction === "OUT" ? 1 : -1) * Number(r._sum.amountMinor ?? 0n), 0);
    return {
      id: p.id,
      code: p.code,
      name: p.name,
      status: p.status,
      kind: p.kind,
      client: p.client?.name ?? null,
      currency: cur,
      contract: p.contractMinor === null ? null : Number(p.contractMinor),
      invoiced,
      received,
      // What the client agreed to pay (the accepted contract, or the invoices if they come to more) minus what came in.
      clientDue: p.kind === "CLIENT" ? Math.max(p.contractMinor === null ? 0 : Number(p.contractMinor), invoiced) - received : 0,
      expenses,
      budget,
      budgetLeft: budget - expenses,
      staffAllocated,
      staffPaid,
      staffDue: staffAllocated - staffPaid,
      margin: received - expenses,
      otherCurrencies: [...other],
    };
  });
}

/** Per-project detail: budget by category, staff allocations and payouts, allocation history. */
export async function projectFinanceDetail(projectId: string) {
  const p = await db.project.findUnique({ where: { id: projectId }, select: { currency: true } });
  if (!p) return null;
  const cur = p.currency;
  const [[money], budgetRows, staffRows, spent, paid, categories, recent] = await Promise.all([
    projectMoney([projectId]),
    db.budgetAllocation.findMany({ where: { projectId }, orderBy: { createdAt: "desc" }, include: { category: { select: { name: true } } } }),
    db.staffAllocation.findMany({ where: { projectId }, orderBy: { createdAt: "desc" }, include: { employee: { select: { id: true, fullName: true, payBasis: true } } } }),
    db.ledgerEntry.groupBy({ by: ["categoryId", "direction"], where: { projectId, currency: cur, category: { direction: "OUT" } }, _sum: { amountMinor: true } }),
    db.ledgerEntry.groupBy({ by: ["employeeId", "direction"], where: { projectId, currency: cur, employeeId: { not: null }, category: { direction: "OUT" } }, _sum: { amountMinor: true } }),
    db.ledgerCategory.findMany({ select: { id: true, name: true, direction: true } }),
    db.ledgerEntry.findMany({ where: { projectId }, orderBy: [{ occurredOn: "desc" }, { entryNo: "desc" }], take: 15, include: { category: { select: { name: true } }, employee: { select: { fullName: true } }, document: { select: { number: true } } } }),
  ]);
  const users = await db.user.findMany({ where: { id: { in: [...new Set([...budgetRows, ...staffRows].map((r) => r.createdById))] } }, select: { id: true, name: true } });
  const userName = new Map(users.map((u) => [u.id, u.name]));
  const catName = new Map(categories.map((c) => [c.id, c.name]));

  // Budget vs spent per category ("Whole project" = allocations without a category).
  const lines = new Map<string, { categoryId: string | null; name: string; budget: number; spent: number }>();
  for (const b of budgetRows.filter((r) => r.currency === cur)) {
    const k = b.categoryId ?? "all";
    const l = lines.get(k) ?? { categoryId: b.categoryId, name: b.category?.name ?? "Whole project", budget: 0, spent: 0 };
    l.budget += Number(b.amountMinor);
    lines.set(k, l);
  }
  for (const s of spent) {
    const k = s.categoryId;
    const l = lines.get(k) ?? { categoryId: k, name: catName.get(k) ?? "Other", budget: 0, spent: 0 };
    l.spent += (s.direction === "OUT" ? 1 : -1) * Number(s._sum.amountMinor ?? 0n);
    lines.set(k, l);
  }

  // Staff: agreed vs paid per person.
  const people = new Map<string, { employeeId: string; name: string; payBasis: string; allocated: number; paid: number }>();
  for (const a of staffRows.filter((r) => r.currency === cur)) {
    const x = people.get(a.employeeId) ?? { employeeId: a.employeeId, name: a.employee.fullName, payBasis: a.employee.payBasis, allocated: 0, paid: 0 };
    x.allocated += Number(a.amountMinor);
    people.set(a.employeeId, x);
  }
  if (paid.length) {
    const names = new Map((await db.employee.findMany({ where: { id: { in: paid.map((r) => r.employeeId!).filter(Boolean) } }, select: { id: true, fullName: true, payBasis: true } })).map((e) => [e.id, e]));
    for (const r of paid) {
      if (!r.employeeId) continue;
      const emp = names.get(r.employeeId);
      const x = people.get(r.employeeId) ?? { employeeId: r.employeeId, name: emp?.fullName ?? "Unknown", payBasis: emp?.payBasis ?? "PROJECT", allocated: 0, paid: 0 };
      x.paid += (r.direction === "OUT" ? 1 : -1) * Number(r._sum.amountMinor ?? 0n);
      people.set(r.employeeId, x);
    }
  }

  // Spending in a category without its own budget draws on the whole-project budget.
  const whole = lines.get("all");
  if (whole) for (const l of lines.values()) if (l !== whole && l.budget === 0) whole.spent += l.spent;

  return {
    money,
    budgetLines: [...lines.values()].filter((l) => l.budget !== 0 || l.spent !== 0).sort((a, b) => (a.categoryId === null ? -1 : b.categoryId === null ? 1 : b.budget - a.budget)),
    staff: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)),
    history: [
      ...budgetRows.map((b) => ({ id: b.id, type: "budget" as const, label: b.category?.name ?? "Whole project", amountMinor: Number(b.amountMinor), currency: b.currency, reason: b.reason, by: userName.get(b.createdById) ?? "Unknown", at: b.createdAt })),
      ...staffRows.map((s) => ({ id: s.id, type: "staff" as const, label: s.employee.fullName, amountMinor: Number(s.amountMinor), currency: s.currency, reason: s.reason, by: userName.get(s.createdById) ?? "Unknown", at: s.createdAt })),
    ].sort((a, b) => b.at.getTime() - a.at.getTime()),
    recent: recent.map((r) => ({ id: r.id, entryNo: r.entryNo, kind: r.kind, direction: r.direction, amountMinor: Number(r.amountMinor), currency: r.currency, category: r.category.name, occurredOn: r.occurredOn.toISOString().slice(0, 10), description: r.description, employee: r.employee?.fullName ?? null, document: r.document?.number ?? null })),
  };
}
export type ProjectFinance = NonNullable<Awaited<ReturnType<typeof projectFinanceDetail>>>;

/** Everyone with an agreed project amount: allocated, paid and still due, per project. */
export async function staffDues(actor: Actor, f: { person?: string; show?: string } = {}) {
  if (!actor.can("finance.view")) throw new ForbiddenError();
  const alloc = await db.staffAllocation.groupBy({ by: ["projectId", "employeeId", "currency"], where: f.person && UUID.test(f.person) ? { employeeId: f.person } : {}, _sum: { amountMinor: true } });
  if (!alloc.length) return [];
  const projectIds = [...new Set(alloc.map((a) => a.projectId))];
  const employeeIds = [...new Set(alloc.map((a) => a.employeeId))];
  const [paid, projects, people, last] = await Promise.all([
    db.ledgerEntry.groupBy({ by: ["projectId", "employeeId", "currency", "direction"], where: { projectId: { in: projectIds }, employeeId: { in: employeeIds }, category: { direction: "OUT" } }, _sum: { amountMinor: true } }),
    db.project.findMany({ where: { id: { in: projectIds } }, select: { id: true, code: true, name: true, status: true } }),
    db.employee.findMany({ where: { id: { in: employeeIds } }, select: { id: true, fullName: true, payBasis: true, designation: { select: { name: true } } } }),
    db.ledgerEntry.groupBy({ by: ["projectId", "employeeId"], where: { projectId: { in: projectIds }, employeeId: { in: employeeIds }, kind: "EXPENSE" }, _max: { occurredOn: true } }),
  ]);
  const P = new Map(projects.map((p) => [p.id, p]));
  const E = new Map(people.map((e) => [e.id, e]));
  const rows = alloc.map((a) => {
    const paidNet = paid
      .filter((r) => r.projectId === a.projectId && r.employeeId === a.employeeId && r.currency === a.currency)
      .reduce((s, r) => s + (r.direction === "OUT" ? 1 : -1) * Number(r._sum.amountMinor ?? 0n), 0);
    const allocated = Number(a._sum.amountMinor ?? 0n);
    return {
      project: P.get(a.projectId)!,
      employee: E.get(a.employeeId)!,
      currency: a.currency,
      allocated,
      paid: paidNet,
      due: allocated - paidNet,
      lastPaidOn: last.find((l) => l.projectId === a.projectId && l.employeeId === a.employeeId)?._max.occurredOn ?? null,
    };
  });
  return rows.filter((r) => (f.show === "all" ? true : r.due !== 0)).sort((a, b) => a.employee.fullName.localeCompare(b.employee.fullName) || a.project.name.localeCompare(b.project.name));
}

export function defaultRange(sp: { from?: string; to?: string; period?: string }) {
  const today = todayISO();
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const pad = (n: number) => String(n).padStart(2, "0");
  const period = sp.period ?? "year";
  if (sp.from && ISO.test(sp.from) && sp.to && ISO.test(sp.to) && sp.from <= sp.to) return { from: sp.from, to: sp.to, period: "custom" };
  if (period === "month") return { from: `${y}-${pad(m)}-01`, to: today, period };
  if (period === "quarter") {
    const qm = Math.floor((m - 1) / 3) * 3 + 1;
    return { from: `${y}-${pad(qm)}-01`, to: today, period };
  }
  if (period === "12m") {
    const d = new Date(Date.UTC(y, m - 12, 1));
    return { from: d.toISOString().slice(0, 10), to: today, period };
  }
  if (period === "all") return { from: "2000-01-01", to: today, period };
  return { from: `${y}-01-01`, to: today, period: "year" };
}
