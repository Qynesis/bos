import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Badge, type Tone } from "@/platform/ui/badge";
import { SegmentedLinks } from "@/platform/ui/segmented";
import type { Actor } from "@/platform/auth/actor";
import type { ReportItem } from "../queries";
import { moodLabel } from "../schema";

const moodTone: Record<string, Tone> = { great: "success", good: "accent", okay: "neutral", stuck: "warning" };

export function MoodBadge({ mood }: { mood: string | null }) {
  if (!mood || !(mood in moodLabel)) return null;
  return <Badge tone={moodTone[mood]}>{moodLabel[mood as keyof typeof moodLabel]}</Badge>;
}

export function hoursOf(items: ReportItem[]) {
  return items.reduce((s, i) => s + (i.hours ?? 0), 0);
}

export function fmtHours(h: number) {
  return `${h.toLocaleString("en-US", { maximumFractionDigits: 2 })} h`;
}

/** The work rows of one report. */
export function ReportItems({ items }: { items: ReportItem[] }) {
  return (
    <ul className="divide-y divide-separator">
      {items.map((i) => (
        <li key={i.id} className="flex gap-3 py-2.5">
          <div className="min-w-0 flex-1">
            {(i.project || i.ticket) && (
              <p className="mb-0.5 flex flex-wrap gap-x-2 text-footnote text-fg-2">
                {i.project && (
                  <Link href={`/manage/projects/${i.project.id}`} className="hover:text-accent">
                    {i.project.code} · {i.project.name}
                  </Link>
                )}
                {i.ticket && (
                  <Link href={`/manage/tickets/${i.ticket.id}`} className="num hover:text-accent">
                    {i.ticket.key}
                  </Link>
                )}
              </p>
            )}
            <p className="whitespace-pre-line text-body">{i.summary}</p>
            {i.blockers && (
              <p className="mt-1 flex items-start gap-1.5 rounded-control bg-warning-soft px-2.5 py-1.5 text-subhead">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
                <span>
                  <span className="sr-only">Blocked: </span>
                  {i.blockers}
                </span>
              </p>
            )}
          </div>
          <span className="num shrink-0 text-subhead text-fg-2">{i.hours !== null ? fmtHours(i.hours) : ""}</span>
        </li>
      ))}
    </ul>
  );
}

export function ReportTabs({ actor, value }: { actor: Actor; value: "mine" | "team" }) {
  if (!actor.can("reports.daily.view_team")) return null;
  return (
    <div className="mb-5">
      <SegmentedLinks
        value={value}
        options={[
          { value: "mine", label: "My report", href: "/manage/reports" },
          { value: "team", label: "Team", href: "/manage/reports/team" },
        ]}
      />
    </div>
  );
}
