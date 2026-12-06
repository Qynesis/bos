import { daysUntil, shortDate } from "@/platform/lib/dates";
import { cn } from "./cn";

/** A date with how far away it is; red when late, amber within a week. `done` silences the warning. */
export function Due({ date, done, className }: { date: Date | string | null | undefined; done?: boolean; className?: string }) {
  if (!date) return <span className="text-fg-3">—</span>;
  const d = daysUntil(date) ?? 0;
  const rel = d === 0 ? "today" : d === 1 ? "tomorrow" : d === -1 ? "yesterday" : d > 0 ? `in ${d} days` : `${-d} days late`;
  const tone = done ? "text-fg-2" : d < 0 ? "text-danger" : d <= 7 ? "text-[#b26f00] dark:text-warning" : "text-fg-2";
  return (
    <span className={cn("whitespace-nowrap", className)}>
      <span className="num block text-fg">{shortDate(date)}</span>
      {!done && <span className={cn("block text-subhead", tone)}>{rel}</span>}
    </span>
  );
}

/** Thin progress bar with a fraction label. */
export function Progress({ value, total, className }: { value: number; total: number; className?: string }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <span className={cn("flex min-w-24 items-center gap-2", className)}>
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-press" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <span className="block h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
      </span>
      <span className="num text-subhead text-fg-2">
        {value}/{total}
      </span>
    </span>
  );
}
