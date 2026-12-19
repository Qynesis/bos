import { HandCoins, Plus, UserPlus } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Group } from "@/platform/ui/group";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { dateTime } from "@/platform/lib/dates";
import { formatMoney } from "@/platform/money";
import { cn } from "@/platform/ui/cn";
import type { FormAction } from "@/platform/ui/form";
import type { ProjectFinance } from "../queries";
import { BudgetSheet, PayoutSheet, StaffAllocationSheet } from "./budget-forms";
import { RecordEntrySheet, type EntryOptions } from "./entry-form";
import { LedgerTable } from "./ledger-table";

function Figure({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "danger" }) {
  return (
    <div className="rounded-group border border-separator bg-surface p-4">
      <p className="text-subhead text-fg-2">{label}</p>
      <p className={cn("num mt-1 text-headline font-bold", tone === "danger" && "text-danger")}>{value}</p>
      {note && <p className="mt-0.5 text-footnote text-fg-2">{note}</p>}
    </div>
  );
}

/** Money on one project: contract to margin, budget vs spent, staff agreed vs paid. Internal only. */
export function ProjectFinancePanel({
  data,
  projectId,
  projectName,
  today,
  can,
  options,
  actions,
}: {
  data: ProjectFinance;
  projectId: string;
  projectName: string;
  today: string;
  can: { budget: boolean; record: boolean };
  options: EntryOptions | null;
  actions: { budget: FormAction<unknown>; staff: FormAction<unknown>; payout: FormAction<unknown>; entry: FormAction<{ id: string; entryNo: number }> };
}) {
  const m = data.money;
  const c = m.currency;
  const fm = (v: number) => formatMoney(v, c);
  const expenseCats = (options?.categories ?? []).filter((x) => x.direction === "OUT" && !x.archived);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        {can.record && options && (
          <RecordEntrySheet
            options={options}
            action={actions.entry}
            today={today}
            defaults={{ projectId, currency: c, kind: "EXPENSE" }}
            title={`Record money for ${projectName}`}
            trigger={
              <Button size="sm">
                <Plus /> Record entry
              </Button>
            }
          />
        )}
        {can.budget && (
          <>
            <BudgetSheet
              action={actions.budget}
              currency={c}
              categories={expenseCats}
              budget={m.budget}
              trigger={
                <Button size="sm" variant="secondary">
                  <HandCoins /> Change budget
                </Button>
              }
            />
            <StaffAllocationSheet
              action={actions.staff}
              currency={c}
              people={options?.people ?? []}
              trigger={
                <Button size="sm" variant="secondary">
                  <UserPlus /> Agreed amount for a person
                </Button>
              }
            />
          </>
        )}
        {m.otherCurrencies.length > 0 && <span className="text-subhead text-fg-2">Also recorded in {m.otherCurrencies.join(", ")}; those amounts are in the ledger, not in these figures.</span>}
      </div>

      <div className={cn("grid grid-cols-2 gap-3", m.kind === "CLIENT" ? "md:grid-cols-3 2xl:grid-cols-6" : "lg:grid-cols-4")}>
        {m.kind === "CLIENT" ? (
          <>
            <Figure label="Contract value" value={m.contract === null ? "Not set" : fm(m.contract)} note={m.contract === null ? "Set when a quotation is accepted" : undefined} />
            <Figure label="Invoiced" value={fm(m.invoiced)} note={m.contract ? `${Math.round((m.invoiced / m.contract) * 100)}% of contract` : undefined} />
            <Figure label="Received" value={fm(m.received)} />
            <Figure label="Client still owes" value={fm(Math.max(m.clientDue, 0))} note={m.clientDue < 0 ? `Received ${fm(-m.clientDue)} more than agreed` : m.contract !== null && m.invoiced <= m.contract ? "Contract minus received" : "Invoiced minus received"} tone={m.clientDue > 0 ? "danger" : undefined} />
          </>
        ) : (
          <>
            <Figure label="Budget" value={m.budget ? fm(m.budget) : "Not set"} />
            <Figure label="Received" value={fm(m.received)} />
          </>
        )}
        <Figure label="Spent" value={fm(m.expenses)} note={m.budget ? `${fm(m.budgetLeft)} of budget left` : "No budget set"} tone={m.budget > 0 && m.budgetLeft < 0 ? "danger" : undefined} />
        <Figure label={m.kind === "CLIENT" ? "Margin so far" : "Net so far"} value={fm(m.margin)} note={m.received > 0 ? `${Math.round((m.margin / m.received) * 100)}% of received` : "Received minus spent"} tone={m.margin < 0 ? "danger" : undefined} />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Group title="Budget and spending" description="Spent counts expenses on this project, after reversals and adjustments.">
          {data.budgetLines.length === 0 ? (
            <p className="px-4 py-3 text-subhead text-fg-2">No budget or spending yet.</p>
          ) : (
            data.budgetLines.map((l) => {
              const hasWhole = data.budgetLines.some((x) => x.categoryId === null && x.budget > 0);
              const pct = l.budget > 0 ? Math.min(100, (l.spent / l.budget) * 100) : 0;
              const over = l.budget > 0 && l.spent > l.budget;
              return (
                <div key={l.categoryId ?? "all"} className="px-4 py-3">
                  <div className="mb-1.5 flex items-baseline justify-between gap-3 text-subhead">
                    <span className="truncate font-medium text-fg">{l.name}</span>
                    <span className="num shrink-0 text-fg-2">
                      {fm(l.spent)} <span className="text-fg-3">{l.budget ? `of ${fm(l.budget)}` : l.categoryId && hasWhole ? "from whole-project budget" : "no budget"}</span>
                    </span>
                  </div>
                  {l.budget > 0 && (
                    <div className="h-2 rounded-full bg-press">
                      <div className={cn("h-2 rounded-full", over ? "bg-danger" : "bg-accent")} style={{ width: `${pct}%` }} />
                    </div>
                  )}
                  {over && l.budget > 0 && <p className="mt-1 text-footnote text-danger">Over budget by {fm(l.spent - l.budget)}</p>}
                </div>
              );
            })
          )}
        </Group>

        <div className="min-w-0">
          <div className="px-4 pb-2">
            <h2 className="text-headline font-semibold">Staff on project basis</h2>
            <p className="mt-0.5 text-subhead text-fg-2">Agreed amounts, payouts and what is still due.</p>
          </div>
          {data.staff.length === 0 ? (
            <div className="rounded-group border border-separator bg-surface px-4 py-3 text-subhead text-fg-2">Nobody has an agreed amount on this project.</div>
          ) : (
            <Table>
              <THead>
                <tr>
                  <th>Person</th>
                  <th className="text-right">Agreed</th>
                  <th className="hidden text-right sm:table-cell">Paid</th>
                  <th className="text-right">Due</th>
                  {can.record && <th className="w-px" />}
                </tr>
              </THead>
              <TBody>
                {data.staff.map((s) => (
                  <TR key={s.employeeId}>
                    <td className="font-medium">{s.name}</td>
                    <td className="num text-right">{fm(s.allocated)}</td>
                    <td className="num hidden text-right text-fg-2 sm:table-cell">{fm(s.paid)}</td>
                    <td className={cn("num text-right font-semibold", s.allocated - s.paid < 0 && "text-danger")}>{fm(s.allocated - s.paid)}</td>
                    {can.record && (
                      <td className="text-right">
                        {s.allocated - s.paid > 0 && (
                          <PayoutSheet
                            action={actions.payout}
                            projectId={projectId}
                            employeeId={s.employeeId}
                            name={s.name}
                            projectName={projectName}
                            dueMinor={s.allocated - s.paid}
                            currency={c}
                            today={today}
                            trigger={
                              <Button size="sm" variant="tinted">
                                Pay
                              </Button>
                            }
                          />
                        )}
                      </td>
                    )}
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="min-w-0">
          <h2 className="px-4 pb-2 text-headline font-semibold">Latest money on this project</h2>
          {data.recent.length ? <LedgerTable rows={data.recent.map((r) => ({ ...r, document: r.document ? { number: r.document } : null }))} compact /> : <p className="px-4 text-subhead text-fg-2">Nothing recorded yet.</p>}
        </div>
        <Group title="Budget and agreed-amount history" description="Every change, with who made it and why.">
          {data.history.length === 0 ? (
            <p className="px-4 py-3 text-subhead text-fg-2">No changes yet.</p>
          ) : (
            data.history.slice(0, 20).map((h) => (
              <div key={h.id} className="flex items-start gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-body">
                    <span className="font-medium">{h.type === "budget" ? `Budget · ${h.label}` : `Agreed · ${h.label}`}</span>
                  </p>
                  <p className="text-subhead text-fg-2">
                    {h.reason} · {h.by} · {dateTime(h.at)}
                  </p>
                </div>
                <span className={cn("num shrink-0 font-medium", h.amountMinor < 0 ? "text-danger" : "text-fg")}>
                  {h.amountMinor > 0 ? "+" : "−"}
                  {formatMoney(Math.abs(h.amountMinor), h.currency)}
                </span>
              </div>
            ))
          )}
        </Group>
      </div>
    </div>
  );
}
