import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ExternalLink, FolderOpen, GitBranch, MessageCircle } from "lucide-react";
import type { Actor } from "@/platform/auth/actor";
import { employeeOptions, getProject, projectActivity, projectRoleOptions, userNames } from "@/modules/projects/queries";
import { clientOptions } from "@/modules/clients/queries";
import { projectHref, projectKindLabel, projectPriorityLabel, projectStatusText, projectStatusTone } from "@/modules/projects/schema";
import { EditProjectButton } from "@/modules/projects/components/project-forms";
import { RequirementsList, StatusButton, TeamList } from "@/modules/projects/components/project-parts";
import { milestoneFilterOptions, ownerOptions, projectMilestones, unplannedTicketCount } from "@/modules/milestones/queries";
import { MilestoneCardView, Roadmap } from "@/modules/milestones/components/display";
import { NewMilestoneButton } from "@/modules/milestones/components/milestone-forms";
import { createMilestoneAction } from "../milestone-actions";
import { Empty } from "@/platform/ui/empty";
import { Flag } from "lucide-react";
import { Page } from "@/platform/ui/page";
import { Group, KV } from "@/platform/ui/group";
import { Badge } from "@/platform/ui/badge";
import { Button } from "@/platform/ui/button";
import { SegmentedLinks } from "@/platform/ui/segmented";
import { Due, Progress } from "@/platform/ui/due";
import { formatMoney } from "@/platform/money";
import { relativeTime, shortDate, toISODate } from "@/platform/lib/dates";
import * as A from "../actions";
import { assignablePeople, assigneeFilterOptions, boardTickets, listTickets } from "@/modules/work/tickets-queries";
import { TicketTable } from "@/modules/work/components/ticket-table";
import { TicketBoard } from "@/modules/work/components/ticket-board";
import { LayoutSwitch, TicketFilterBar, type TicketLayout } from "@/modules/work/components/ticket-filters";
import { NewTicketButton } from "@/modules/work/components/ticket-forms";
import { TICKET_KINDS, type TicketKind } from "@/modules/work/ticket-schema";
import { withParam } from "@/platform/lib/url";
import { boardMoveAction, openTicketAction, quickAddTicketAction } from "../../tickets/actions";
import { listDocuments, studioOptions, templateOptions } from "@/modules/documents/queries";
import { DocumentTable } from "@/modules/documents/components/document-table";
import { NewDocumentButton } from "@/modules/documents/components/new-document";
import { createDocumentAction } from "../../documents/actions";
import { ledgerOptions, projectFinanceDetail } from "@/modules/finance/queries";
import { ProjectFinancePanel } from "@/modules/finance/components/project-finance";
import { addBudgetAction, addStaffAllocationAction, recordEntryAction, recordPayoutAction } from "../../finance/actions";
import { todayISO } from "@/platform/lib/dates";
import { canSeeResearch } from "@/modules/research/access";
import { ResearchHeaderActions, ResearchTab } from "../../research/[id]/research-tab";

const TABS = ["research", "overview", "milestones", "requirements", "team", "tickets", "documents", "finance", "activity"] as const;
type Tab = (typeof TABS)[number];

/**
 * One project, whatever it is for. Research opens under /manage/research and everything else under /manage/projects,
 * so the sidebar shows the right section; an address from the wrong section (an old link, or research that became a
 * product) is sent to the right one.
 */
export async function ProjectView({ actor, id, sp, section }: { actor: Actor; id: string; sp: Record<string, string | undefined>; section: "projects" | "research" }) {
  const p = await getProject(actor, id);
  if (!p) notFound();
  const base = projectHref(p);
  const isResearch = p.kind === "RESEARCH";
  if (isResearch !== (section === "research")) {
    const query = new URLSearchParams(Object.entries(sp).filter((x): x is [string, string] => typeof x[1] === "string"));
    redirect(`${base}${query.size ? `?${query}` : ""}`);
  }
  // Research that became a product keeps its findings on their own tab.
  const showResearch = canSeeResearch(actor, id) && (isResearch || p._count.researchEntries > 0);
  const home: Tab = isResearch && showResearch ? "research" : "overview";
  const requested: Tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? (sp.tab as Tab) : sp.post && showResearch ? "research" : home;
  const forClient = p.kind === "CLIENT";
  const hidden = (requested === "finance" && !p.canSeeMoney) || (requested === "documents" && !forClient) || (requested === "research" && !showResearch);
  const tab: Tab = hidden ? home : requested;
  const tabHref = (t: Tab) => (t === home ? base : `${base}?tab=${t}`);
  const canEdit = actor.can("projects.update", id);
  const canManageTeam = actor.can("projects.members.manage", id);
  const done = p.status === "DELIVERED" || p.status === "CLOSED" || p.status === "CANCELLED";
  const reqDone = p.requirements.filter((r) => r.done).length;

  const [clients, people, roles, activity] = await Promise.all([
    canEdit ? clientOptions(actor) : Promise.resolve([]),
    canManageTeam && tab === "team" ? employeeOptions() : Promise.resolve([]),
    canManageTeam && tab === "team" ? projectRoleOptions() : Promise.resolve([]),
    tab === "activity" || tab === "overview" ? projectActivity(id, tab === "activity" ? 200 : 8) : Promise.resolve([]),
  ]);
  const names = await userNames(activity.map((a) => a.actorId));
  const today = todayISO();
  const [milestones, owners, unplanned] =
    tab === "overview" || tab === "milestones"
      ? await Promise.all([
          projectMilestones(id),
          tab === "milestones" && canEdit ? ownerOptions(id) : Promise.resolve([]),
          tab === "milestones" ? unplannedTicketCount(id) : Promise.resolve(0),
        ])
      : [[], [], 0];
  const msHref = (mid: string) => `/manage/projects/${id}/milestones/${mid}`;
  const openMilestones = milestones.filter((m) => m.status === "PLANNED" || m.status === "IN_PROGRESS");
  const closedMilestones = milestones.filter((m) => m.status === "DONE" || m.status === "CANCELLED");
  const canPlan = canEdit && !done;
  const layout: TicketLayout = sp.layout === "table" ? "table" : "board";
  const ticketFilters = { projectId: id, kind: sp.kind, q: sp.q, who: sp.who, ms: sp.ms };
  const [tickets, closedTickets, board, ticketPeople, msFilter] =
    tab === "tickets"
      ? await Promise.all([
          layout === "table" ? listTickets(actor, { view: "all", ...ticketFilters }) : [],
          layout === "table" ? listTickets(actor, { view: "closed", ...ticketFilters }) : [],
          layout === "board" ? boardTickets(actor, { scope: "all", ...ticketFilters }) : null,
          assigneeFilterOptions(id),
          milestoneFilterOptions(id),
        ])
      : [[], [], null, [], []];
  const ticketsFiltered = Boolean(sp.kind || sp.q || sp.who || sp.ms);
  const canAddTicket = actor.can("tickets.create", id) && p.status !== "CANCELLED" && p.status !== "CLOSED";
  const canDelegate = canAddTicket && actor.can("tickets.approve", id) && actor.can("tickets.assign", id);
  const assignable = tab === "tickets" && canDelegate ? await assignablePeople(id) : [];
  const canDocs = forClient && actor.can("documents.view", id);
  const [docs, docOpts, docTemplates] =
    tab === "documents" && canDocs ? await Promise.all([listDocuments(actor, { projectId: id, status: "all" }), studioOptions(actor), templateOptions()]) : [[], null, []];
  const canBudget = actor.can("finance.budget.manage", id);
  const canRecordMoney = actor.can("finance.entry.create");
  const [finance, finOptions] =
    tab === "finance" ? await Promise.all([projectFinanceDetail(id), canBudget || canRecordMoney ? ledgerOptions() : Promise.resolve(null)]) : [null, null];
  const newDoc = (kind: "QUOTATION" | "INVOICE", variant?: "secondary") =>
    docOpts && actor.can(kind === "QUOTATION" ? "documents.quote.create" : "documents.invoice.create", id) ? (
      <NewDocumentButton
        kind={kind}
        variant={variant}
        action={createDocumentAction}
        clients={docOpts.clients}
        projects={docOpts.projects}
        templates={docTemplates}
        clientId={p.clientId ?? undefined}
        projectId={id}
      />
    ) : null;

  const members = p.members.map((m) => ({
    id: m.id,
    name: m.employee.fullName,
    designation: m.employee.designation?.name ?? null,
    role: m.role.name,
    roleKey: m.role.key,
    payBasis: m.payBasis,
    since: m.fromOn ? shortDate(m.fromOn) : null,
    hasAccount: Boolean(m.employee.userId),
  }));

  return (
    <Page
      title={p.name}
      width="wide"
      back={isResearch ? { href: "/manage/research", label: "R&D" } : { href: "/manage/projects", label: "Projects" }}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone={projectStatusTone[p.status]}>{projectStatusText(p.kind, p.status)}</Badge>
          <span className="num">{p.code}</span>
          <span aria-hidden>·</span>
          {p.client ? (
            p.canSeeClient ? (
              <Link href={`/manage/clients/${p.client.id}`} className="text-accent hover:underline">
                {p.client.name}
              </Link>
            ) : (
              <span>{p.client.name}</span>
            )
          ) : (
            <span>{projectKindLabel[p.kind]}</span>
          )}
        </span>
      }
      actions={
        <>
          {isResearch && showResearch && <ResearchHeaderActions actor={actor} project={p} />}
          {p.channel && actor.can("messages.use") && (
            <Button asChild size="sm" variant="secondary">
              <Link href={`/manage/messages/${p.channel.id}`}>
                <MessageCircle /> Channel
              </Link>
            </Button>
          )}
          {canEdit && <StatusButton action={A.changeStatusAction.bind(null, id)} status={p.status} kind={p.kind} />}
          {canEdit && (
            <EditProjectButton
              action={A.updateProjectAction.bind(null, id)}
              clients={p.canSeeClient ? clients.map((c) => ({ id: c.id, name: c.name, code: c.code })) : p.client ? [{ id: p.client.id, name: p.client.name, code: p.client.code }] : []}
              values={{
                name: p.name,
                kind: p.kind,
                clientId: p.clientId ?? undefined,
                summary: p.summary,
                status: p.status,
                priority: p.priority,
                startOn: toISODate(p.startOn),
                clientDeliveryOn: toISODate(p.clientDeliveryOn),
                internalDeliveryOn: toISODate(p.internalDeliveryOn),
                driveUrl: p.driveUrl,
                repoUrl: p.repoUrl,
                currency: p.currency,
              }}
            />
          )}
        </>
      }
    >
      <SegmentedLinks
        className="mb-6"
        value={tab}
        options={[
          ...(showResearch ? [{ value: "research", label: "Research", count: p._count.researchEntries || undefined, href: tabHref("research") }] : []),
          { value: "overview", label: "Overview", href: tabHref("overview") },
          { value: "milestones", label: "Milestones", count: p.milestones.filter((m) => m.status === "PLANNED" || m.status === "IN_PROGRESS").length || undefined, href: `${base}?tab=milestones` },
          ...(isResearch && !p.requirements.length ? [] : [{ value: "requirements", label: "Requirements", count: p.requirements.length, href: `${base}?tab=requirements` }]),
          { value: "team", label: "Team", count: p.members.length, href: `${base}?tab=team` },
          { value: "tickets", label: "Tickets", count: p._count.tickets, href: `${base}?tab=tickets` },
          ...(canDocs ? [{ value: "documents", label: "Quotes & invoices", href: `${base}?tab=documents` }] : []),
          ...(p.canSeeMoney ? [{ value: "finance", label: "Finance", href: `${base}?tab=finance` }] : []),
          { value: "activity", label: "Activity", href: `${base}?tab=activity` },
        ]}
      />

      {tab === "research" && <ResearchTab actor={actor} project={p} base={base} sp={sp} />}

      {tab === "overview" && (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="space-y-8">
            {p.summary && (
              <Group title="About">
                <p className="whitespace-pre-wrap px-4 py-3 text-body leading-relaxed">{p.summary}</p>
              </Group>
            )}
            <Group title={forClient ? "Delivery" : "Progress"}>
              <KV label={forClient ? "Internal delivery" : "Target date"}>
                <Due date={p.internalDeliveryOn} done={done} className="text-right" />
              </KV>
              {forClient && (
                <KV label="Client delivery (original)">
                  <Due date={p.clientDeliveryOn} done={done} className="text-right" />
                </KV>
              )}
              <KV label="Started">{p.startOn ? shortDate(p.startOn) : null}</KV>
              {!(isResearch && !p.requirements.length) && <KV label="Requirements">{p.requirements.length ? <Progress value={reqDone} total={p.requirements.length} className="ml-auto w-40" /> : null}</KV>}
              <KV label="Open issues">
                <span className="num">{p._count.tickets}</span>
              </KV>
              <KV label="Priority">{projectPriorityLabel[p.priority]}</KV>
              {forClient && p.canSeeMoney && <KV label="Contract value">{p.contractMinor !== null ? <span className="num">{formatMoney(p.contractMinor, p.currency)}</span> : "Set when a quotation is accepted"}</KV>}
            </Group>
            <Group
              title="Milestones"
              action={
                <Link href={`${base}?tab=milestones`} className="text-subhead text-accent">
                  {milestones.length ? "See all" : canPlan ? "Plan one" : ""}
                </Link>
              }
              bodyClassName="border-0 bg-transparent"
            >
              {milestones.length === 0 ? (
                <p className="rounded-group border border-separator bg-surface px-4 py-4 text-body text-fg-2">No milestones yet. Break the work into goals with dates, so everyone sees what&apos;s next.</p>
              ) : milestones.some((m) => m.dueOn && m.status !== "CANCELLED") ? (
                <Roadmap items={milestones} today={today} hrefFor={msHref} />
              ) : (
                <p className="rounded-group border border-separator bg-surface px-4 py-4 text-body text-fg-2">{milestones.length} milestone{milestones.length === 1 ? "" : "s"} without due dates yet.</p>
              )}
            </Group>
          </div>
          <div className="space-y-8">
            {p.client && p.canSeeClient && (
              <Group title="Client">
                <KV label="Name">
                  <Link href={`/manage/clients/${p.client.id}`} className="text-accent">
                    {p.client.name}
                  </Link>
                </KV>
                <KV label="Phone">{p.client.phone ? <a href={`tel:${p.client.phone}`}>{p.client.phone}</a> : null}</KV>
                <KV label="Email">{p.client.email}</KV>
                {p.intake && (
                  <KV label="Requirements">
                    <Link href={`/manage/clients/${p.client.id}/requirements/${p.intake.id}`} className="text-accent">
                      {p.intake.title}
                    </Link>
                  </KV>
                )}
              </Group>
            )}
            <Group title="Links">
              <KV label={<span className="inline-flex items-center gap-2"><FolderOpen className="size-4" /> Drive folder</span>}>
                {p.driveUrl ? (
                  <a href={p.driveUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent">
                    Open <ExternalLink className="size-3.5" />
                  </a>
                ) : null}
              </KV>
              <KV label={<span className="inline-flex items-center gap-2"><GitBranch className="size-4" /> Repository</span>}>
                {p.repoUrl ? (
                  <a href={p.repoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent">
                    Open <ExternalLink className="size-3.5" />
                  </a>
                ) : null}
              </KV>
            </Group>
            <Group title="Team" action={<Link href={`${base}?tab=team`} className="text-subhead text-accent">See all</Link>}>
              {members.length === 0 ? (
                <p className="px-4 py-3 text-body text-fg-2">Nobody assigned yet.</p>
              ) : (
                members.slice(0, 6).map((m) => (
                  <KV key={m.id} label={m.name}>
                    <span className="text-fg-2">{m.role}</span>
                  </KV>
                ))
              )}
            </Group>
            <Group title="Recent activity" action={<Link href={`${base}?tab=activity`} className="text-subhead text-accent">See all</Link>}>
              {activity.length === 0 ? (
                <p className="px-4 py-3 text-body text-fg-2">Nothing yet.</p>
              ) : (
                activity.map((a) => (
                  <div key={String(a.id)} className="px-4 py-2.5">
                    <p className="text-body text-fg">{a.summary}</p>
                    <p className="text-subhead text-fg-2">
                      {names.get(a.actorId ?? "") ?? "System"} · {relativeTime(a.createdAt)}
                    </p>
                  </div>
                ))
              )}
            </Group>
          </div>
        </div>
      )}

      {tab === "milestones" && (
        <div className="space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-3 px-4">
            <div>
              <h2 className="text-headline font-semibold">Milestones</h2>
              <p className="mt-0.5 text-subhead text-fg-2">
                {milestones.length
                  ? `${closedMilestones.filter((m) => m.status === "DONE").length} of ${milestones.filter((m) => m.status !== "CANCELLED").length} done${unplanned ? ` · ${unplanned} open ticket${unplanned === 1 ? "" : "s"} not in a milestone` : ""}`
                  : "Goals with a date and an owner. Tickets and requirements count towards them."}
                {unplanned > 0 && milestones.length > 0 && (
                  <>
                    {" "}
                    <Link href={`${base}?tab=tickets&layout=table&ms=none`} className="text-accent">
                      Show them
                    </Link>
                  </>
                )}
              </p>
            </div>
            {canPlan && <NewMilestoneButton action={createMilestoneAction.bind(null, id)} owners={owners} hrefBase={`/manage/projects/${id}/milestones`} />}
          </div>
          {milestones.length === 0 ? (
            <Empty icon={<Flag />} title="No milestones yet">
              {canPlan ? "Plan the first one: what it delivers, who owns it and when it's due. The team is told as it starts, gets close, slips or lands." : "The project's leads plan milestones here."}
            </Empty>
          ) : (
            <>
              <Roadmap items={milestones} today={today} hrefFor={msHref} />
              {openMilestones.length > 0 && (
                <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
                  {openMilestones.map((m) => (
                    <MilestoneCardView key={m.id} m={m} href={msHref(m.id)} today={today} />
                  ))}
                </div>
              )}
              {closedMilestones.length > 0 && (
                <section>
                  <h3 className="px-4 pb-2 text-subhead font-semibold text-fg-2">Finished</h3>
                  <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
                    {closedMilestones.map((m) => (
                      <MilestoneCardView key={m.id} m={m} href={msHref(m.id)} today={today} />
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      )}

      {tab === "requirements" && (
        <RequirementsList
          items={p.requirements.map((r) => ({ id: r.id, title: r.title, detail: r.detail, acceptance: r.acceptance, done: r.done }))}
          canEdit={canEdit}
          canTick={canEdit || actor.access.memberProjectIds.has(id)}
          addAction={A.addRequirementAction.bind(null, id)}
          updateAction={A.updateRequirementAction}
          removeAction={A.removeRequirementAction}
          toggleAction={A.toggleRequirementAction}
          reorderAction={A.reorderRequirementsAction.bind(null, id)}
        />
      )}

      {tab === "team" && (
        <TeamList
          members={members}
          canManage={canManageTeam}
          addAction={A.addMemberAction.bind(null, id)}
          removeAction={A.removeMemberAction}
          people={people.map((e) => ({ id: e.id, fullName: e.fullName, payBasis: e.payBasis, designation: e.designation?.name ?? null }))}
          roles={roles}
        />
      )}

      {tab === "tickets" && (
        <div className="space-y-6">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <LayoutSwitch base={base} sp={sp} value={layout} fallback="board" />
              <TicketFilterBar people={ticketPeople} milestones={msFilter} canBeAssigned={Boolean(actor.employeeId)} />
            </div>
            {canAddTicket && <NewTicketButton action={openTicketAction} projects={[]} projectId={id} milestones={msFilter.filter((m) => m.open)} people={assignable} canDelegate={canDelegate} />}
          </div>
          {board ? (
            <TicketBoard
              cards={board.cards}
              doneTotal={board.doneTotal}
              doneHref={withParam(base, sp, "layout", "table")}
              showProject={false}
              quickAdd={
                canAddTicket
                  ? {
                      projects: [{ id, code: p.code, name: p.name, approve: actor.can("tickets.approve", id) }],
                      fixedProjectId: id,
                      kind: (TICKET_KINDS as readonly string[]).includes(sp.kind ?? "") ? (sp.kind as TicketKind) : undefined,
                    }
                  : null
              }
              moveAction={boardMoveAction}
              quickAddAction={quickAddTicketAction}
            />
          ) : (
            <>
              <section>
                <h2 className="px-4 pb-2 text-headline font-semibold">Open tickets</h2>
                <TicketTable
                  rows={tickets}
                  showProject={false}
                  empty={
                    ticketsFiltered
                      ? { title: "No tickets match", text: "Try another filter or clear the search." }
                      : { title: "No open tickets", text: "Tasks, issues, change requests and support requests for this project appear here." }
                  }
                />
              </section>
              {closedTickets.length > 0 && (
                <section>
                  <h2 className="px-4 pb-2 text-headline font-semibold">Closed</h2>
                  <TicketTable rows={closedTickets} showProject={false} />
                </section>
              )}
            </>
          )}
        </div>
      )}

      {tab === "finance" && finance && (
        <ProjectFinancePanel
          data={finance}
          projectId={id}
          projectName={p.name}
          today={todayISO()}
          can={{ budget: canBudget, record: canRecordMoney }}
          options={finOptions}
          actions={{ budget: addBudgetAction.bind(null, id), staff: addStaffAllocationAction.bind(null, id), payout: recordPayoutAction, entry: recordEntryAction }}
        />
      )}

      {tab === "documents" && canDocs && (
        <section>
          <div className="flex flex-wrap items-end justify-between gap-3 px-4 pb-2">
            <h2 className="text-headline font-semibold">Quotations, invoices and receipts</h2>
            <div className="flex gap-2">
              {newDoc("INVOICE", "secondary")}
              {newDoc("QUOTATION")}
            </div>
          </div>
          {docs.length === 0 ? (
            <p className="rounded-group border border-separator bg-surface px-4 py-6 text-body text-fg-2">No quotation yet. Start one and it opens in the studio with this client and project filled in.</p>
          ) : (
            <DocumentTable rows={docs} showKind showReceived />
          )}
        </section>
      )}

      {tab === "activity" && (
        <Group title="Activity" description="Every change to this project, newest first.">
          {activity.length === 0 ? (
            <p className="px-4 py-3 text-body text-fg-2">Nothing yet.</p>
          ) : (
            activity.map((a) => (
              <div key={String(a.id)} className="flex items-baseline justify-between gap-4 px-4 py-2.5">
                <p className="min-w-0 text-body text-fg">
                  <span className="font-medium">{names.get(a.actorId ?? "") ?? "System"}</span> <span className="text-fg-2">·</span> {a.summary}
                </p>
                <time className="shrink-0 text-subhead text-fg-2" dateTime={a.createdAt.toISOString()}>
                  {relativeTime(a.createdAt)}
                </time>
              </div>
            ))
          )}
        </Group>
      )}
    </Page>
  );
}
