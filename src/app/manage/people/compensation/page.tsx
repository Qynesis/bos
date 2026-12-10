import type { Metadata } from "next";
import Link from "next/link";
import { Banknote } from "lucide-react";
import { requirePagePermission } from "@/platform/auth/actor";
import { compensationOverview } from "@/modules/employees/queries";
import { payBasisLabel } from "@/modules/employees/schema";
import { PeopleTabs } from "@/modules/employees/components/tabs";
import { Page } from "@/platform/ui/page";
import { Badge } from "@/platform/ui/badge";
import { Empty } from "@/platform/ui/empty";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { currencySymbol, formatMoney } from "@/platform/money";
import { shortDate } from "@/platform/lib/dates";

export const metadata: Metadata = { title: "Salaries" };

export default async function CompensationPage() {
  const actor = await requirePagePermission("employees.compensation.view");
  const { rows, totals } = await compensationOverview(actor);
  const missing = rows.filter((r) => !r.current && r.payBasis !== "PROJECT").length;
  return (
    <Page title="People" width="full">
      <PeopleTabs actor={actor} value="compensation" />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {totals.map((t) => (
          <div key={t.currency} className="rounded-group border border-separator bg-surface px-4 py-3">
            <p className="text-subhead text-fg-2">Monthly salaries ({currencySymbol(t.currency)})</p>
            <p className="num mt-1 text-title-2 font-bold">{formatMoney(t.monthlyMinor, t.currency)}</p>
            <p className="text-footnote text-fg-2">
              {t.people} {t.people === 1 ? "person" : "people"}
            </p>
          </div>
        ))}
        <div className="rounded-group border border-separator bg-surface px-4 py-3">
          <p className="text-subhead text-fg-2">No salary recorded</p>
          <p className="num mt-1 text-title-2 font-bold">{missing}</p>
          <p className="text-footnote text-fg-2">Salaried people without a record</p>
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="rounded-group border border-separator bg-surface">
          <Empty icon={<Banknote />} title="Nobody in the directory yet" />
        </div>
      ) : (
        <Table>
          <THead>
            <tr>
              <th>Person</th>
              <th className="hidden md:table-cell">Paid by</th>
              <th className="text-right">Monthly</th>
              <th className="hidden text-right sm:table-cell">Last change</th>
              <th className="hidden lg:table-cell">Since</th>
              <th className="hidden xl:table-cell">Scheduled</th>
            </tr>
          </THead>
          <TBody>
            {rows.map((r) => {
              const delta = r.current && r.previousMinor !== null ? r.current.monthlyMinor - r.previousMinor : null;
              return (
                <TR key={r.id} className="relative">
                  <td>
                    <Link href={`/manage/people/${r.id}?tab=salary`} className="after:absolute after:inset-0">
                      <span className="block font-semibold">{r.fullName}</span>
                      <span className="block text-subhead text-fg-2">{[r.designation, r.department].filter(Boolean).join(" · ") || r.code}</span>
                    </Link>
                  </td>
                  <td className="hidden text-fg-2 md:table-cell">{payBasisLabel[r.payBasis]}</td>
                  <td className="num text-right font-semibold">{r.current ? formatMoney(r.current.monthlyMinor, r.current.currency) : <span className="font-normal text-fg-3">Not recorded</span>}</td>
                  <td className={`num hidden text-right sm:table-cell ${delta && delta > 0 ? "text-success" : delta && delta < 0 ? "text-danger" : "text-fg-2"}`}>
                    {delta === null || !r.current ? "—" : `${delta > 0 ? "+" : delta < 0 ? "−" : ""}${formatMoney(Math.abs(delta), r.current.currency)}`}
                  </td>
                  <td className="hidden text-fg-2 lg:table-cell">{r.current ? shortDate(r.current.since) : "—"}</td>
                  <td className="hidden xl:table-cell">
                    {r.upcoming ? (
                      <Badge tone="accent">
                        {formatMoney(r.upcoming.monthlyMinor, r.upcoming.currency)} from {shortDate(r.upcoming.from)}
                      </Badge>
                    ) : (
                      <span className="text-fg-3">—</span>
                    )}
                  </td>
                </TR>
              );
            })}
          </TBody>
        </Table>
      )}
      <p className="mt-3 text-footnote text-fg-2">Salaries are confidential. Open a person to record a change; history can&apos;t be edited.</p>
    </Page>
  );
}
