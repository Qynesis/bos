"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Dialog as D } from "radix-ui";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Input, Select } from "@/platform/ui/input";
import { Badge } from "@/platform/ui/badge";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { cn } from "@/platform/ui/cn";
import { formatMoney } from "@/platform/money";
import { projectStatusLabel, projectStatusTone, type ProjectStatus } from "@/modules/projects/schema";

export type ProjectValueRow = {
  id: string;
  code: string;
  name: string;
  client: string;
  status: string;
  /** Accepted contract, or the issued invoices when they come to more. 0 when neither exists. */
  value: number;
  hasContract: boolean;
  received: number;
  /** value − received; negative when the client paid more than agreed. */
  due: number;
};

type Money = "all" | "due" | "paid" | "none";
const PAGE = 10;

/** A clickable figure tile that opens every project's agreed value, collected and still-owed amounts. */
export function ProjectValueTile({
  rows,
  currency,
  label,
  value,
  note,
  initialMoney = "all",
  tone,
}: {
  rows: ProjectValueRow[];
  currency: string;
  label: string;
  value: string;
  note?: string;
  initialMoney?: Money;
  tone?: "danger";
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [client, setClient] = useState("");
  const [money, setMoney] = useState<Money>(initialMoney);
  const [page, setPage] = useState(0);

  const clients = useMemo(() => [...new Set(rows.map((r) => r.client))].sort((a, b) => a.localeCompare(b)), [rows]);
  const statuses = useMemo(() => [...new Set(rows.map((r) => r.status))], [rows]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (needle && !`${r.name} ${r.code} ${r.client}`.toLowerCase().includes(needle)) return false;
      if (status && r.status !== status) return false;
      if (client && r.client !== client) return false;
      if (money === "due" && r.due <= 0) return false;
      if (money === "paid" && (r.value === 0 || r.due > 0)) return false;
      if (money === "none" && r.value !== 0) return false;
      return true;
    });
  }, [rows, q, status, client, money]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const current = Math.min(page, pages - 1);
  const shown = filtered.slice(current * PAGE, current * PAGE + PAGE);
  const total = filtered.reduce((t, r) => ({ value: t.value + r.value, received: t.received + r.received, due: t.due + Math.max(r.due, 0) }), { value: 0, received: 0, due: 0 });
  const fm = (n: number) => formatMoney(n, currency);
  const reset = (fn: () => void) => {
    fn();
    setPage(0);
  };

  return (
    <D.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setQ("");
          setStatus("");
          setClient("");
          setMoney(initialMoney);
          setPage(0);
        }
      }}
    >
      <D.Trigger asChild>
        <button type="button" className="rounded-group border border-separator bg-surface p-4 text-left transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-accent-soft">
          <p className="text-subhead text-fg-2">{label}</p>
          <p className={cn("num mt-1 text-title font-bold", tone === "danger" && "text-danger")}>{value}</p>
          <p className="mt-0.5 text-footnote text-fg-2">
            {note}
            {note ? " · " : ""}
            <span className="text-accent">See projects</span>
          </p>
        </button>
      </D.Trigger>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-[var(--overlay)] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <D.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-5xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-[16px] bg-raised shadow-float outline-none duration-200 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95">
          <div className="flex items-start gap-3 border-b border-separator px-5 py-4">
            <div className="min-w-0 flex-1">
              <D.Title className="text-headline font-semibold">{label}</D.Title>
              <D.Description className="mt-0.5 text-subhead text-fg-2">What each client agreed to pay (the accepted quotation, or the invoices if they come to more), what came in, and what is still owed. All time, in {currency}.</D.Description>
            </div>
            <D.Close className="-mr-1.5 rounded-full p-1.5 text-fg-2 hover:bg-press" aria-label="Close">
              <X className="size-5" />
            </D.Close>
          </div>

          <div className="grid grid-cols-2 gap-2 border-b border-separator px-5 py-3 lg:grid-cols-4">
            <Input className="col-span-2 lg:col-span-1" type="search" placeholder="Search project, code or client" value={q} onChange={(e) => reset(() => setQ(e.target.value))} aria-label="Search" />
            <Select value={client} onChange={(e) => reset(() => setClient(e.target.value))} aria-label="Client">
              <option value="">All clients</option>
              {clients.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Select value={status} onChange={(e) => reset(() => setStatus(e.target.value))} aria-label="Status">
              <option value="">All statuses</option>
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {projectStatusLabel[s as ProjectStatus] ?? s}
                </option>
              ))}
            </Select>
            <Select value={money} onChange={(e) => reset(() => setMoney(e.target.value as Money))} aria-label="Payment">
              <option value="all">Any payment state</option>
              <option value="due">Client still owes</option>
              <option value="paid">Fully paid</option>
              <option value="none">No contract yet</option>
            </Select>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 scrollbar-thin">
            {shown.length === 0 ? (
              <p className="py-10 text-center text-subhead text-fg-2">No project matches these filters.</p>
            ) : (
              <Table>
                <THead>
                  <tr>
                    <th>Project</th>
                    <th className="hidden md:table-cell">Status</th>
                    <th className="text-right">Value</th>
                    <th className="hidden text-right sm:table-cell">Received</th>
                    <th className="text-right">Still owed</th>
                  </tr>
                </THead>
                <TBody>
                  {shown.map((r) => (
                    <TR key={r.id}>
                      <td className="min-w-0">
                        <Link href={`/manage/projects/${r.id}?tab=finance`} className="font-medium hover:underline">
                          {r.name}
                        </Link>
                        <span className="block text-subhead text-fg-2">
                          {r.code} · {r.client}
                        </span>
                      </td>
                      <td className="hidden md:table-cell">
                        <Badge tone={projectStatusTone[r.status as ProjectStatus] ?? "neutral"}>{projectStatusLabel[r.status as ProjectStatus] ?? r.status}</Badge>
                      </td>
                      <td className="num text-right whitespace-nowrap">{r.value ? fm(r.value) : <span className="text-fg-3">Not set</span>}</td>
                      <td className="num hidden text-right whitespace-nowrap text-fg-2 sm:table-cell">{fm(r.received)}</td>
                      <td className={cn("num text-right font-semibold whitespace-nowrap", r.due > 0 && "text-danger")}>
                        {fm(Math.max(r.due, 0))}
                        {r.due < 0 && <span className="block text-footnote font-normal text-fg-2">{fm(-r.due)} over</span>}
                      </td>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-separator px-5 py-3 text-subhead">
            <span className="text-fg-2">
              {filtered.length} project{filtered.length === 1 ? "" : "s"} · value <span className="num font-semibold text-fg">{fm(total.value)}</span> · received <span className="num font-semibold text-fg">{fm(total.received)}</span> · still owed{" "}
              <span className="num font-semibold text-fg">{fm(total.due)}</span>
            </span>
            <span className="ml-auto flex items-center gap-2">
              <Button size="icon-sm" variant="ghost" disabled={current === 0} onClick={() => setPage(current - 1)} aria-label="Previous page">
                <ChevronLeft />
              </Button>
              <span className="num text-fg-2">
                {current + 1} / {pages}
              </span>
              <Button size="icon-sm" variant="ghost" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} aria-label="Next page">
                <ChevronRight />
              </Button>
            </span>
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
