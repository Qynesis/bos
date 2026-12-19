import type { Metadata } from "next";
import Link from "next/link";
import { Route } from "lucide-react";
import { requireActor } from "@/platform/auth/actor";
import { assignablePeople, assigneeFilterOptions, boardTickets, latestReplies, listTickets, ticketViewCounts, type BoardScope, type TicketView } from "@/modules/work/tickets-queries";
import { projectOptions } from "@/modules/projects/queries";
import { TICKET_KINDS, type TicketKind } from "@/modules/work/ticket-schema";
import { TicketTable } from "@/modules/work/components/ticket-table";
import { TicketBoard } from "@/modules/work/components/ticket-board";
import { LayoutSwitch, TicketFilterBar, type TicketLayout } from "@/modules/work/components/ticket-filters";
import { NewTicketButton } from "@/modules/work/components/ticket-forms";
import { Page } from "@/platform/ui/page";
import { Button } from "@/platform/ui/button";
import { SegmentedLinks } from "@/platform/ui/segmented";
import { withParam } from "@/platform/lib/url";
import { boardMoveAction, openTicketAction, quickAddTicketAction } from "./actions";

export const metadata: Metadata = { title: "Tickets" };

const VIEWS: TicketView[] = ["mine", "delegated", "approvals", "all", "opened", "closed"];
const BOARD_VIEWS: BoardScope[] = ["mine", "all", "opened"];

export default async function TicketsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireActor();
  const sp = await searchParams;
  const layout: TicketLayout = sp.layout === "board" ? "board" : "table";
  const requested = (VIEWS as string[]).includes(sp.view ?? "") ? (sp.view as TicketView) : "mine";
  // The board shows every status, so the approval and closed lists collapse into "All".
  const view: TicketView = layout === "board" && !(BOARD_VIEWS as string[]).includes(requested) ? "all" : requested;
  const filters = { projectId: sp.project, area: sp.area, kind: sp.kind, q: sp.q, who: sp.who };

  const [rows, board, counts, projects, people] = await Promise.all([
    layout === "table" ? listTickets(actor, { view, ...filters }) : Promise.resolve([]),
    layout === "board" ? boardTickets(actor, { scope: view as BoardScope, ...filters }) : Promise.resolve(null),
    ticketViewCounts(actor),
    projectOptions(actor),
    assigneeFilterOptions(),
  ]);
  const creatable = projects
    .filter((p) => actor.can("tickets.create", p.id))
    .map((p) => ({ ...p, delegate: actor.can("tickets.approve", p.id) && actor.can("tickets.assign", p.id) }));
  const [assignable, replies] = await Promise.all([
    creatable.some((p) => p.delegate) ? assignablePeople() : Promise.resolve([]),
    view === "delegated" ? latestReplies(rows.map((r) => r.id)) : Promise.resolve(undefined),
  ]);
  // With a project filter, quick add goes to that project (if the person may add tickets there).
  const quickProjects = sp.project ? creatable.filter((p) => p.id === sp.project) : creatable;
  const canRoute = actor.canAnywhere("tickets.routing.manage");
  const base = "/manage/tickets";
  const filtered = Boolean(sp.project || sp.area || sp.kind || sp.q || sp.who);
  const emptyText: Record<TicketView, { title: string; text: string }> = {
    mine: { title: "Nothing on your plate", text: "Tickets you're responsible for or assigned to appear here." },
    delegated: { title: "Nothing delegated", text: "Tickets you gave to someone else appear here with their latest reply." },
    approvals: { title: "No tickets waiting", text: "New tickets you can approve appear here until someone takes responsibility." },
    all: { title: "No open tickets", text: "Open a ticket for a task, an issue, a change request or a support request." },
    opened: { title: "You haven't opened tickets", text: "Tickets you open appear here so you can follow them." },
    closed: { title: "Nothing closed yet", text: "Done and rejected tickets appear here." },
  };
  const showApprovals = counts.approvals !== undefined && (actor.canAnywhere("tickets.approve") || counts.approvals > 0);

  return (
    <Page
      title="Tickets"
      width="full"
      actions={
        <>
          {canRoute && (
            <Button asChild size="sm" variant="secondary">
              <Link href="/manage/tickets/routing">
                <Route /> Routing
              </Link>
            </Button>
          )}
          {creatable.length > 0 && <NewTicketButton action={openTicketAction} projects={creatable} people={assignable} />}
        </>
      }
    >
      <div className="mb-4 flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <LayoutSwitch base={base} sp={sp} value={layout} fallback="table" />
          <SegmentedLinks
            value={view}
            options={[
              { value: "mine", label: "For me", count: counts.mine, href: withParam(base, sp, "view", undefined) },
              ...(layout === "table" ? [{ value: "delegated", label: "Delegated by me", count: counts.delegated, href: withParam(base, sp, "view", "delegated") }] : []),
              ...(layout === "table" && showApprovals ? [{ value: "approvals", label: "Needs approval", count: counts.approvals, href: withParam(base, sp, "view", "approvals") }] : []),
              { value: "all", label: layout === "board" ? "All" : "All open", count: layout === "board" ? undefined : counts.all, href: withParam(base, sp, "view", "all") },
              { value: "opened", label: "Opened by me", href: withParam(base, sp, "view", "opened") },
              ...(layout === "table" ? [{ value: "closed", label: "Closed", href: withParam(base, sp, "view", "closed") }] : []),
            ]}
          />
        </div>
        <TicketFilterBar people={people} projects={projects} canBeAssigned={Boolean(actor.employeeId)} />
      </div>
      {board ? (
        <TicketBoard
          cards={board.cards}
          doneTotal={board.doneTotal}
          doneHref={withParam(base, { ...sp, layout: undefined }, "view", "closed")}
          showProject={!sp.project}
          quickAdd={
            quickProjects.length
              ? {
                  projects: quickProjects.map((p) => ({ ...p, approve: actor.can("tickets.approve", p.id) })),
                  fixedProjectId: sp.project ? quickProjects[0].id : undefined,
                  kind: (TICKET_KINDS as readonly string[]).includes(sp.kind ?? "") ? (sp.kind as TicketKind) : undefined,
                }
              : null
          }
          moveAction={boardMoveAction}
          quickAddAction={quickAddTicketAction}
        />
      ) : (
        <TicketTable rows={rows} replies={replies} empty={filtered ? { title: "No tickets match", text: "Try another filter or clear the search." } : emptyText[view]} />
      )}
    </Page>
  );
}
