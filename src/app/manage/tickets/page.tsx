import type { Metadata } from "next";
import Link from "next/link";
import { Route } from "lucide-react";
import { requireActor } from "@/platform/auth/actor";
import { listTickets, ticketViewCounts, type TicketView } from "@/modules/work/tickets-queries";
import { projectOptions } from "@/modules/projects/queries";
import { TICKET_KINDS, ticketKindLabel } from "@/modules/work/ticket-schema";
import { TicketTable } from "@/modules/work/components/ticket-table";
import { NewTicketButton } from "@/modules/work/components/ticket-forms";
import { Page } from "@/platform/ui/page";
import { Button } from "@/platform/ui/button";
import { SegmentedLinks } from "@/platform/ui/segmented";
import { SearchField } from "@/platform/ui/search";
import { withParam } from "@/platform/lib/url";
import { openTicketAction } from "./actions";

export const metadata: Metadata = { title: "Tickets" };

const VIEWS: TicketView[] = ["mine", "approvals", "all", "opened", "closed"];

export default async function TicketsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireActor();
  const sp = await searchParams;
  const view = (VIEWS as string[]).includes(sp.view ?? "") ? (sp.view as TicketView) : "mine";
  const [rows, counts, projects] = await Promise.all([listTickets(actor, { view, kind: sp.kind, q: sp.q }), ticketViewCounts(actor), projectOptions(actor)]);
  const creatable = projects.filter((p) => actor.can("tickets.create", p.id));
  const canRoute = actor.canAnywhere("tickets.routing.manage");
  const base = "/manage/tickets";
  const emptyText: Record<TicketView, { title: string; text: string }> = {
    mine: { title: "Nothing on your plate", text: "Tickets you're responsible for or assigned to appear here." },
    approvals: { title: "No tickets waiting", text: "New tickets you can approve appear here until someone takes responsibility." },
    all: { title: "No open tickets", text: "Open a ticket for a task, an issue, a change request or a support request." },
    opened: { title: "You haven't opened tickets", text: "Tickets you open appear here so you can follow them." },
    closed: { title: "Nothing closed yet", text: "Done and rejected tickets appear here." },
  };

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
          {creatable.length > 0 && <NewTicketButton action={openTicketAction} projects={creatable} />}
        </>
      }
    >
      <div className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <SegmentedLinks
          value={view}
          options={[
            { value: "mine", label: "For me", count: counts.mine, href: withParam(base, sp, "view", undefined) },
            ...(counts.approvals !== undefined && (actor.canAnywhere("tickets.approve") || counts.approvals > 0)
              ? [{ value: "approvals", label: "Needs approval", count: counts.approvals, href: withParam(base, sp, "view", "approvals") }]
              : []),
            { value: "all", label: "All open", count: counts.all, href: withParam(base, sp, "view", "all") },
            { value: "opened", label: "Opened by me", href: withParam(base, sp, "view", "opened") },
            { value: "closed", label: "Closed", href: withParam(base, sp, "view", "closed") },
          ]}
        />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <SegmentedLinks
            value={sp.kind ?? "any"}
            options={[
              { value: "any", label: "Any kind", href: withParam(base, sp, "kind", undefined) },
              ...TICKET_KINDS.map((k) => ({ value: k, label: ticketKindLabel[k], href: withParam(base, sp, "kind", k) })),
            ]}
          />
          <SearchField placeholder="Search title or number" className="sm:w-64" />
        </div>
      </div>
      <TicketTable rows={rows} empty={emptyText[view]} />
    </Page>
  );
}
