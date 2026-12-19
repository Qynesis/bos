import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import type { Prisma } from "@/generated/prisma/client";
import { projectVisibility } from "@/modules/projects/queries";
import { canContribute, canLeadResearch, canSeeResearch, isOpenResearch } from "./access";
import { contributions, type Contribution } from "./contribution";
import { isEntryKind, type EntryKind } from "./schema";

export type ContributionResult = { people: Contribution[]; total: number };

/** Contribution shares for several research projects at once. */
export async function contributionsFor(projectIds: string[]): Promise<Map<string, ContributionResult>> {
  if (!projectIds.length) return new Map();
  const inProjects = { projectId: { in: projectIds } };
  const [members, posts, comments, tasks] = await Promise.all([
    db.projectMember.findMany({ where: inProjects, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { projectId: true, removedAt: true, employee: { select: { id: true, userId: true, fullName: true } } } }),
    db.researchEntry.findMany({ where: { ...inProjects, deletedAt: null }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { projectId: true, authorId: true, points: true, author: { select: { name: true } } } }),
    db.researchComment.findMany({
      where: { deletedAt: null, entry: { ...inProjects, deletedAt: null } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { authorId: true, entryId: true, author: { select: { name: true } }, entry: { select: { projectId: true, authorId: true } } },
    }),
    db.ticket.findMany({ where: { ...inProjects, status: "DONE" }, orderBy: { closedAt: "asc" }, select: { projectId: true, assignees: { select: { employee: { select: { id: true, userId: true, fullName: true } } } } } }),
  ]);
  // One person is one row: by account when they have one, else by their staff record.
  const keyOf = (e: { id: string; userId: string | null }) => e.userId ?? `staff:${e.id}`;
  const out = new Map<string, ContributionResult>();
  for (const id of projectIds) {
    const mine = members.filter((m) => m.projectId === id);
    const active = new Set(mine.filter((m) => !m.removedAt).map((m) => keyOf(m.employee)));
    const myPosts = posts.filter((p) => p.projectId === id);
    const myComments = comments.filter((c) => c.entry.projectId === id);
    const myTasks = tasks.filter((t) => t.projectId === id);
    out.set(
      id,
      contributions({
        people: [
          ...mine.map((m) => ({ key: keyOf(m.employee), name: m.employee.fullName, active: active.has(keyOf(m.employee)) })),
          // People who helped without being a member (a CEO, someone given a ticket).
          ...myPosts.map((p) => ({ key: p.authorId, name: p.author.name, active: false })),
          ...myTasks.flatMap((t) => t.assignees.map((a) => ({ key: keyOf(a.employee), name: a.employee.fullName, active: false }))),
          ...myComments.filter((c) => c.authorId !== c.entry.authorId).map((c) => ({ key: c.authorId, name: c.author.name, active: false })),
        ],
        posts: myPosts.map((p) => ({ by: p.authorId, points: p.points })),
        comments: myComments.map((c) => ({ by: c.authorId, entryId: c.entryId, entryBy: c.entry.authorId })),
        finishedTasks: myTasks.map((t) => ({ by: t.assignees.map((a) => keyOf(a.employee)) })),
      }),
    );
  }
  return out;
}

export type ResearchView = "open" | "mine" | "finished" | "all";

export async function listResearch(actor: Actor, f: { view: ResearchView; q?: string }) {
  const where: Prisma.ProjectWhereInput[] = [projectVisibility(actor), { kind: "RESEARCH" }];
  if (f.view === "open" || f.view === "mine") where.push({ status: { in: ["ACTIVE", "ON_HOLD"] } });
  if (f.view === "mine") where.push({ id: { in: [...actor.access.memberProjectIds] } });
  if (f.view === "finished") where.push({ status: { in: ["DELIVERED", "CLOSED"] } });
  if (f.q) where.push({ OR: [{ name: { contains: f.q, mode: "insensitive" } }, { code: { contains: f.q, mode: "insensitive" } }, { summary: { contains: f.q, mode: "insensitive" } }] });
  const rows = await db.project.findMany({
    where: { AND: where },
    orderBy: [{ status: "asc" }, { internalDeliveryOn: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
    take: 200,
    select: {
      id: true,
      code: true,
      name: true,
      status: true,
      summary: true,
      internalDeliveryOn: true,
      members: { where: { removedAt: null }, orderBy: { createdAt: "asc" }, select: { employee: { select: { fullName: true } } } },
      researchOutcome: { select: { decision: true } },
      _count: { select: { researchEntries: { where: { deletedAt: null } }, tickets: { where: { status: { in: ["OPEN", "APPROVED", "IN_PROGRESS", "IN_REVIEW"] } } } } },
    },
  });
  const shares = await contributionsFor(rows.filter((r) => canSeeResearch(actor, r.id)).map((r) => r.id));
  return rows.map((r) => ({ ...r, members: [...new Set(r.members.map((m) => m.employee.fullName))], contribution: shares.get(r.id) ?? null }));
}

export async function researchCounts(actor: Actor) {
  const g = await db.project.groupBy({ by: ["status"], where: { AND: [projectVisibility(actor), { kind: "RESEARCH" }] }, _count: true });
  const n = (...s: string[]) => g.filter((x) => s.includes(x.status)).reduce((a, x) => a + x._count, 0);
  return { open: n("ACTIVE", "ON_HOLD"), finished: n("DELIVERED", "CLOSED"), all: g.reduce((a, x) => a + x._count, 0) };
}

export const entryInclude = {
  author: { select: { id: true, name: true } },
  files: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, name: true, mime: true, size: true } },
  comments: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, parentId: true, body: true, createdAt: true, deletedAt: true, author: { select: { id: true, name: true } } } },
} satisfies Prisma.ResearchEntryInclude;
type EntryRow = Prisma.ResearchEntryGetPayload<{ include: typeof entryInclude }>;

/** Comments with their replies. A removed comment stays as a marker only while it has replies. */
export function threads(comments: EntryRow["comments"]) {
  return comments
    .filter((c) => !c.parentId)
    .map((c) => ({ ...c, body: c.deletedAt ? "" : c.body, replies: comments.filter((r) => r.parentId === c.id && !r.deletedAt) }))
    .filter((c) => !c.deletedAt || c.replies.length);
}
export type ResearchThread = ReturnType<typeof threads>[number];

export const FEED_PAGE = 15;

/** The posts of one research project, newest first, with who may do what. Null when this person can't see them. */
export async function researchFeed(actor: Actor, project: { id: string; kind: string; status: string }, f: { kind?: string; by?: string; q?: string; post?: string; take?: number }) {
  if (!canSeeResearch(actor, project.id)) return null;
  const base: Prisma.ResearchEntryWhereInput = { projectId: project.id, deletedAt: null };
  const where: Prisma.ResearchEntryWhereInput[] = [base];
  const one = f.post && /^[0-9a-f-]{36}$/i.test(f.post) ? f.post : undefined;
  if (one) where.push({ id: one });
  else {
    if (isEntryKind(f.kind)) where.push({ kind: f.kind });
    if (f.by) where.push({ authorId: f.by });
    if (f.q) where.push({ OR: [{ title: { contains: f.q, mode: "insensitive" } }, { body: { contains: f.q, mode: "insensitive" } }, { formulas: { contains: f.q, mode: "insensitive" } }, { files: { some: { name: { contains: f.q, mode: "insensitive" } } } }] });
  }
  const take = Math.min(Math.max(f.take ?? FEED_PAGE, FEED_PAGE), 300);
  const [rows, total, kinds, authors, shares, outcome] = await Promise.all([
    db.researchEntry.findMany({ where: { AND: where }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take, include: entryInclude }),
    db.researchEntry.count({ where: { AND: where } }),
    db.researchEntry.groupBy({ by: ["kind"], where: base, _count: true }),
    db.researchEntry.findMany({ where: base, distinct: ["authorId"], select: { author: { select: { id: true, name: true } } } }),
    contributionsFor([project.id]),
    db.researchOutcome.findUnique({ where: { projectId: project.id } }),
  ]);
  const open = isOpenResearch(project);
  const lead = canLeadResearch(actor, project.id);
  return {
    entries: rows.map(({ comments, ...e }) => ({
      ...e,
      threads: threads(comments),
      commentCount: comments.filter((c) => !c.deletedAt).length,
      can: { edit: open && e.authorId === actor.userId, remove: open && (e.authorId === actor.userId || lead), size: open && lead && e.authorId !== actor.userId },
    })),
    total,
    take,
    single: Boolean(one),
    kinds: Object.fromEntries(kinds.map((k) => [k.kind, k._count])) as Partial<Record<EntryKind, number>>,
    count: kinds.reduce((a, k) => a + k._count, 0),
    authors: authors.map((a) => a.author).sort((a, b) => a.name.localeCompare(b.name)),
    contribution: shares.get(project.id)!,
    outcome,
    open,
    can: { post: open && canContribute(actor, project.id), lead },
  };
}
export type ResearchFeed = NonNullable<Awaited<ReturnType<typeof researchFeed>>>;
export type ResearchEntryView = ResearchFeed["entries"][number];

/** Open work with the nearest deadline first, for the card beside the posts. */
export async function researchTasks(projectId: string, take = 6) {
  const where = { projectId, status: { in: ["OPEN", "APPROVED", "IN_PROGRESS", "IN_REVIEW"] } } satisfies Prisma.TicketWhereInput;
  const [rows, open, done] = await Promise.all([
    db.ticket.findMany({
      where,
      orderBy: [{ dueOn: { sort: "asc", nulls: "last" } }, { priority: "asc" }, { createdAt: "asc" }],
      take,
      select: { id: true, number: true, title: true, kind: true, status: true, dueOn: true, assignees: { select: { employee: { select: { fullName: true } } } } },
    }),
    db.ticket.count({ where }),
    db.ticket.count({ where: { projectId, status: "DONE" } }),
  ]);
  return { rows, open, done };
}
