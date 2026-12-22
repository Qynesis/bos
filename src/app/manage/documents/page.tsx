import type { Metadata } from "next";
import { FileText } from "lucide-react";
import { requireActor } from "@/platform/auth/actor";
import { redirect } from "next/navigation";
import { Page } from "@/platform/ui/page";
import { Empty } from "@/platform/ui/empty";
import { SegmentedLinks } from "@/platform/ui/segmented";
import { SearchField } from "@/platform/ui/search";
import { withParam } from "@/platform/lib/url";
import { formatMoney } from "@/platform/money";
import { documentCounts, kindPlural, listDocuments, studioOptions, templateOptions } from "@/modules/documents/queries";
import { NewDocumentButton } from "@/modules/documents/components/new-document";
import { DocumentTable } from "@/modules/documents/components/document-table";
import { ownInvoicesOnly } from "@/modules/documents/access";
import { createDocumentAction } from "./actions";

export const metadata: Metadata = { title: "Quotes & invoices" };

const KINDS = { quotations: "QUOTATION", invoices: "INVOICE", receipts: "RECEIPT" } as const;

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireActor();
  // Everyone else (by default) makes invoices for new clients and sees only those.
  const ownOnly = ownInvoicesOnly(actor);
  if (!actor.canAnywhere("documents.view") && !ownOnly) redirect("/manage/forbidden");
  const sp = await searchParams;
  const tab = ownOnly ? "invoices" : ((sp.tab && sp.tab in KINDS ? sp.tab : "quotations") as keyof typeof KINDS);
  const kind = KINDS[tab];
  const status = sp.status ?? "current";
  const [rows, counts, options, templates] = await Promise.all([
    listDocuments(actor, { kind, status, q: sp.q }),
    documentCounts(actor),
    studioOptions(actor),
    templateOptions(),
  ]);
  const base = "/manage/documents";
  const canQuote = actor.canAnywhere("documents.quote.create");
  const canInvoice = actor.canAnywhere("documents.invoice.create") || ownOnly;
  const newButton = (k: "QUOTATION" | "INVOICE" | "RECEIPT", variant?: "secondary") => (
    <NewDocumentButton kind={k} action={createDocumentAction} clients={options.clients} projects={options.projects} templates={templates} variant={variant} newClientOnly={!options.canLink} />
  );
  // Outstanding money on the invoices tab, per currency (no FX). Payments are finance: not for own-invoice makers.
  const dues = new Map<string, number>();
  if (kind === "INVOICE" && !ownOnly) for (const r of rows) if (r.payment && r.payment !== "paid") dues.set(r.currency, (dues.get(r.currency) ?? 0) + r.totalMinor - (r.receivedMinor ?? 0));

  return (
    <Page
      title={ownOnly ? "My invoices" : "Quotes & invoices"}
      width="full"
      subtitle={kind === "INVOICE" && dues.size ? <>Outstanding: {[...dues].map(([c, v]) => formatMoney(v, c)).join(" · ")}</> : undefined}
      actions={
        <>
          {kind === "INVOICE" && canInvoice && newButton("INVOICE")}
          {kind === "RECEIPT" && canInvoice && !ownOnly && newButton("RECEIPT")}
          {kind === "QUOTATION" && canQuote && newButton("QUOTATION")}
        </>
      }
    >
      <div className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedLinks
            value={tab}
            options={(ownOnly ? (["invoices"] as const) : (Object.keys(KINDS) as (keyof typeof KINDS)[])).map((t) => ({ value: t, label: kindPlural[KINDS[t]], count: counts[KINDS[t]] ?? 0, href: withParam(base, { q: sp.q }, "tab", t === "quotations" ? undefined : t) }))}
          />
          <SegmentedLinks
            value={status}
            options={[
              { value: "current", label: "Current", href: withParam(base, sp, "status", undefined) },
              { value: "draft", label: "Drafts", href: withParam(base, sp, "status", "draft") },
              { value: "issued", label: "Issued", href: withParam(base, sp, "status", "issued") },
              ...(kind === "QUOTATION" ? [{ value: "accepted", label: "Accepted", href: withParam(base, sp, "status", "accepted") }] : []),
              { value: "void", label: "Void", href: withParam(base, sp, "status", "void") },
            ]}
          />
        </div>
        <SearchField placeholder="Search number, client or project" className="xl:w-80" />
      </div>

      {rows.length === 0 ? (
        <div className="rounded-group border border-separator bg-surface">
          <Empty
            icon={<FileText />}
            title={sp.q ? "Nothing matches" : `No ${kindPlural[kind].toLowerCase()} here yet`}
            action={!sp.q && kind === "QUOTATION" && canQuote ? newButton("QUOTATION") : !sp.q && ownOnly ? newButton("INVOICE") : undefined}
          >
            {sp.q
              ? "Try the number (QYN-2026-1016) or the client's name."
              : kind === "QUOTATION"
                ? "Start a quotation for a client; it opens in the studio with your standard layout."
                : ownOnly
                  ? "Start an invoice for a new client. You'll see the invoices you make here; a CEO sees them too."
                  : kind === "INVOICE"
                  ? "Invoices are usually made from an issued quotation (Create invoice), or start one here."
                  : "Receipts are made from a recorded payment on an invoice."}
          </Empty>
        </div>
      ) : (
        <DocumentTable rows={rows} showReceived={kind === "INVOICE" && !ownOnly} />
      )}
    </Page>
  );
}
