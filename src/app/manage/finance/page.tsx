import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Plus, Wallet } from "lucide-react";
import { requirePagePermission } from "@/platform/auth/actor";
import { Page } from "@/platform/ui/page";
import { Button } from "@/platform/ui/button";
import { Empty } from "@/platform/ui/empty";
import { Group } from "@/platform/ui/group";
import { SegmentedLinks } from "@/platform/ui/segmented";
import { withParam } from "@/platform/lib/url";
import { longDate, shortDate, todayISO } from "@/platform/lib/dates";
import { currencySymbol, formatMoney } from "@/platform/money";
import { cn } from "@/platform/ui/cn";
import { defaultRange, financeOverview, ledgerOptions, projectMoney } from "@/modules/finance/queries";
import { ProjectValueTile, type ProjectValueRow } from "@/modules/finance/components/project-value";
import { FinanceTabs } from "@/modules/finance/components/tabs";
import { CategoryBars, MonthlyChart } from "@/modules/finance/components/charts";
import { LedgerTable } from "@/modules/finance/components/ledger-table";
import { RecordEntrySheet } from "@/modules/finance/components/entry-form";
import { recordEntryAction } from "./actions";

export const metadata: Metadata = { title: "Finance" };

function Tile({ label, value, note, tone }: { label: string; value: string; note?: React.ReactNode; tone?: "danger" | "success" }) {
  return (
    <div className="rounded-group border border-separator bg-surface p-4">
      <p className="text-subhead text-fg-2">{label}</p>
      <p className={cn("num mt-1 text-title font-bold", tone === "danger" && "text-danger")}>{value}</p>
      {note && <p className="mt-0.5 text-footnote text-fg-2">{note}</p>}
    </div>
  );
}

export default async function FinanceOverviewPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string; currency?: string }> }) {
  const actor = await requirePagePermission("finance.view");
  const sp = await searchParams;
  const range = defaultRange(sp);
  const [data, options, projects] = await Promise.all([financeOverview(actor, range), actor.can("finance.entry.create") ? ledgerOptions() : null, projectMoney()]);
  const cur = data.currencies.find((c) => c.currency === sp.currency) ?? data.currencies[0];
  const base = "/manage/finance";
  const periodLabel = range.period === "custom" ? `${shortDate(range.from)} – ${shortDate(range.to)}` : `${longDate(range.from)} – today`;
  const receivables = cur ? data.receivables.filter((r) => r.currency === cur.currency) : [];
  // Project value is all time: what clients agreed to pay (accepted contract, or invoices when they come to more).
  const valueRows: ProjectValueRow[] = cur
    ? projects
        .filter((p) => p.kind === "CLIENT" && p.currency === cur.currency)
        .map((p) => {
          const value = Math.max(p.contract ?? 0, p.invoiced);
          return { id: p.id, code: p.code, name: p.name, client: p.client ?? "", status: p.status, value, hasContract: p.contract !== null, received: p.received, due: value - p.received };
        })
    : [];
  const valued = valueRows.filter((r) => r.value > 0);
  const totalValue = valued.reduce((s, r) => s + r.value, 0);
  const owingProjects = valueRows.filter((r) => r.due > 0);
  // Invoices not tied to a project are not in any project's figures, so they are added on their own.
  const looseInvoices = receivables.filter((r) => !r.project);
  const owed = owingProjects.reduce((s, r) => s + r.due, 0) + looseInvoices.reduce((s, r) => s + r.dueMinor, 0);

  return (
    <Page
      title="Finance"
      width="full"
      subtitle="Money in and out, what clients still owe, and where it goes. Figures are per currency; nothing is converted."
      actions={
        options && (
          <RecordEntrySheet
            options={options}
            action={recordEntryAction}
            today={todayISO()}
            trigger={
              <Button size="sm">
                <Plus /> Record entry
              </Button>
            }
          />
        )
      }
    >
      <FinanceTabs actor={actor} value="overview" />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <SegmentedLinks
          value={range.period}
          options={[
            { value: "month", label: "This month", href: withParam(base, { currency: sp.currency }, "period", "month") },
            { value: "quarter", label: "Quarter", href: withParam(base, { currency: sp.currency }, "period", "quarter") },
            { value: "year", label: "This year", href: withParam(base, { currency: sp.currency }, "period", undefined) },
            { value: "12m", label: "12 months", href: withParam(base, { currency: sp.currency }, "period", "12m") },
            { value: "all", label: "All time", href: withParam(base, { currency: sp.currency }, "period", "all") },
          ]}
        />
        {data.currencies.length > 1 && cur && (
          <SegmentedLinks value={cur.currency} options={data.currencies.map((c) => ({ value: c.currency, label: c.currency, href: withParam(base, sp, "currency", c.currency) }))} />
        )}
        <span className="text-subhead text-fg-2">{periodLabel}</span>
      </div>

      {!cur ? (
        <div className="rounded-group border border-separator bg-surface">
          <Empty icon={<Wallet />} title="No money recorded yet">
            Record a client payment on an invoice, or an expense with Record entry. The overview fills in from the ledger.
          </Empty>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <Tile label="Income" value={formatMoney(cur.income, cur.currency)} note={`${data.count} entries in this period`} />
            <Tile label="Expenses" value={formatMoney(cur.expense, cur.currency)} />
            <Tile label="Net" value={formatMoney(cur.net, cur.currency)} tone={cur.net < 0 ? "danger" : undefined} note={cur.income > 0 ? `${Math.round((cur.net / cur.income) * 100)}% of income kept` : undefined} />
            <ProjectValueTile
              rows={valueRows}
              currency={cur.currency}
              label="Project value"
              value={formatMoney(totalValue, cur.currency)}
              note={`${valued.length} project${valued.length === 1 ? "" : "s"}, all time`}
            />
            <ProjectValueTile
              rows={valueRows}
              currency={cur.currency}
              label="Owed by clients"
              value={formatMoney(owed, cur.currency)}
              note={`${owingProjects.length} project${owingProjects.length === 1 ? "" : "s"}${looseInvoices.length ? ` + ${looseInvoices.length} invoice${looseInvoices.length === 1 ? "" : "s"}` : ""}`}
              initialMoney="due"
            />
          </div>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <section className="min-w-0 rounded-group border border-separator bg-surface p-5">
              <h2 className="text-headline font-semibold">Income and expenses by month</h2>
              <p className="mb-4 text-subhead text-fg-2">Last 12 months, in {currencySymbol(cur.currency)}. Reversals and adjustments are netted in.</p>
              <MonthlyChart months={cur.months} currency={cur.currency} />
            </section>
            <section className="min-w-0 rounded-group border border-separator bg-surface p-5">
              <h2 className="text-headline font-semibold">Where the money went</h2>
              <p className="mb-4 text-subhead text-fg-2">Expenses by category in this period.</p>
              {cur.expensesByCategory.length ? <CategoryBars rows={cur.expensesByCategory} currency={cur.currency} /> : <p className="text-subhead text-fg-2">No expenses in this period.</p>}
            </section>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Group
              title="Owed by clients"
              description="Issued invoices with money still due, oldest first."
              action={
                <Link href="/manage/documents?tab=invoices" className="text-subhead text-accent">
                  All invoices
                </Link>
              }
            >
              {receivables.length === 0 ? (
                <p className="px-4 py-3 text-subhead text-fg-2">Every issued invoice is paid.</p>
              ) : (
                receivables.slice(0, 8).map((r) => (
                  <Link key={r.id} href={`/manage/documents/${r.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-hover">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {r.number} · {r.client ?? "No client"}
                      </span>
                      <span className="block truncate text-subhead text-fg-2">
                        {r.project?.name ?? "No project"}
                        {r.issuedAt ? ` · issued ${shortDate(r.issuedAt)}` : ""}
                      </span>
                    </span>
                    <span className="num shrink-0 font-semibold">{formatMoney(r.dueMinor, r.currency)}</span>
                  </Link>
                ))
              )}
            </Group>
            <div className="min-w-0">
              <div className="flex items-end justify-between gap-3 px-4 pb-2">
                <h2 className="text-headline font-semibold">Latest entries</h2>
                <Link href="/manage/finance/ledger" className="flex items-center gap-1 text-subhead text-accent">
                  Ledger <ArrowRight className="size-3.5" />
                </Link>
              </div>
              {data.recent.length ? <LedgerTable rows={data.recent} compact /> : <p className="px-4 text-subhead text-fg-2">Nothing recorded yet.</p>}
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}
