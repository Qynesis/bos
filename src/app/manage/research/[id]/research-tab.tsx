import Link from "next/link";
import { FlaskConical } from "lucide-react";
import type { Actor } from "@/platform/auth/actor";
import { canLeadResearch, isOpenResearch } from "@/modules/research/access";
import { FEED_PAGE, researchFeed, researchTasks } from "@/modules/research/queries";
import { decisionLabel, decisionTone, ENTRY_KINDS, entryKindPlural } from "@/modules/research/schema";
import { SCORING_NOTE } from "@/modules/research/contribution";
import { ContributionCard } from "@/modules/research/components/contribution";
import { EntryCard } from "@/modules/research/components/entry-card";
import { AddEntryBar } from "@/modules/research/components/entry-form";
import { FinishButton, ReopenButton, ReportMenu, StartExecutionButton } from "@/modules/research/components/outcome";
import { RichText } from "@/modules/research/components/rich-text";
import { userNames } from "@/modules/projects/queries";
import type { ProjectKind, ProjectStatus } from "@/modules/projects/schema";
import { assignablePeople } from "@/modules/work/tickets-queries";
import { NewTicketButton } from "@/modules/work/components/ticket-forms";
import { ticketKindLabel, ticketStatusLabel } from "@/modules/work/ticket-schema";
import { milestoneFilterOptions } from "@/modules/milestones/queries";
import { db } from "@/platform/db";
import { longDate } from "@/platform/lib/dates";
import { withParam } from "@/platform/lib/url";
import { Badge } from "@/platform/ui/badge";
import { Button } from "@/platform/ui/button";
import { Due } from "@/platform/ui/due";
import { Empty } from "@/platform/ui/empty";
import { ParamSelect, SearchField } from "@/platform/ui/search";
import { openTicketAction } from "../../tickets/actions";
import * as A from "../actions";

type Project = { id: string; code: string; name: string; kind: ProjectKind; status: ProjectStatus };

/** Report and finish buttons in the page's toolbar. */
export async function ResearchHeaderActions({ actor, project }: { actor: Actor; project: Project }) {
  const open = isOpenResearch(project);
  const lead = canLeadResearch(actor, project.id);
  const [outcome, openTasks] = await Promise.all([
    db.researchOutcome.findUnique({ where: { projectId: project.id } }),
    db.ticket.count({ where: { projectId: project.id, status: { in: ["OPEN", "APPROVED", "IN_PROGRESS", "IN_REVIEW"] } } }),
  ]);
  return (
    <>
      <ReportMenu projectId={project.id} final={!open && Boolean(outcome)} />
      {open && lead && <FinishButton action={A.finishResearchAction.bind(null, project.id)} openTasks={openTasks} values={outcome ? { decision: outcome.decision, conclusion: outcome.conclusion, nextSteps: outcome.nextSteps } : {}} />}
    </>
  );
}

/** What the members found, who contributed how much, and the work still to do. */
export async function ResearchTab({ actor, project, base, sp }: { actor: Actor; project: Project; base: string; sp: Record<string, string | undefined> }) {
  const feed = await researchFeed(actor, project, { kind: sp.type, by: sp.by, q: sp.q, post: sp.post, take: Number(sp.show) || undefined });
  if (!feed) return null;
  const { id } = project;
  const canAddTask = actor.can("tickets.create", id) && project.status !== "CANCELLED" && project.status !== "CLOSED";
  const canDelegate = canAddTask && actor.can("tickets.approve", id) && actor.can("tickets.assign", id);
  const [tasks, people, milestones, names] = await Promise.all([
    researchTasks(id),
    canDelegate ? assignablePeople(id) : Promise.resolve([]),
    canAddTask ? milestoneFilterOptions(id) : Promise.resolve([]),
    userNames([feed.outcome?.finishedById ?? null]),
  ]);
  // Research that is still the home tab keeps a clean address; on a product it needs ?tab=research.
  const here = { ...sp, post: undefined, show: undefined };
  const filtered = Boolean(sp.type || sp.by || sp.q);
  const outcome = feed.open ? null : feed.outcome;
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr]">
      <div className="lg:col-start-2 lg:row-start-1">
        <ContributionCard people={feed.contribution.people} note={SCORING_NOTE} />
      </div>

      <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-span-2 lg:row-start-1">
        {outcome && (
          <section className="space-y-3 rounded-group border border-separator bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={decisionTone[outcome.decision]}>{decisionLabel[outcome.decision]}</Badge>
                <span className="text-subhead text-fg-2">
                  Finished {longDate(outcome.finishedAt)}
                  {names.get(outcome.finishedById) ? ` by ${names.get(outcome.finishedById)}` : ""}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <ReportMenu projectId={id} final />
                {feed.can.lead && project.kind === "RESEARCH" && <ReopenButton action={A.reopenResearchAction.bind(null, id)} />}
                {feed.can.lead && project.kind === "RESEARCH" && project.status === "DELIVERED" && outcome.decision === "GO" && <StartExecutionButton action={A.startExecutionAction.bind(null, id)} />}
              </div>
            </div>
            <h2 className="text-headline font-semibold">Conclusion</h2>
            <RichText text={outcome.conclusion} />
            {outcome.nextSteps && (
              <>
                <h3 className="pt-1 text-body font-semibold">Next steps</h3>
                <RichText text={outcome.nextSteps} />
              </>
            )}
          </section>
        )}
        {!feed.open && !outcome && project.kind === "RESEARCH" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-group bg-warning-soft px-4 py-3 text-body">
            <span>This research was closed without a conclusion, so its report is still a working copy.</span>
            {feed.can.lead && <ReopenButton action={A.reopenResearchAction.bind(null, id)} />}
          </div>
        )}

        {feed.can.post && !feed.single && <AddEntryBar projectId={id} action={A.addEntryAction.bind(null, id)} />}

        {feed.single ? (
          <Link href={withParam(base, here, "post", undefined)} className="inline-block px-4 text-body text-accent">
            Show all findings
          </Link>
        ) : (
          feed.count > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <SearchField placeholder="Search findings" className="w-full sm:w-64" />
              <ParamSelect param="type" label="Type">
                <option value="">All types</option>
                {ENTRY_KINDS.filter((k) => feed.kinds[k]).map((k) => (
                  <option key={k} value={k}>
                    {entryKindPlural[k]} ({feed.kinds[k]})
                  </option>
                ))}
              </ParamSelect>
              <ParamSelect param="by" label="Posted by">
                <option value="">Everyone</option>
                {feed.authors.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </ParamSelect>
            </div>
          )
        )}

        {feed.entries.length === 0 ? (
          <div className="rounded-group border border-separator bg-surface">
            <Empty icon={<FlaskConical />} title={feed.single ? "This post was removed" : filtered ? "Nothing matches" : "No findings yet"}>
              {feed.single ? "The person who posted it, or a lead, took it out of the research." : filtered ? "Try another type, person or word." : feed.can.post ? "Post the first one: a document, a picture, a video, a link, a remark or a calculation." : "What the members find shows here."}
            </Empty>
          </div>
        ) : (
          <div className="space-y-4">
            {feed.entries.map((e) => (
              <EntryCard
                key={e.id}
                e={e}
                me={actor.userId}
                canWrite={feed.can.post}
                canModerate={feed.can.lead}
                actions={{
                  update: A.updateEntryAction.bind(null, e.id),
                  remove: A.removeEntryAction.bind(null, e.id),
                  size: A.setEntrySizeAction.bind(null, e.id),
                  comment: A.addCommentAction.bind(null, e.id),
                  removeComment: A.removeCommentAction,
                }}
              />
            ))}
            {feed.total > feed.entries.length && (
              <div className="flex justify-center">
                <Button asChild variant="secondary">
                  <Link href={withParam(base, here, "show", String(feed.take + FEED_PAGE))} scroll={false}>
                    Show more ({feed.total - feed.entries.length} left)
                  </Link>
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      <section className="lg:col-start-2 lg:row-start-2">
        <div className="flex items-end justify-between gap-3 px-4 pb-2">
          <div>
            <h2 className="text-headline font-semibold">Tasks and deadlines</h2>
            <p className="mt-0.5 text-subhead text-fg-2">{tasks.open + tasks.done ? `${tasks.open} open · ${tasks.done} done` : "Tasks and issues with a date and a person"}</p>
          </div>
          {canAddTask && <NewTicketButton action={openTicketAction} projects={[]} projectId={id} milestones={milestones.filter((m) => m.open)} people={people} canDelegate={canDelegate} label="Add" />}
        </div>
        <div className="overflow-hidden rounded-group border border-separator bg-surface">
          {tasks.rows.length === 0 ? (
            <p className="px-4 py-4 text-body text-fg-2">{tasks.done ? "Everything is done." : "Nothing to do yet."}</p>
          ) : (
            <ul className="divide-y divide-separator">
              {tasks.rows.map((t) => (
                <li key={t.id}>
                  <Link href={`/manage/tickets/${t.id}`} className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-hover">
                    <span className="min-w-0">
                      <span className="block text-body font-medium text-fg">{t.title}</span>
                      <span className="block truncate text-footnote text-fg-2">
                        {ticketKindLabel[t.kind]} · {ticketStatusLabel[t.status]} · {t.assignees.map((a) => a.employee.fullName).join(", ") || "Nobody assigned"}
                      </span>
                    </span>
                    {t.dueOn && <Due date={t.dueOn} className="shrink-0 text-right text-subhead" />}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        {tasks.open + tasks.done > 0 && (
          <Link href={`${base}?tab=tickets`} className="mt-2 inline-block px-4 text-subhead text-accent">
            All tasks, with remarks and board
          </Link>
        )}
      </section>
    </div>
  );
}
