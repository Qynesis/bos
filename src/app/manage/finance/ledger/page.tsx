import type { Metadata } from "next";
import Link from "next/link";
import { Download, Plus, ReceiptText, ShieldCheck } from "lucide-react";
import { requirePagePermission } from "@/platform/auth/actor";
import { Page } from "@/platform/ui/page";
import { Button } from "@/platform/ui/button";
import { ActionButton } from "@/platform/ui/form";
import { Empty } from "@/platform/ui/empty";
import { SegmentedLinks } from "@/platform/ui/segmented";
import { ParamSelect, SearchField } from "@/platform/ui/search";
import { withParam } from "@/platform/lib/url";
import { todayISO } from "@/platform/lib/dates";
import { formatMoney } from "@/platform/money";
import { ledgerOptions, listEntries, type LedgerFilter } from "@/modules/finance/queries";
import { FinanceTabs } from "@/modules/finance/components/tabs";
import { LedgerTable } from "@/modules/finance/components/ledger-table";
import { RecordEntrySheet } from "@/modules/finance/components/entry-form";
import { DateRangeParams } from "@/modules/finance/components/date-range";
import { checkIntegrityAction, recordEntryAction } from "../actions";

export const metadata: Metadata = { title: "Ledger" };

export default async function LedgerPage({ searchParams }: { searchParams: Promise<LedgerFilter> }) {
  const actor = await requirePagePermission("finance.view");
  const sp = await searchParams;
  const [data, options] = await Promise.all([listEntries(actor, sp), ledgerOptions()]);
  const canRecord = actor.can("finance.entry.create");
  const base = "/manage/finance/ledger";
  const filtered = Object.entries(sp).some(([k, v]) => k !== "page" && v);
  const exportHref = `${base}/export${(() => {
    const p = new URLSearchParams(Object.entries(sp).filter(([k, v]) => k !== "page" && typeof v === "string" && v) as [string, string][]);
    return p.size ? `?${p}` : "";
  })()}`;
  const today = todayISO();

  return (
    <Page
      title="Finance"
      width="full"
      subtitle="Every taka in and out, in order. Entries are permanent: mistakes are corrected with new entries that keep the history."
      actions={
        <>
          <ActionButton size="sm" variant="ghost" action={checkIntegrityAction}>
            <ShieldCheck /> <span className="hidden sm:inline">Check integrity</span>
          </ActionButton>
          <Button asChild size="sm" variant="ghost">
            <a href={exportHref} download>
              <Download /> <span className="hidden sm:inline">Export CSV</span>
            </a>
          </Button>
          {canRecord && (
            <RecordEntrySheet
              options={options}
              action={recordEntryAction}
              today={today}
              trigger={
                <Button size="sm">
                  <Plus /> Record entry
                </Button>
              }
            />
          )}
        </>
      }
    >
      <FinanceTabs actor={actor} value="ledger" />
      <div className="mb-3 flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedLinks
            value={sp.kind ?? "all"}
            options={[
              { value: "all", label: "All", href: withParam(base, sp, "kind", undefined) },
              { value: "income", label: "Income", href: withParam(base, sp, "kind", "income") },
              { value: "expense", label: "Expenses", href: withParam(base, sp, "kind", "expense") },
              { value: "corrections", label: "Corrections", href: withParam(base, sp, "kind", "corrections") },
            ]}
          />
          <ParamSelect param="category" label="Category">
            <option value="">All categories</option>
            {options.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.archived ? " (archived)" : ""}
              </option>
            ))}
          </ParamSelect>
          <ParamSelect param="project" label="Project" className="max-w-56">
            <option value="">All projects</option>
            <option value="none">No project</option>
            {options.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.name}
              </option>
            ))}
          </ParamSelect>
          <ParamSelect param="person" label="Staff member" className="max-w-48">
            <option value="">Anyone</option>
            {options.people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName}
              </option>
            ))}
          </ParamSelect>
          {options.currencies.length > 1 && (
            <ParamSelect param="currency" label="Currency">
              <option value="">All currencies</option>
              {options.currencies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </ParamSelect>
          )}
          <DateRangeParams max={today} />
        </div>
        <SearchField placeholder="Search #, description, reference, client" className="2xl:w-80" />
      </div>

      {data.total > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-1 px-1 text-subhead text-fg-2">
          <span>
            {data.total} {data.total === 1 ? "entry" : "entries"}
            {filtered ? " match" : ""}
          </span>
          {data.totals.map((t) => (
            <span key={t.currency} className="num">
              In <span className="font-medium text-success">{formatMoney(t.in, t.currency)}</span> · Out <span className="font-medium text-fg">{formatMoney(t.out, t.currency)}</span> · Net{" "}
              <span className={t.net < 0 ? "font-semibold text-danger" : "font-semibold text-fg"}>{formatMoney(t.net, t.currency)}</span>
            </span>
          ))}
        </div>
      )}

      {data.rows.length === 0 ? (
        <div className="rounded-group border border-separator bg-surface">
          <Empty
            icon={<ReceiptText />}
            title={filtered ? "Nothing matches" : "No entries yet"}
            action={
              filtered ? (
                <Button asChild variant="secondary">
                  <Link href={base}>Clear filters</Link>
                </Button>
              ) : undefined
            }
          >
            {filtered
              ? "Try a wider date range or another category."
              : "Client payments recorded on invoices appear here. Record expenses such as hosting, software and payouts with Record entry."}
          </Empty>
        </div>
      ) : (
        <>
          <LedgerTable rows={data.rows} />
          {data.pages > 1 && (
            <nav className="mt-4 flex items-center justify-between gap-3 px-1 text-subhead" aria-label="Pages">
              <span className="text-fg-2">
                Page {data.page} of {data.pages}
              </span>
              <div className="flex gap-2">
                {data.page > 1 && (
                  <Button asChild size="sm" variant="secondary">
                    <Link href={withParam(base, sp, "page", String(data.page - 1))}>Newer</Link>
                  </Button>
                )}
                {data.page < data.pages && (
                  <Button asChild size="sm" variant="secondary">
                    <Link href={withParam(base, sp, "page", String(data.page + 1))}>Older</Link>
                  </Button>
                )}
              </div>
            </nav>
          )}
        </>
      )}
    </Page>
  );
}
