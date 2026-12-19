import type { Metadata } from "next";
import Link from "next/link";
import { BookUser, NotebookPen } from "lucide-react";
import { TZDate } from "@date-fns/tz";
import { requireActor } from "@/platform/auth/actor";
import { APP_TZ, longDate } from "@/platform/lib/dates";
import { Page } from "@/platform/ui/page";
import { Button } from "@/platform/ui/button";
import { dashboard } from "@/modules/dashboard/queries";
import { studioOptions, templateOptions } from "@/modules/documents/queries";
import { NewDocumentButton } from "@/modules/documents/components/new-document";
import { createDocumentAction } from "./documents/actions";
import { projectOptions } from "@/modules/projects/queries";
import { NewTicketButton } from "@/modules/work/components/ticket-forms";
import { assignablePeople } from "@/modules/work/tickets-queries";
import { openTicketAction } from "./tickets/actions";
import { Delivery, Finance, FocusTiles, MyWork, Sales, Team } from "@/modules/dashboard/components/sections";
import { bannerAnnouncements } from "@/modules/announcements/queries";
import { AnnouncementRow } from "@/modules/announcements/components/display";
import { AckButton } from "@/modules/announcements/components/announcement-forms";
import { acknowledgeAction } from "./announcements/actions";

export const metadata: Metadata = { title: "Home" };

function greeting() {
  const h = new TZDate(new Date(), APP_TZ).getHours();
  return h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function Home() {
  const actor = await requireActor();
  const canQuote = actor.can("documents.quote.create");
  const [data, quote, projects, news] = await Promise.all([
    dashboard(actor),
    canQuote ? Promise.all([studioOptions(actor), templateOptions("QUOTATION")]) : null,
    actor.canAnywhere("tickets.create") ? projectOptions(actor) : [],
    bannerAnnouncements(actor),
  ]);
  const ticketProjects = projects
    .filter((p) => actor.can("tickets.create", p.id))
    .map((p) => ({ ...p, delegate: actor.can("tickets.approve", p.id) && actor.can("tickets.assign", p.id) }));
  const assignable = ticketProjects.some((p) => p.delegate) ? await assignablePeople() : [];
  const first = actor.name.split(" ")[0];

  return (
    <Page
      title={`${greeting()}, ${first}`}
      subtitle={`${longDate(data.today)} · what needs you today, then how the company is doing.`}
      width="full"
      actions={
        <div className="flex items-center gap-2">
          {data.focus.reportFiled === false && !data.focus.weekend && (
            <Button size="sm" variant="secondary" asChild>
              <Link href="/manage/reports">
                <NotebookPen /> Write report
              </Link>
            </Button>
          )}
          {ticketProjects.length > 0 && <NewTicketButton action={openTicketAction} projects={ticketProjects} people={assignable} />}
          {quote && <NewDocumentButton kind="QUOTATION" label="New quotation" action={createDocumentAction} clients={quote[0].clients} projects={quote[0].projects} templates={quote[1]} />}
          {!canQuote && actor.can("clients.create") && (
            <Button size="sm" asChild>
              <a href="/client/onboard">
                <BookUser /> New client
              </a>
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-10">
        <div className="space-y-6">
          {news.length > 0 && (
            <section aria-label="Announcements">
              <div className="inset-rows overflow-hidden rounded-group border border-accent/30 bg-surface" style={{ ["--inset" as string]: "60px" }}>
                {news.map((a) => (
                  <AnnouncementRow
                    key={a.id}
                    a={a}
                    compact
                    action={a.requireAck && !a.acked ? <AckButton action={acknowledgeAction.bind(null, a.id)} /> : undefined}
                  />
                ))}
              </div>
            </section>
          )}
          <FocusTiles focus={data.focus} />
          <MyWork tickets={data.myTickets} deadlines={data.deadlines} />
        </div>
        {data.delivery && <Delivery data={data.delivery} />}
        {data.team && <Team data={data.team} />}
        {data.sales && <Sales data={data.sales} />}
        {data.finance && <Finance data={data.finance} />}
      </div>
    </Page>
  );
}
