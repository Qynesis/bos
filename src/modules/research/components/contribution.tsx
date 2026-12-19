import { Tip } from "@/platform/ui/controls";
import { cn } from "@/platform/ui/cn";
import type { Contribution } from "../contribution";

/** Colours follow the person (the order they joined), never their rank, so nobody changes colour when shares move. */
const fill = (slot: number) => (slot ? `var(--series-${slot})` : "var(--text-tertiary)");
const ink = (slot: number) => (slot ? `var(--series-ink-${slot})` : "#ffffff");

export function describeShare(p: Contribution): string {
  const n = (v: number, one: string) => `${v} ${one}${v === 1 ? "" : "s"}`;
  const parts = [p.posts && n(p.posts, "post"), p.tasks && `${n(p.tasks, "task")} done`, p.discussions && n(p.discussions, "discussion")].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Nothing added yet";
}

/** One bar, one block per person, as wide as their share. `thin` is for lists, where the names are shown elsewhere. */
export function ContributionBar({ people, thin, className }: { people: Contribution[]; thin?: boolean; className?: string }) {
  const parts = people.filter((p) => p.points > 0);
  const label = parts.length ? parts.map((p) => `${p.name} ${p.percent}%`).join(", ") : "No contributions yet";
  if (!parts.length) return <div role="img" aria-label={label} className={cn("w-full rounded-full bg-press", thin ? "h-2" : "h-7 rounded-[6px]", className)} />;
  if (thin)
    return (
      <div role="img" aria-label={label} title={label} className={cn("flex h-2 w-full gap-0.5 overflow-hidden rounded-full", className)}>
        {parts.map((p) => (
          <span key={p.key} className="h-full min-w-1" style={{ flex: `${p.points} 1 0`, background: fill(p.slot) }} />
        ))}
      </div>
    );
  return (
    <div className={cn("flex h-7 w-full gap-0.5", className)} role="group" aria-label="Contribution by member">
      {parts.map((p) => (
        <Tip key={p.key} label={`${p.name}: ${p.percent}% · ${describeShare(p)}`}>
          <span
            tabIndex={0}
            role="img"
            aria-label={`${p.name}: ${p.percent}%, ${describeShare(p)}`}
            className="flex h-full min-w-1 items-center overflow-hidden rounded-[4px] px-2 text-footnote font-semibold"
            style={{ flex: `${p.points} 1 0`, background: fill(p.slot), color: ink(p.slot), paddingInline: p.percent < 12 ? 0 : undefined }}
          >
            {p.percent >= 12 && <span className="num">{p.percent}%</span>}
          </span>
        </Tip>
      ))}
    </div>
  );
}

/** The bar with a row per member: what they did and their share. */
export function ContributionCard({ people, note }: { people: Contribution[]; note: string }) {
  const rows = people.filter((p) => p.active || p.points > 0);
  return (
    <section>
      <div className="px-4 pb-2">
        <h2 className="text-headline font-semibold">Contribution</h2>
      </div>
      <div className="rounded-group border border-separator bg-surface p-4">
        <ContributionBar people={rows} />
        {rows.length === 0 ? (
          <p className="mt-3 text-subhead text-fg-2">Add members on the Team tab. Their share shows here as they post.</p>
        ) : (
          <ul className="mt-3 divide-y divide-separator">
            {rows.map((p) => (
              <li key={p.key} className="flex items-center gap-3 py-2">
                <span className="size-3 shrink-0 rounded-[3px]" style={{ background: fill(p.slot) }} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body text-fg">{p.name}</span>
                  <span className="block truncate text-footnote text-fg-2">{describeShare(p)}</span>
                </span>
                <span className={cn("num text-headline font-semibold", p.points ? "text-fg" : "text-fg-3")}>{p.percent}%</span>
              </li>
            ))}
          </ul>
        )}
        <details className="mt-2 text-footnote text-fg-2">
          <summary className="cursor-pointer text-accent">How this is counted</summary>
          <p className="mt-1.5">{note} A lead can correct the size of a post.</p>
        </details>
      </div>
    </section>
  );
}
