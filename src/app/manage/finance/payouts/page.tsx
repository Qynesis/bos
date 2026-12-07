import type { Metadata } from "next";
import Link from "next/link";
import { Users } from "lucide-react";
import { requirePagePermission } from "@/platform/auth/actor";
import { Page } from "@/platform/ui/page";
import { Empty } from "@/platform/ui/empty";
import { Button } from "@/platform/ui/button";
import { SegmentedLinks } from "@/platform/ui/segmented";
import { ParamSelect } from "@/platform/ui/search";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { withParam } from "@/platform/lib/url";
import { shortDate, todayISO } from "@/platform/lib/dates";
import { formatMoney } from "@/platform/money";
import { cn } from "@/platform/ui/cn";
import { ledgerOptions, staffDues } from "@/modules/finance/queries";
import { FinanceTabs } from "@/modules/finance/components/tabs";
import { PayoutSheet } from "@/modules/finance/components/budget-forms";
import { recordPayoutAction } from "../actions";

export const metadata: Metadata = { title: "Staff payouts" };

export default async function PayoutsPage({ searchParams }: { searchParams: Promise<{ person?: string; show?: string }> }) {
  const actor = await requirePagePermission("finance.view");
  const sp = await searchParams;
  const [rows, options] = await Promise.all([staffDues(actor, sp), ledgerOptions()]);
  const canPay = actor.can("finance.entry.create");
  const base = "/manage/finance/payouts";
  const today = todayISO();
  const dueTotals = new Map<string, number>();
  for (const r of rows) if (r.due > 0) dueTotals.set(r.currency, (dueTotals.get(r.currency) ?? 0) + r.due);

  return (
    <Page
      title="Finance"
      width="full"
      subtitle={
        dueTotals.size ? (
          <>Owed to project-basis staff: {[...dueTotals].map(([c, v]) => formatMoney(v, c)).join(" · ")}</>
        ) : (
          "What project-basis people were promised, what they've been paid and what is still due."
        )
      }
    >
      <FinanceTabs actor={actor} value="payouts" />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SegmentedLinks
          value={sp.show === "all" ? "all" : "due"}
          options={[
            { value: "due", label: "Still due", href: withParam(base, sp, "show", undefined) },
            { value: "all", label: "Everything", href: withParam(base, sp, "show", "all") },
          ]}
        />
        <ParamSelect param="person" label="Person">
          <option value="">Everyone</option>
          {options.people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.fullName}
            </option>
          ))}
        </ParamSelect>
      </div>
      {rows.length === 0 ? (
        <div className="rounded-group border border-separator bg-surface">
          <Empty icon={<Users />} title={sp.show === "all" ? "No agreed amounts yet" : "Nobody is owed anything"}>
            Agree an amount for a person on a project from the project&apos;s Finance tab. Payouts are then recorded here or there.
          </Empty>
        </div>
      ) : (
        <Table>
          <THead>
            <tr>
              <th>Person</th>
              <th>Project</th>
              <th className="hidden text-right md:table-cell">Agreed</th>
              <th className="hidden text-right md:table-cell">Paid</th>
              <th className="text-right">Due</th>
              <th className="hidden lg:table-cell">Last paid</th>
              {canPay && <th className="w-px" />}
            </tr>
          </THead>
          <TBody>
            {rows.map((r) => (
              <TR key={`${r.project.id}-${r.employee.id}-${r.currency}`}>
                <td>
                  <span className="block font-medium">{r.employee.fullName}</span>
                  <span className="text-subhead text-fg-2">{r.employee.designation?.name ?? (r.employee.payBasis === "PROJECT" ? "Project basis" : r.employee.payBasis === "MIXED" ? "Salary and project" : "Salaried")}</span>
                </td>
                <td className="max-w-[18rem]">
                  <Link href={`/manage/projects/${r.project.id}?tab=finance`} className="block truncate text-accent hover:underline">
                    {r.project.name}
                  </Link>
                  <span className="text-subhead text-fg-2">{r.project.code}</span>
                </td>
                <td className="num hidden whitespace-nowrap text-right md:table-cell">{formatMoney(r.allocated, r.currency)}</td>
                <td className="num hidden whitespace-nowrap text-right text-fg-2 md:table-cell">{formatMoney(r.paid, r.currency)}</td>
                <td className={cn("num whitespace-nowrap text-right font-semibold", r.due < 0 && "text-danger")}>{formatMoney(r.due, r.currency)}</td>
                <td className="hidden whitespace-nowrap text-fg-2 lg:table-cell">{r.lastPaidOn ? shortDate(r.lastPaidOn) : "Never"}</td>
                {canPay && (
                  <td className="text-right">
                    {r.due > 0 && (
                      <PayoutSheet
                        action={recordPayoutAction}
                        projectId={r.project.id}
                        employeeId={r.employee.id}
                        name={r.employee.fullName}
                        projectName={r.project.name}
                        dueMinor={r.due}
                        currency={r.currency}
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
    </Page>
  );
}
