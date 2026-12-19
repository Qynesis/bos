import { ENTRY_SIZES } from "./schema";

/**
 * Who contributed how much to a research project. Counted from what is recorded, so anyone can check it:
 * - each post counts for its size: small 2, medium 5, large 10 points;
 * - each finished ticket is worth 5 points, shared equally by the people it was assigned to;
 * - joining the discussion on someone else's post is worth 1 point per post, however many comments it took.
 */
export const TASK_POINTS = 5;
export const DISCUSSION_POINTS = 1;
/** The same rules in words, for the card and the report. */
export const SCORING_NOTE = `Counted from the size of each post (${ENTRY_SIZES.map((s) => `${s.label.toLowerCase()} ${s.points}`).join(", ")} points), finished tasks (${TASK_POINTS} points, shared by the people on them) and joining the discussion on someone else's post (${DISCUSSION_POINTS} point).`;

export type ContributionInput = {
  /** In the order they joined: the order decides the colours, so it must not depend on who leads. */
  people: { key: string; name: string; active: boolean }[];
  posts: { by: string; points: number }[];
  comments: { by: string; entryId: string; entryBy: string }[];
  finishedTasks: { by: string[] }[];
};

export type Contribution = {
  key: string;
  name: string;
  /** Still on the project. */
  active: boolean;
  posts: number;
  tasks: number;
  discussions: number;
  points: number;
  percent: number;
  /** Colour slot 1–8; 0 = grey, for everyone after the eighth person. */
  slot: number;
};

export const COLOUR_SLOTS = 8;

export function contributions(input: ContributionInput): { people: Contribution[]; total: number } {
  const rows = new Map<string, Contribution>();
  for (const p of input.people)
    if (!rows.has(p.key)) rows.set(p.key, { key: p.key, name: p.name, active: p.active, posts: 0, tasks: 0, discussions: 0, points: 0, percent: 0, slot: rows.size < COLOUR_SLOTS ? rows.size + 1 : 0 });
  for (const e of input.posts) {
    const r = rows.get(e.by);
    if (!r) continue;
    r.posts++;
    r.points += e.points;
  }
  for (const t of input.finishedTasks) {
    const by = [...new Set(t.by)];
    for (const key of by) {
      const r = rows.get(key);
      if (!r) continue;
      r.tasks++;
      r.points += TASK_POINTS / by.length;
    }
  }
  const joined = new Set<string>();
  for (const c of input.comments) {
    const r = rows.get(c.by);
    const once = `${c.by} ${c.entryId}`;
    if (!r || c.by === c.entryBy || joined.has(once)) continue;
    joined.add(once);
    r.discussions++;
    r.points += DISCUSSION_POINTS;
  }
  const people = [...rows.values()];
  const total = people.reduce((a, r) => a + r.points, 0);
  const shares = percentages(people.map((r) => r.points));
  people.forEach((r, i) => (r.percent = shares[i]));
  return { people, total };
}

/** Whole percentages that add up to exactly 100 (largest remainder), or all 0 when there is nothing to share. */
export function percentages(values: number[]): number[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (total <= 0) return values.map(() => 0);
  const exact = values.map((v) => (v / total) * 100);
  const out = exact.map(Math.floor);
  const left = 100 - out.reduce((a, b) => a + b, 0);
  const order = exact.map((v, i) => ({ i, rest: v - out[i] })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of order.slice(0, left)) out[i]++;
  return out;
}
