import type { Metadata } from "next";
import Link from "next/link";
import { FlaskConical, Plus } from "lucide-react";
import { requireActor } from "@/platform/auth/actor";
import { listResearch, researchCounts, type ResearchView } from "@/modules/research/queries";
import { decisionLabel, decisionTone } from "@/modules/research/schema";
import { ContributionBar } from "@/modules/research/components/contribution";
import { projectStatusText, projectStatusTone } from "@/modules/projects/schema";
import { Page } from "@/platform/ui/page";
import { AvatarStack } from "@/platform/ui/avatar";
import { Badge } from "@/platform/ui/badge";
import { Button } from "@/platform/ui/button";
import { Due } from "@/platform/ui/due";
import { Empty } from "@/platform/ui/empty";
import { SearchField } from "@/platform/ui/search";
import { SegmentedLinks } from "@/platform/ui/segmented";
import { withParam } from "@/platform/lib/url";

export const metadata: Metadata = { title: "R&D" };

const VIEWS: ResearchView[] = ["open", "mine", "finished", "all"];

export default async function ResearchListPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireActor();
  const sp = await searchParams;
  const view = VIEWS.find((v) => v === sp.view) ?? "open";
  const [rows, counts] = await Promise.all([listResearch(actor, { view, q: sp.q }), researchCounts(actor)]);
  const base = "/manage/research";
  const canCreate = actor.can("projects.create");
  const create = (
    <Button asChild size="sm">
      <Link href="/manage/research/new">
        <Plus /> New research
      </Link>
    </Button>
  );
  return (
    <Page title="R&D" subtitle="Find out whether an idea is worth building: what the team learns, who contributed, and the decision." actions={canCreate ? create : undefined}>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <SegmentedLinks
          value={view}
          options={[
            { value: "open", label: "Running", count: counts.open, href: withParam(base, sp, "view", undefined) },
            ...(actor.access.memberProjectIds.size ? [{ value: "mine", label: "Mine", href: withParam(base, sp, "view", "mine") }] : []),
            { value: "finished", label: "Finished", count: counts.finished, href: withParam(base, sp, "view", "finished") },
            { value: "all", label: "All", count: counts.all, href: withParam(base, sp, "view", "all") },
          ]}
        />
        <SearchField placeholder="Search research" className="lg:w-80" />
      </div>
      {rows.length === 0 ? (
        <div className="rounded-group border border-separator bg-surface">
          <Empty icon={<FlaskConical />} title={sp.q ? "No research matches" : view === "finished" ? "Nothing finished yet" : "No research here"} action={!sp.q && canCreate && view !== "finished" ? create : undefined}>
            {sp.q ? "Try another word or the project code." : "Start one for an idea you want to check: add the people, and everyone posts what they find."}
          </Empty>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {rows.map((r) => {
            const done = r.status === "DELIVERED" || r.status === "CLOSED" || r.status === "CANCELLED";
            return (
              <Link key={r.id} href={`${base}/${r.id}`} className="flex flex-col gap-3 rounded-group border border-separator bg-surface p-5 transition-colors hover:bg-hover">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="line-clamp-2 text-headline font-semibold text-fg">{r.name}</h2>
                    <p className="num mt-0.5 text-subhead text-fg-2">{r.code}</p>
                  </div>
                  {done && r.researchOutcome ? <Badge tone={decisionTone[r.researchOutcome.decision]}>{decisionLabel[r.researchOutcome.decision]}</Badge> : <Badge tone={projectStatusTone[r.status]}>{projectStatusText("RESEARCH", r.status)}</Badge>}
                </div>
                {r.summary && <p className="line-clamp-2 text-body text-fg-2">{r.summary.replace(/^\s*- /gm, "").replaceAll("**", "")}</p>}
                <div className="mt-auto space-y-3 pt-1">
                  {r.contribution && <ContributionBar people={r.contribution.people} thin />}
                  <div className="flex items-end justify-between gap-3">
                    <div className="space-y-1.5">
                      {r.members.length ? <AvatarStack names={r.members} /> : <span className="text-subhead text-fg-3">No members yet</span>}
                      <p className="text-subhead text-fg-2">
                        <span className="num">{r._count.researchEntries}</span> {r._count.researchEntries === 1 ? "finding" : "findings"} · <span className="num">{r._count.tickets}</span> open {r._count.tickets === 1 ? "task" : "tasks"}
                      </p>
                    </div>
                    {r.internalDeliveryOn && <Due date={r.internalDeliveryOn} done={done} className="text-right text-subhead" />}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </Page>
  );
}
