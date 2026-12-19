import type { Metadata } from "next";
import Link from "next/link";
import { FolderKanban } from "lucide-react";
import { requirePagePermission } from "@/platform/auth/actor";
import { Page } from "@/platform/ui/page";
import { Empty } from "@/platform/ui/empty";
import { Badge } from "@/platform/ui/badge";
import { SegmentedLinks } from "@/platform/ui/segmented";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { formatMoney } from "@/platform/money";
import { cn } from "@/platform/ui/cn";
import { projectMoney } from "@/modules/finance/queries";
import { FinanceTabs } from "@/modules/finance/components/tabs";
import { projectKindLabel, projectStatusLabel, projectStatusTone } from "@/modules/projects/schema";

export const metadata: Metadata = { title: "Project budgets" };

export default async function BudgetsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const actor = await requirePagePermission("finance.view");
  const sp = await searchParams;
  const all = await projectMoney();
  const active = all.filter((p) => !["CLOSED", "DELIVERED"].includes(p.status));
  const rows = sp.show === "all" ? all : active;
  const totals = new Map<string, { contract: number; received: number; due: number; spent: number; budget: number; staffDue: number }>();
  for (const r of rows) {
    const t = totals.get(r.currency) ?? { contract: 0, received: 0, due: 0, spent: 0, budget: 0, staffDue: 0 };
    t.contract += r.contract ?? 0;
    t.received += r.received;
    t.due += r.clientDue;
    t.spent += r.expenses;
    t.budget += r.budget;
    t.staffDue += r.staffDue;
    totals.set(r.currency, t);
  }

  return (
    <Page title="Finance" width="full" subtitle="Every project's money at a glance: what was agreed, received, spent and still owed. Open a project to change its budget or pay people.">
      <FinanceTabs actor={actor} value="budgets" />
      <SegmentedLinks
        className="mb-4"
        value={sp.show === "all" ? "all" : "active"}
        options={[
          { value: "active", label: "Running", count: active.length, href: "/manage/finance/budgets" },
          { value: "all", label: "All projects", count: all.length, href: "/manage/finance/budgets?show=all" },
        ]}
      />
      {rows.length === 0 ? (
        <div className="rounded-group border border-separator bg-surface">
          <Empty icon={<FolderKanban />} title="No projects here">
            Projects appear once they are created from a client&apos;s requirements.
          </Empty>
        </div>
      ) : (
        <>
          <Table>
            <THead>
              <tr>
                <th>Project</th>
                <th className="hidden text-right md:table-cell">Contract</th>
                <th className="text-right">Received</th>
                <th className="hidden text-right lg:table-cell">Client owes</th>
                <th className="hidden text-right md:table-cell">Spent / budget</th>
                <th className="hidden text-right xl:table-cell">Staff due</th>
                <th className="text-right">Margin</th>
              </tr>
            </THead>
            <TBody>
              {rows.map((r) => {
                const fm = (v: number) => formatMoney(v, r.currency);
                const over = r.budget > 0 && r.expenses > r.budget;
                return (
                  <TR key={r.id} className="relative">
                    <td className="min-w-[14rem]">
                      <Link href={`/manage/projects/${r.id}?tab=finance`} className="font-semibold after:absolute after:inset-0">
                        {r.name}
                      </Link>
                      <span className="flex flex-wrap items-center gap-2 text-subhead text-fg-2">
                        {r.code} · {r.client ?? projectKindLabel[r.kind]}
                        <Badge tone={projectStatusTone[r.status as keyof typeof projectStatusTone]}>{projectStatusLabel[r.status as keyof typeof projectStatusLabel]}</Badge>
                      </span>
                    </td>
                    <td className="num hidden whitespace-nowrap text-right md:table-cell">{r.contract === null ? <span className="text-fg-3">—</span> : fm(r.contract)}</td>
                    <td className="num whitespace-nowrap text-right">{fm(r.received)}</td>
                    <td className={cn("num hidden whitespace-nowrap text-right lg:table-cell", r.clientDue > 0 && "font-medium")}>{r.kind === "CLIENT" ? fm(r.clientDue) : <span className="text-fg-3">—</span>}</td>
                    <td className="num hidden whitespace-nowrap text-right md:table-cell">
                      <span className={cn(over && "font-semibold text-danger")}>{fm(r.expenses)}</span>
                      <span className="block text-subhead text-fg-2">{r.budget ? `of ${fm(r.budget)}` : "no budget"}</span>
                    </td>
                    <td className="num hidden whitespace-nowrap text-right xl:table-cell">{r.staffDue ? fm(r.staffDue) : <span className="text-fg-3">—</span>}</td>
                    <td className={cn("num whitespace-nowrap text-right font-semibold", r.margin < 0 && "text-danger")}>{fm(r.margin)}</td>
                  </TR>
                );
              })}
            </TBody>
          </Table>
          <div className="mt-3 space-y-1 px-1 text-subhead text-fg-2">
            {[...totals].map(([c, t]) => (
              <p key={c} className="num">
                {c}: contracts {formatMoney(t.contract, c)} · received {formatMoney(t.received, c)} · clients owe {formatMoney(t.due, c)} · spent {formatMoney(t.spent, c)} of {formatMoney(t.budget, c)} budget · staff due {formatMoney(t.staffDue, c)}
              </p>
            ))}
          </div>
        </>
      )}
    </Page>
  );
}
