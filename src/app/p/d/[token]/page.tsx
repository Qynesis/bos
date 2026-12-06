import type { Metadata } from "next";
import { headers } from "next/headers";
import { Download, FileX2 } from "lucide-react";
import { BrandHeader } from "@/platform/ui/brand-header";
import { Button } from "@/platform/ui/button";
import { longDate } from "@/platform/lib/dates";
import { formatMoney } from "@/platform/money";
import { parseModel } from "@/modules/documents/model";
import { openShareLink } from "@/modules/documents/service";
import { PublicViewer } from "./viewer";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Document", robots: { index: false, follow: false } };

const LABEL = { QUOTATION: "Quotation", INVOICE: "Invoice", RECEIPT: "Money receipt" } as const;
// Chat apps fetch links to build previews; those fetches aren't the client opening it.
const BOT = /whatsapp|facebookexternalhit|telegrambot|slackbot|twitterbot|linkedinbot|discordbot|skypeuripreview|googlebot|bingbot|preview/i;

/** What the client sees from a shared link: the issued PDF and a download. Only the frozen, client-facing snapshot. */
export default async function SharedDocumentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ua = (await headers()).get("user-agent") ?? "";
  const link = await openShareLink(token, { count: !BOT.test(ua) });
  if (!link) {
    return (
      <div className="min-h-dvh bg-grouped">
        <BrandHeader />
        <main className="mx-auto flex max-w-md flex-col items-center px-6 py-24 text-center">
          <FileX2 className="mb-4 size-10 text-fg-3" aria-hidden />
          <h1 className="text-title font-bold">This link isn’t available</h1>
          <p className="mt-2 text-body text-fg-2">It may have expired or been turned off. Ask us for a new link.</p>
        </main>
      </div>
    );
  }
  const issue = link.issue;
  const m = parseModel(issue.model);
  const label = LABEL[issue.document.kind];
  const file = `/p/d/${token}/file`;
  return (
    <div className="min-h-dvh bg-grouped">
      <BrandHeader
        right={
          <Button asChild size="sm">
            <a href={file}>
              <Download /> Download PDF
            </a>
          </Button>
        }
      />
      <main className="mx-auto max-w-3xl px-4 pb-16 pt-6 md:px-5">
        <div className="mb-5">
          <p className="text-subhead text-fg-2">
            {label} {issue.number}
            {issue.revision > 1 ? ` · Rev ${issue.revision}` : ""}
          </p>
          <h1 className="text-title font-bold">{m.projectName || m.clientName || label}</h1>
          <p className="mt-1 text-body text-fg-2">
            {m.clientName ? `For ${m.clientName} · ` : ""}
            {longDate(m.date)} · <span className="num font-semibold text-fg">{formatMoney(issue.totalMinor, issue.currency)}</span>
          </p>
        </div>
        <PublicViewer url={`${file}?inline=1`} />
      </main>
    </div>
  );
}
