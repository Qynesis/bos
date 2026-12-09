import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, CalendarClock, CheckCircle2, CircleSlash, MessageCircle } from "lucide-react";
import { requireActor } from "@/platform/auth/actor";
import { Page } from "@/platform/ui/page";
import { Group, KV } from "@/platform/ui/group";
import { Button } from "@/platform/ui/button";
import { Avatar, AvatarStack } from "@/platform/ui/avatar";
import { Badge } from "@/platform/ui/badge";
import { Due } from "@/platform/ui/due";
import { cn } from "@/platform/ui/cn";
import { dateTime, dhakaISO, relativeTime, shortDate } from "@/platform/lib/dates";
import { getMilestone, milestoneOptions, ownerOptions, requirementsForScope, ticketsForScope } from "@/modules/milestones/queries";
import { HealthBadge, ProgressBar } from "@/modules/milestones/components/display";
import { AddTicketsButton, Checklist, MilestoneActions, RequirementScope } from "@/modules/milestones/components/milestone-forms";
import { dayDiff, milestoneKindLabel } from "@/modules/milestones/schema";
import { ticketKindLabel, ticketStatusLabel, type TicketStatus } from "@/modules/work/ticket-schema";
import * as A from "../../../milestone-actions";

export async function generateMetadata({ params }: { params: Promise<{ mid: string }> }): Promise<Metadata> {
  const actor = await requireActor();
  const m = await getMilestone(actor, (await params).mid);
  return { title: m ? `${m.title} · ${m.project.code}` : "Milestone" };
}

const STAGES: TicketStatus[] = ["IN_PROGRESS", "IN_REVIEW", "APPROVED", "OPEN", "DONE", "REJECTED"];

export default async function MilestonePage({ params }: { params: Promise<{ id: string; mid: string }> }) {
  const actor = await requireActor();
  const { id, mid } = await params;
  const m = await getMilestone(actor, mid);
  if (!m || m.project.id !== id) notFound();
  const base = `/manage/projects/${id}`;
  const [owners, targets, scopeTickets, reqs] = await Promise.all([
    m.can.edit ? ownerOptions(id) : Promise.resolve([]),
    m.can.complete || m.can.cancel ? milestoneOptions(id) : Promise.resolve([]),
    m.can.scope ? ticketsForScope(id, mid) : Promise.resolve([]),
    m.can.scope ? requirementsForScope(id) : Promise.resolve([]),
  ]);
  const checksLeft = m.checks.filter((c) => !c.done).length;
  const reqsLeft = m.requirements.filter((r) => !r.done).length;
  const slip = m.originalDueOn && m.dueOn && m.originalDueOn !== m.dueOn ? dayDiff(m.originalDueOn, m.dueOn) : 0;
  const byStage = STAGES.map((s) => ({ status: s, tickets: m.tickets.filter((t) => t.status === s) })).filter((g) => g.tickets.length);
  const ticketsDone = m.tickets.filter((t) => t.status === "DONE").length;
  const ticketsInScope = m.tickets.filter((t) => t.status !== "REJECTED").length;

  return (
    <Page
      title={m.title}
      width="wide"
      back={{ href: `${base}?tab=milestones`, label: m.project.name }}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <HealthBadge health={m.health} />
          <span>{milestoneKindLabel[m.kind]}</span>
          <span aria-hidden>·</span>
          <Link href={base} className="text-accent hover:underline">
            <span className="num">{m.project.code}</span> {m.project.name}
          </Link>
        </span>
      }
      actions={
        <>
          {m.project.channelId && actor.can("messages.use") && (
            <Button asChild size="sm" variant="secondary">
              <Link href={`/manage/messages/${m.project.channelId}`}>
                <MessageCircle /> Channel
              </Link>
            </Button>
          )}
          <MilestoneActions
            can={m.can}
            values={{ title: m.title, goal: m.goal, kind: m.kind, ownerId: m.owner?.id ?? null, startOn: m.startOn, dueOn: m.dueOn }}
            owners={owners}
            atRisk={m.atRisk}
            riskNote={m.riskNote}
            open={m.ticketsOpen}
            checksLeft={checksLeft}
            reqsLeft={reqsLeft}
            targets={targets.filter((t) => t.id !== mid)}
            projectHref={`${base}?tab=milestones`}
            actions={{
              update: A.updateMilestoneAction.bind(null, mid),
              reschedule: A.rescheduleMilestoneAction.bind(null, mid),
              start: A.startMilestoneAction.bind(null, mid),
              risk: A.setRiskAction.bind(null, mid),
              complete: A.completeMilestoneAction.bind(null, mid),
              cancel: A.cancelMilestoneAction.bind(null, mid),
              reopen: A.reopenMilestoneAction.bind(null, mid),
              remove: A.deleteMilestoneAction.bind(null, mid),
            }}
          />
        </>
      }
    >
      <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-8">
          {m.atRisk && !m.closed && (
            <p className="flex items-start gap-3 rounded-group border border-warning/40 bg-warning-soft px-4 py-3 text-body text-fg">
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-[#b26f00] dark:text-warning" aria-hidden />
              <span>
                <span className="font-semibold">At risk.</span> {m.riskNote}
              </span>
            </p>
          )}
          {m.status === "DONE" && (
            <p className="flex items-start gap-3 rounded-group border border-success/30 bg-success-soft px-4 py-3 text-body text-fg">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
              <span>
                <span className="font-semibold">Done {m.doneAt ? shortDate(m.doneAt) : ""}.</span> {m.closingNote}
                {m.dueOn && m.doneAt && <span className="text-fg-2"> {doneVsDue(m.doneAt, m.dueOn)}</span>}
              </span>
            </p>
          )}
          {m.status === "CANCELLED" && (
            <p className="flex items-start gap-3 rounded-group border border-separator bg-press px-4 py-3 text-body text-fg">
              <CircleSlash className="mt-0.5 size-5 shrink-0 text-fg-2" aria-hidden />
              <span>
                <span className="font-semibold">Cancelled {m.cancelledAt ? shortDate(m.cancelledAt) : ""}.</span> {m.closingNote}
              </span>
            </p>
          )}

          <section className="rounded-group border border-separator bg-surface p-5">
            {m.goal ? <p className="whitespace-pre-wrap text-body leading-relaxed text-fg">{m.goal}</p> : <p className="text-body text-fg-3">No goal written yet.</p>}
            <div className="mt-5 flex items-end justify-between gap-4">
              <div>
                <p className="num text-[34px] font-semibold leading-none tracking-tight">{m.progress.pct}%</p>
                <p className="mt-1.5 text-subhead text-fg-2">
                  {[ticketsInScope ? `${ticketsDone} of ${ticketsInScope} tickets done` : "No tickets yet", m.checks.length ? `${m.checks.length - checksLeft} of ${m.checks.length} done-when ticked` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="text-right">
                {m.dueOn ? (
                  <Due date={m.dueOn} done={m.closed} />
                ) : (
                  <span className="text-subhead text-fg-3">No due date</span>
                )}
              </div>
            </div>
            <ProgressBar pct={m.progress.pct} health={m.health} className="mt-3 h-2" label={`${m.progress.pct}% done`} />
          </section>

          <Checklist
            items={m.checks}
            canTick={m.can.tick}
            canAdd={m.can.checks}
            canRemove={m.can.manage && m.can.checks}
            actions={{ add: A.addCheckAction.bind(null, mid), toggle: A.toggleCheckAction, remove: A.removeCheckAction }}
          />

          <section>
            <div className="flex items-end justify-between gap-3 px-4 pb-2">
              <div>
                <h2 className="text-headline font-semibold">Tickets</h2>
                <p className="mt-0.5 text-subhead text-fg-2">
                  {m.tickets.length ? `${m.ticketsOpen} open · ${ticketsDone} done` : "The work that delivers this milestone. A ticket counts towards one milestone."}
                </p>
              </div>
              {m.can.scope && <AddTicketsButton tickets={scopeTickets} projectCode={m.project.code} action={A.addTicketsAction.bind(null, mid)} />}
            </div>
            {byStage.length > 0 && (
              <div className="overflow-hidden rounded-group border border-separator bg-surface">
                {byStage.map((g) => (
                  <div key={g.status}>
                    <p className="border-b border-separator bg-grouped px-4 py-1.5 text-footnote font-semibold text-fg-2">
                      {ticketStatusLabel[g.status]} <span className="num font-normal text-fg-3">{g.tickets.length}</span>
                    </p>
                    <ul className="inset-rows" style={{ ["--inset" as string]: "16px" }}>
                      {g.tickets.map((t) => {
                        const closed = t.status === "DONE" || t.status === "REJECTED";
                        return (
                          <li key={t.id}>
                            <Link href={`/manage/tickets/${t.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-hover">
                              <span className="min-w-0 flex-1">
                                <span className={cn("block truncate text-body", closed ? "text-fg-2" : "text-fg", t.status === "REJECTED" && "line-through decoration-fg-3")}>
                                  {t.priority === 1 && !closed && <span className="mr-2 inline-block size-2 rounded-full bg-danger align-middle" aria-label="Urgent" />}
                                  {t.title}
                                </span>
                                <span className="block text-subhead text-fg-2">
                                  <span className="num">{t.ref}</span> · {ticketKindLabel[t.kind]}
                                </span>
                              </span>
                              {t.assignees.length > 0 && <AvatarStack names={t.assignees} size={22} max={3} />}
                              {t.dueOn && !closed && <Due date={t.dueOn} className="hidden shrink-0 text-right sm:block" />}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>

          {(m.requirements.length > 0 || m.can.scope) && (
            <RequirementScope
              linked={m.requirements}
              available={reqs.filter((r) => r.milestoneId !== mid && !r.otherClosed).map((r) => ({ id: r.id, title: r.title, other: r.other }))}
              canEdit={m.can.scope}
              action={A.linkRequirementAction.bind(null, mid)}
            />
          )}
        </div>

        <div className="min-w-0 space-y-8">
          <Group title="Details">
            <KV label="Owner">
              {m.owner ? (
                <span className="inline-flex items-center gap-2">
                  <Avatar name={m.owner.name} size={22} />
                  {m.owner.name}
                </span>
              ) : (
                <span className="text-fg-3">Nobody yet</span>
              )}
            </KV>
            <KV label="Kind">{milestoneKindLabel[m.kind]}</KV>
            <KV label="Starts">{m.startOn ? shortDate(m.startOn) : null}</KV>
            <KV label="Due">{m.dueOn ? <span className="num">{shortDate(m.dueOn)}</span> : null}</KV>
            {slip !== 0 && (
              <KV label="First promised">
                <span className="text-right">
                  <span className="num">{shortDate(m.originalDueOn)}</span>
                  <span className={cn("block text-subhead", slip > 0 ? "text-[#b26f00] dark:text-warning" : "text-fg-2")}>
                    {slip > 0 ? `+${slip}` : slip} days{m.slipCount ? `, moved ${m.slipCount} time${m.slipCount === 1 ? "" : "s"}` : ""}
                  </span>
                </span>
              </KV>
            )}
            <KV label="Started">{m.startedAt ? shortDate(m.startedAt) : <span className="text-fg-3">Not yet</span>}</KV>
            <KV label="Status">
              <Badge tone={m.closed ? (m.status === "DONE" ? "success" : "neutral") : "accent"}>{m.closed ? (m.status === "DONE" ? "Done" : "Cancelled") : m.status === "IN_PROGRESS" ? "In progress" : "Planned"}</Badge>
            </KV>
          </Group>

          <Group title="History" description="Every change, newest first. Date moves keep their reason.">
            {m.history.map((h) => {
              const moved = h.action === "milestone.reschedule";
              return (
                <div key={h.id} className="flex gap-3 px-4 py-2.5">
                  {moved ? <CalendarClock className="mt-0.5 size-4 shrink-0 text-[#b26f00] dark:text-warning" aria-label="Date moved" /> : <span className="mt-2 size-1.5 shrink-0 rounded-full bg-fg-3" aria-hidden />}
                  <div className="min-w-0 flex-1">
                    <p className="text-body text-fg">{h.summary}</p>
                    <p className="text-subhead text-fg-2">
                      {h.actor} · <time dateTime={h.at} title={dateTime(h.at)}>{relativeTime(h.at)}</time>
                    </p>
                  </div>
                </div>
              );
            })}
          </Group>
        </div>
      </div>
    </Page>
  );
}

function doneVsDue(doneAt: string, dueOn: string) {
  const d = dayDiff(dueOn, dhakaISO(new Date(doneAt)));
  if (d > 0) return `(${d} day${d === 1 ? "" : "s"} after the due date)`;
  if (d < 0) return `(${-d} day${d === -1 ? "" : "s"} early)`;
  return "(on the due date)";
}
