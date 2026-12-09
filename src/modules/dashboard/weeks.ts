import { addDays, dhakaISO, weekStart } from "@/platform/lib/dates";

/**
 * Tickets opened and finished per week (Monday to Sunday, Dhaka calendar), oldest week first, ending with the week
 * that contains `today`. Only tickets closed as DONE count as finished; rejected ones don't.
 */
export function bucketWeeks(rows: { createdAt: Date; closedAt: Date | null; status: string }[], today: string, count: number) {
  const firstWeek = addDays(weekStart(today), -7 * (count - 1));
  const opened = new Map<string, number>();
  const closed = new Map<string, number>();
  for (const t of rows) {
    const o = weekStart(dhakaISO(t.createdAt));
    if (o >= firstWeek) opened.set(o, (opened.get(o) ?? 0) + 1);
    if (t.closedAt && t.status === "DONE") {
      const c = weekStart(dhakaISO(t.closedAt));
      if (c >= firstWeek) closed.set(c, (closed.get(c) ?? 0) + 1);
    }
  }
  const weeks = Array.from({ length: count }, (_, i) => addDays(firstWeek, i * 7)).map((w) => ({ week: w, opened: opened.get(w) ?? 0, closed: closed.get(w) ?? 0 }));
  return { firstWeek, weeks, closedThisWeek: closed.get(weekStart(today)) ?? 0 };
}
