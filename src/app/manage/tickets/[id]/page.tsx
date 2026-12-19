import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActor } from "@/platform/auth/actor";
import { db } from "@/platform/db";
import { assignablePeople, getTicket } from "@/modules/work/tickets-queries";
import { ticketKindLabel, ticketPriorityLabel, ticketStatusLabel, ticketStatusTone, type TicketStatus } from "@/modules/work/ticket-schema";
import { CommentBox, EditTicketButton, TicketActions } from "@/modules/work/components/ticket-forms";
import { Page } from "@/platform/ui/page";
import { Group, KV } from "@/platform/ui/group";
import { Badge } from "@/platform/ui/badge";
import { Avatar } from "@/platform/ui/avatar";
import { Due } from "@/platform/ui/due";
import { relativeTime, shortDate, toISODate } from "@/platform/lib/dates";
import { projectKindLabel } from "@/modules/projects/schema";
import * as A from "../actions";
import { milestoneOptions } from "@/modules/milestones/queries";
import { TicketMilestonePicker } from "@/modules/milestones/components/milestone-forms";
import { setTicketMilestoneAction } from "../../projects/milestone-actions";
import { isClosedMilestone, type MilestoneStatus } from "@/modules/milestones/schema";

export const metadata: Metadata = { title: "Ticket" };

type Ev = { id: string; type: string; actorId: string; body: string | null; data: unknown; createdAt: Date };

function describe(e: Ev, people: Map<string, string>, users: Map<string, string>): string {
  const d = (e.data ?? {}) as Record<string, unknown>;
  const list = (ids: unknown) => (Array.isArray(ids) ? ids.map((i) => people.get(String(i)) ?? "someone").join(", ") : "");
  switch (e.type) {
    case "opened":
      return "opened this ticket";
    case "routed":
      return `routed it to ${users.get(String(d.ownerUserId)) ?? "the owner"}${d.autoApprove ? ", approved automatically" : " for approval"}`;
    case "approved":
      return "approved it and took responsibility";
    case "rejected":
      return "rejected it";
    case "assigned": {
      const add = list(d.add);
      const rem = list(d.remove);
      return [add && `assigned ${add}`, rem && `removed ${rem}`].filter(Boolean).join(" and ") || "updated the assignment";
    }
    case "status":
      return `moved it to ${ticketStatusLabel[d.to as TicketStatus] ?? String(d.to)}`;
    case "reopened":
      return "reopened it";
    case "edited":
      return `edited ${Array.isArray(d.fields) ? d.fields.join(", ") : "the ticket"}`;
    case "milestone":
      return d.toTitle ? `put it in the milestone “${String(d.toTitle)}”` : `took it out of the milestone “${String(d.fromTitle ?? "")}”`;
    default:
      return e.type;
  }
}

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const { id } = await params;
  const t = await getTicket(actor, id);
  if (!t) notFound();
  const assigneeEmployeeIds = new Set<string>();
  for (const e of t.events) {
    const d = (e.data ?? {}) as Record<string, unknown>;
    for (const k of ["add", "remove"]) if (Array.isArray(d[k])) (d[k] as string[]).forEach((x) => assigneeEmployeeIds.add(x));
  }
  const [people, employees] = await Promise.all([
    t.can.approve || t.can.assign ? assignablePeople(t.projectId) : Promise.resolve([]),
    db.employee.findMany({ where: { id: { in: [...assigneeEmployeeIds] } }, select: { id: true, fullName: true } }),
  ]);
  const employeeNames = new Map(employees.map((e) => [e.id, e.fullName]));
  const ref = `${t.project.code}-${t.number}`;
  const closed = t.status === "DONE" || t.status === "REJECTED";
  const msLocked = Boolean(t.milestone && isClosedMilestone(t.milestone.status as MilestoneStatus));
  const canPickMilestone = !closed && !msLocked && (t.can.edit || actor.can("projects.update", t.projectId));
  const msOptions = canPickMilestone ? await milestoneOptions(t.projectId) : [];

  return (
    <Page
      title={t.title}
      width="full"
      back={{ href: "/manage/tickets", label: "Tickets" }}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone={ticketStatusTone[t.status as TicketStatus]}>{ticketStatusLabel[t.status as TicketStatus]}</Badge>
          <span className="num">{ref}</span>
          <span aria-hidden>·</span>
          <span>{ticketKindLabel[t.kind]}</span>
          <span aria-hidden>·</span>
          <Link href={`/manage/projects/${t.project.id}`} className="text-accent hover:underline">
            {t.project.name}
          </Link>
        </span>
      }
      actions={
        <>
          {t.can.edit && (
            <EditTicketButton
              action={A.editTicketAction.bind(null, id)}
              values={{ kind: t.kind, title: t.title, body: t.body, priority: t.priority, dueOn: toISODate(t.dueOn) }}
            />
          )}
          <TicketActions
            can={t.can}
            people={people}
            assigned={t.assignees.map((a) => a.employeeId)}
            approve={A.approveTicketAction.bind(null, id)}
            reject={A.rejectTicketAction.bind(null, id)}
            assign={A.assignTicketAction.bind(null, id)}
            move={A.moveTicketAction.bind(null, id)}
          />
        </>
      }
    >
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-8">
          {t.status === "OPEN" && (
            <p className="rounded-group bg-warning-soft px-4 py-3 text-body">
              Waiting for a manager to approve it and take responsibility. Work is assigned after approval.
            </p>
          )}
          <Group title="Details">
            {t.body ? <p className="whitespace-pre-wrap px-4 py-3 text-body leading-relaxed">{t.body}</p> : <p className="px-4 py-3 text-body text-fg-3">No details given.</p>}
          </Group>

          <section aria-label="Conversation and history">
            <h2 className="px-4 pb-2 text-headline font-semibold">Conversation</h2>
            <ol className="space-y-1">
              {t.events.map((e) =>
                e.type === "comment" || ((e.type === "rejected" || e.type === "approved" || e.type === "status") && e.body) ? (
                  <li key={e.id} className="flex gap-3 rounded-group border border-separator bg-surface px-4 py-3">
                    <Avatar name={t.names.get(e.actorId) ?? "?"} size={32} />
                    <div className="min-w-0 flex-1">
                      <p className="text-subhead">
                        <span className="font-semibold text-fg">{t.names.get(e.actorId) ?? "Someone"}</span>
                        {e.type !== "comment" && <span className="text-fg-2"> {describe(e, employeeNames, t.names)}</span>}
                        <span className="text-fg-3"> · {relativeTime(e.createdAt)}</span>
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-body leading-relaxed">{e.body}</p>
                    </div>
                  </li>
                ) : (
                  <li key={e.id} className="flex items-center gap-3 px-4 py-1.5 text-subhead text-fg-2">
                    <span className="flex size-8 justify-center">
                      <span className="mt-1 size-2 rounded-full bg-fg-3" aria-hidden />
                    </span>
                    <span>
                      <span className="font-medium text-fg">{t.names.get(e.actorId) ?? "Someone"}</span> {describe(e, employeeNames, t.names)}
                      <span className="text-fg-3"> · {relativeTime(e.createdAt)}</span>
                    </span>
                  </li>
                ),
              )}
            </ol>
            {t.can.comment && !closed && (
              <div className="mt-4 rounded-group border border-separator bg-surface p-4">
                <CommentBox action={A.commentTicketAction.bind(null, id)} />
              </div>
            )}
            {closed && <p className="mt-4 px-4 text-subhead text-fg-2">This ticket is closed. Reopen it to continue the conversation.</p>}
          </section>
        </div>

        <aside className="space-y-8">
          <Group title="Ticket">
            <KV label="Responsible">{t.responsibleId ? t.names.get(t.responsibleId) : <span className="text-fg-3">Not yet</span>}</KV>
            <KV label="Assigned">
              {t.assignees.length ? (
                <span className="flex flex-col items-end">
                  {t.assignees.map((a) => (
                    <span key={a.employeeId}>{a.employee.fullName}</span>
                  ))}
                </span>
              ) : (
                <span className="text-fg-3">Nobody</span>
              )}
            </KV>
            <KV label="Priority">{ticketPriorityLabel[t.priority]}</KV>
            <KV label="Due">
              <Due date={t.dueOn} done={closed} className="text-right" />
            </KV>
            <KV label="Opened by">{t.names.get(t.openedById)}</KV>
            <KV label="Opened">{shortDate(t.createdAt)}</KV>
            {t.firstResponseAt && <KV label="First response">{relativeTime(t.firstResponseAt)}</KV>}
            {t.closedAt && <KV label="Closed">{shortDate(t.closedAt)}</KV>}
            {t.route && <KV label="Routing">{t.route.autoApprove ? "Auto-approved by rule" : "Routed by rule"}</KV>}
          </Group>
          <Group title="Project">
            <KV label="Project">
              <Link href={`/manage/projects/${t.project.id}`} className="text-accent">
                {t.project.code}
              </Link>
            </KV>
            {t.project.client ? <KV label="Client">{t.project.client.name}</KV> : <KV label="Type">{projectKindLabel[t.project.kind]}</KV>}
            <KV label="Milestone">
              {canPickMilestone ? (
                <TicketMilestonePicker value={t.milestone?.id ?? null} options={msOptions} action={setTicketMilestoneAction.bind(null, t.id)} />
              ) : t.milestone ? (
                <Link href={`/manage/projects/${t.project.id}/milestones/${t.milestone.id}`} className="text-accent">
                  {t.milestone.title}
                </Link>
              ) : (
                <span className="text-fg-3">None</span>
              )}
            </KV>
          </Group>
        </aside>
      </div>
    </Page>
  );
}
