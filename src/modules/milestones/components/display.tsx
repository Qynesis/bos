import Link from "next/link";
import { AlertTriangle, CheckCircle2, Circle, CircleDot, CircleSlash, Clock, Flag } from "lucide-react";
import { Avatar } from "@/platform/ui/avatar";
import { Badge } from "@/platform/ui/badge";
import { cn } from "@/platform/ui/cn";
import { shortDate } from "@/platform/lib/dates";
import { dayDiff, dueText, healthLabel, healthTone, milestoneKindShort, type MilestoneHealth } from "../schema";
import type { MilestoneCard } from "../queries";

const healthIcon: Record<MilestoneHealth, typeof Circle> = {
  done: CheckCircle2,
  cancelled: CircleSlash,
  late: AlertTriangle,
  at_risk: AlertTriangle,
  due_soon: Clock,
  in_progress: CircleDot,
  planned: Circle,
};

/** Status word with an icon (never color alone). */
export function HealthBadge({ health, className }: { health: MilestoneHealth; className?: string }) {
  const Icon = healthIcon[health];
  return (
    <Badge tone={healthTone[health]} className={className}>
      <Icon className="size-3.5" aria-hidden />
      {healthLabel[health]}
    </Badge>
  );
}

/** Fill color of progress and roadmap bars by health. */
export const healthFill: Record<MilestoneHealth, string> = {
  done: "bg-success",
  cancelled: "bg-fg-3",
  late: "bg-danger",
  at_risk: "bg-warning",
  due_soon: "bg-warning",
  in_progress: "bg-accent",
  planned: "bg-fg-3",
};

export function ProgressBar({ pct, health, className, label }: { pct: number; health: MilestoneHealth; className?: string; label: string }) {
  return (
    <span className={cn("block h-1.5 overflow-hidden rounded-full bg-press", className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <span className={cn("block h-full rounded-full", healthFill[health])} style={{ width: `${pct}%` }} />
    </span>
  );
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** One milestone in the project's Milestones tab. Calm: title, status, owner, date, one bar, one line of scope. */
export function MilestoneCardView({ m, href, today }: { m: MilestoneCard; href: string; today: string }) {
  const closed = m.status === "DONE" || m.status === "CANCELLED";
  const due = closed ? null : dueText(m.dueOn, today);
  const slip = m.originalDueOn && m.dueOn && m.originalDueOn !== m.dueOn ? dayDiff(m.originalDueOn, m.dueOn) : 0;
  const scope = [
    m.ticketsOpen + m.ticketsDone ? `${m.ticketsDone} of ${plural(m.ticketsOpen + m.ticketsDone, "ticket")} done` : "No tickets yet",
    m.checksTotal ? `${m.checksDone}/${m.checksTotal} done-when` : null,
    m.reqTotal ? `${m.reqDone}/${plural(m.reqTotal, "requirement")}` : null,
  ].filter(Boolean);
  return (
    <Link
      href={href}
      className={cn(
        "group flex flex-col gap-3 rounded-group border border-separator bg-surface p-4 transition-colors hover:bg-hover",
        m.status === "CANCELLED" && "opacity-70",
      )}
    >
      <div className="flex items-start gap-3">
        <Flag className={cn("mt-1 size-4 shrink-0", m.kind === "CLIENT" ? "text-purple" : "text-fg-3")} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className={cn("text-body font-semibold text-fg", m.status === "CANCELLED" && "line-through decoration-fg-3")}>{m.title}</p>
          <p className="mt-0.5 text-subhead text-fg-2">{milestoneKindShort[m.kind]}</p>
        </div>
        <HealthBadge health={m.health} className="shrink-0" />
      </div>
      {m.goal && <p className="line-clamp-2 text-subhead text-fg-2">{m.goal}</p>}
      <div>
        <div className="mb-1.5 flex items-baseline justify-between gap-3 text-subhead">
          <span className="text-fg-2">{scope.join(" · ")}</span>
          <span className="num shrink-0 font-semibold text-fg">{m.progress.pct}%</span>
        </div>
        <ProgressBar pct={m.progress.pct} health={m.health} label={`${m.title}: ${m.progress.pct}% done`} />
      </div>
      {m.atRisk && m.riskNote && !closed && (
        <p className="flex items-start gap-2 rounded-[10px] bg-warning-soft px-3 py-2 text-subhead text-fg">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[#b26f00] dark:text-warning" aria-hidden />
          <span className="line-clamp-2">{m.riskNote}</span>
        </p>
      )}
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-separator pt-3 text-subhead">
        <span className="flex min-w-0 items-center gap-2 text-fg-2">
          {m.owner ? (
            <>
              <Avatar name={m.owner.name} size={22} />
              <span className="truncate">{m.owner.name}</span>
            </>
          ) : (
            <span className="text-fg-3">No owner</span>
          )}
        </span>
        <span className="shrink-0 text-right">
          {m.dueOn ? (
            <>
              <span className="num text-fg">{shortDate(m.dueOn)}</span>
              {due && <span className={cn("ml-2", m.health === "late" ? "text-danger" : m.health === "due_soon" ? "text-[#b26f00] dark:text-warning" : "text-fg-2")}>{due}</span>}
              {closed && m.doneAt && <span className="ml-2 text-fg-2">done {shortDate(m.doneAt)}</span>}
            </>
          ) : (
            <span className="text-fg-3">No due date</span>
          )}
          {slip > 0 && !closed && <span className="block text-footnote text-fg-3">Moved {plural(m.slipCount || 1, "time")}, +{slip} days</span>}
        </span>
      </div>
    </Link>
  );
}

/**
 * A slim timeline of the project's dated milestones: one thin bar per milestone from its start (or the previous
 * milestone's due date) to its due date, a marker for today, month ticks. Status is in the label, not only the color.
 */
export function Roadmap({ items, today, hrefFor, className }: { items: MilestoneCard[]; today: string; hrefFor: (id: string) => string; className?: string }) {
  const dated = items.filter((m) => m.dueOn && m.status !== "CANCELLED");
  if (!dated.length) return null;
  const DAY = 86_400_000;
  const t = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
  const bars = dated.map((m, i) => {
    const prevDue = i > 0 ? dated[i - 1].dueOn! : null;
    const startIso = m.startOn ?? prevDue ?? new Date(t(m.dueOn!) - 14 * DAY).toISOString().slice(0, 10);
    return { m, start: Math.min(t(startIso), t(m.dueOn!)), end: t(m.dueOn!) };
  });
  const min = Math.min(...bars.map((b) => b.start), t(today));
  const max = Math.max(...bars.map((b) => b.end), t(today));
  const pad = Math.max(3 * DAY, (max - min) * 0.04);
  const lo = min - pad;
  const hi = max + pad;
  const x = (ms: number) => ((ms - lo) / (hi - lo)) * 100;

  // Month ticks (first of each month in range); thinned on long ranges.
  const ticks: { at: number; label: string }[] = [];
  const d = new Date(lo);
  let cur = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  const fmt = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });
  const fmtY = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  while (cur < hi) {
    const dt = new Date(cur);
    ticks.push({ at: x(cur), label: dt.getUTCMonth() === 0 ? fmtY.format(dt) : fmt.format(dt) });
    cur = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1);
  }
  const step = Math.ceil(ticks.length / 8);
  const shownTicks = ticks.filter((_, i) => i % step === 0);
  const todayX = x(t(today));

  return (
    <section className={cn("rounded-group border border-separator bg-surface px-4 pb-3 pt-3", className)} aria-label="Roadmap">
      <div className="relative ml-0 md:ml-[34%]">
        <div className="relative h-5 text-footnote text-fg-3">
          {shownTicks.map((k) => (
            <span key={k.at} className="absolute top-0 -translate-x-1/2 whitespace-nowrap" style={{ left: `${k.at}%` }}>
              {k.label}
            </span>
          ))}
        </div>
      </div>
      <div className="relative">
        {/* Gridlines and today marker sit behind the rows, inside the bar column. */}
        <div className="pointer-events-none absolute inset-y-0 left-0 right-0 md:left-[34%]" aria-hidden>
          {shownTicks.map((k) => (
            <span key={k.at} className="absolute inset-y-0 w-px bg-separator" style={{ left: `${k.at}%` }} />
          ))}
          <span className="absolute inset-y-0 w-0.5 -translate-x-1/2 rounded-full bg-danger/70" style={{ left: `${todayX}%` }} />
        </div>
        <ul className="relative">
          {bars.map(({ m, start, end }) => {
            const left = x(start);
            const width = Math.max(0.8, x(end) - left);
            return (
              <li key={m.id}>
                <Link href={hrefFor(m.id)} className="group grid items-center gap-x-3 gap-y-1 rounded-[8px] py-1.5 md:grid-cols-[34%_1fr] md:py-1">
                  <span className="flex min-w-0 items-center gap-2 pr-2 text-subhead">
                    <span className="truncate text-fg group-hover:text-accent">{m.title}</span>
                    <span className="shrink-0 text-fg-3">{healthLabel[m.health]}</span>
                  </span>
                  <span className="relative block h-4" title={`${m.title}: ${m.startOn ? shortDate(m.startOn) + " → " : ""}${shortDate(m.dueOn)} · ${healthLabel[m.health]} · ${m.progress.pct}% done`}>
                    <span className="absolute top-1/2 h-2 -translate-y-1/2 overflow-hidden rounded-full bg-press" style={{ left: `${left}%`, width: `${width}%` }}>
                      <span className={cn("block h-full rounded-full opacity-90", healthFill[m.health])} style={{ width: `${m.status === "DONE" ? 100 : Math.max(m.progress.pct, 4)}%` }} />
                    </span>
                    <span
                      className={cn("absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-[2px] ring-2 ring-surface", healthFill[m.health])}
                      style={{ left: `${x(end)}%` }}
                      aria-hidden
                    />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="mt-2 flex items-center gap-2 text-footnote text-fg-3 md:ml-[34%]">
        <span className="inline-block h-3 w-0.5 rounded-full bg-danger/70" aria-hidden /> Today
        <span className="ml-3 inline-block size-2 rotate-45 rounded-[1px] bg-fg-3" aria-hidden /> Due date
      </p>
    </section>
  );
}
