import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, ClipboardList, FilePlus2, FileText, ReceiptText, UserRoundPlus, UserRoundSearch } from "lucide-react";
import { requirePagePermission } from "@/platform/auth/actor";
import { BrandHeader } from "@/platform/ui/brand-header";
import { Badge } from "@/platform/ui/badge";
import { formatMoney } from "@/platform/money";
import { shortDate } from "@/platform/lib/dates";
import { getClientSafeIdentity } from "@/modules/clients/queries";
import { clientModeDocuments } from "@/modules/documents/queries";
import { FindClientForm, NewDocButton, OpenByNumberForm, QuickQuoteForm } from "./hub-forms";
import { findClientAction, newClientDocAction, openDocumentByNumberAction, quickQuoteAction } from "./actions";

export const metadata: Metadata = { title: "Qynesis" };

const UUID = /^[0-9a-f-]{36}$/i;
const STATUS = { DRAFT: { label: "Being prepared", tone: "neutral" }, ISSUED: { label: "Sent", tone: "accent" }, ACCEPTED: { label: "Accepted", tone: "success" }, VOID: { label: "Cancelled", tone: "neutral" } } as const;

function Done() {
  // Leaving client mode needs the staff password (src/platform/kiosk).
  return (
    <a href="/unlock?next=%2Fmanage" className="flex min-h-11 items-center rounded-full px-4 text-subhead text-fg-3 hover:bg-press hover:text-fg-2">
      Done
    </a>
  );
}

function Card({ icon, title, text, children }: { icon: React.ReactNode; title: string; text: string; children: React.ReactNode }) {
  return (
    <section className="rounded-group border border-separator bg-surface p-6">
      <span className="mb-4 flex size-11 items-center justify-center rounded-[12px] bg-accent-soft text-accent [&_svg]:size-6">{icon}</span>
      <h2 className="text-title font-bold">{title}</h2>
      <p className="mt-1 mb-5 text-body text-fg-2">{text}</p>
      {children}
    </section>
  );
}

/**
 * Client mode home: what staff can do with a client watching. Shows only the client in front of you (found by
 * code, phone or email), never a list of clients, and only client-facing figures.
 */
export default async function ClientHomePage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const actor = await requirePagePermission("clients.create");
  const sp = await searchParams;
  const client = sp.client && UUID.test(sp.client) ? await getClientSafeIdentity(actor, sp.client) : null;
  const canQuote = actor.canAnywhere("documents.quote.create");
  const canInvoice = actor.canAnywhere("documents.invoice.create");
  const docs = client ? await clientModeDocuments(actor, client.id) : [];

  return (
    <>
      <BrandHeader right={<Done />} />
      <main className="px-5 pb-20 pt-10 md:px-10">
        {client ? (
          <div className="mx-auto max-w-5xl">
            <p className="text-subhead text-fg-2">
              <Link href="/client" className="text-accent hover:underline">
                Different client
              </Link>
            </p>
            <h1 className="mt-2 text-large-title font-bold">Welcome, {client.name}</h1>
            <p className="mt-2 text-headline font-normal text-fg-2">Your quotations and invoices with Qynesis.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              {canQuote && <NewDocButton label="New quotation" action={newClientDocAction.bind(null, client.id, "QUOTATION")} />}
              {canInvoice && <NewDocButton label="New invoice" variant="secondary" action={newClientDocAction.bind(null, client.id, "INVOICE")} />}
              <Link href={`/client/onboard?client=${client.id}`} className="inline-flex h-10 items-center gap-2 rounded-full bg-press px-4 text-body font-medium text-fg hover:bg-hover">
                <ClipboardList className="size-4" /> Tell us about a new project
              </Link>
            </div>
            <div className="mt-8 overflow-hidden rounded-group border border-separator bg-surface">
              {docs.length === 0 ? (
                <p className="px-5 py-6 text-body text-fg-2">No quotations yet. Start one with New quotation.</p>
              ) : (
                <ul className="divide-y divide-separator">
                  {docs.map((d) => (
                    <li key={d.id}>
                      <Link href={`/client/documents/${d.id}`} className="flex items-center gap-4 px-5 py-4 hover:bg-hover">
                        <span className="text-fg-2">{d.kind === "INVOICE" ? <ReceiptText className="size-5" /> : <FileText className="size-5" />}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">
                            {d.kind === "INVOICE" ? "Invoice" : "Quotation"} {d.number ?? ""}
                          </span>
                          <span className="block truncate text-subhead text-fg-2">
                            {d.projectName || "Project"} · {shortDate(d.date)}
                          </span>
                        </span>
                        <Badge tone={STATUS[d.status].tone}>{STATUS[d.status].label}</Badge>
                        <span className="num hidden font-semibold sm:block">{formatMoney(d.totalMinor, d.currency)}</span>
                        <ChevronRight className="size-4 text-fg-3" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-6xl">
            <h1 className="text-large-title font-bold">Welcome to Qynesis</h1>
            <p className="mt-2 text-headline font-normal text-fg-2">Let&apos;s plan your project together.</p>
            <div className="mt-8 grid gap-5 lg:grid-cols-2 2xl:grid-cols-4">
              {canQuote && (
                <Card icon={<FilePlus2 />} title="Quotation now" text="Just your name and number, and we'll prepare your quotation together right here.">
                  <QuickQuoteForm action={quickQuoteAction} />
                </Card>
              )}
              <Card icon={<UserRoundPlus />} title="Plan a project" text="Tell us about yourself and what you need, step by step. It takes a few minutes.">
                <Link href="/client/onboard" className="inline-flex h-10 items-center rounded-full bg-accent px-5 text-body font-semibold text-white hover:bg-accent-hover">
                  Start
                </Link>
              </Card>
              <Card icon={<UserRoundSearch />} title="Already a client" text="Find your quotations and invoices, or start a new quotation.">
                <FindClientForm action={findClientAction} />
              </Card>
              <Card icon={<FileText />} title="Have a number?" text="Open a quotation or invoice you received from us.">
                <OpenByNumberForm action={openDocumentByNumberAction} />
              </Card>
            </div>
          </div>
        )}
      </main>
    </>
  );
}
