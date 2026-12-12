import Link from "next/link";
import { Paperclip } from "lucide-react";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { Badge, type Tone } from "@/platform/ui/badge";
import { shortDate } from "@/platform/lib/dates";
import { formatMoney } from "@/platform/money";
import { cn } from "@/platform/ui/cn";
import type { LedgerKind } from "@/generated/prisma/client";
import { KIND_LABEL } from "../schema";

const KIND_TONE: Record<LedgerKind, Tone> = { INCOME: "success", EXPENSE: "neutral", REVERSAL: "warning", ADJUSTMENT: "purple" };

export function KindBadge({ kind }: { kind: LedgerKind }) {
  return <Badge tone={KIND_TONE[kind]}>{KIND_LABEL[kind]}</Badge>;
}

/** Signed amount: money in is green with +, money out plain with −. */
export function SignedAmount({ direction, amountMinor, currency, className }: { direction: "IN" | "OUT"; amountMinor: number; currency: string; className?: string }) {
  return (
    <span className={cn("num whitespace-nowrap font-medium", direction === "IN" ? "text-success" : "text-fg", className)}>
      {direction === "IN" ? "+" : "−"}
      {formatMoney(amountMinor, currency)}
    </span>
  );
}

export type LedgerTableRow = {
  id: string;
  entryNo: number;
  kind: LedgerKind;
  direction: "IN" | "OUT";
  amountMinor: number;
  currency: string;
  category: string;
  occurredOn: string;
  description: string;
  method?: string | null;
  project?: { code: string; name: string } | null;
  client?: string | null;
  employee?: string | null;
  document?: { number: string | null } | null;
  reversedBy?: number | null;
  corrects?: number | null;
  reverses?: number | null;
  files?: number;
};

export function LedgerTable({ rows, compact = false }: { rows: LedgerTableRow[]; compact?: boolean }) {
  return (
    <Table>
      <THead>
        <tr>
          <th className="w-16">#</th>
          <th className={cn("hidden", !compact && "sm:table-cell")}>Date</th>
          <th>Description</th>
          {!compact && <th className="hidden lg:table-cell">Category</th>}
          {!compact && <th className="hidden xl:table-cell">Kind</th>}
          <th className="text-right">Amount</th>
        </tr>
      </THead>
      <TBody>
        {rows.map((r) => {
          const links = [r.project ? `${r.project.code} · ${r.project.name}` : null, r.client, r.employee, r.document?.number].filter(Boolean);
          return (
            <TR key={r.id} className={cn("relative", r.reversedBy && "text-fg-2")}>
              <td className="num whitespace-nowrap text-fg-2">
                <Link href={`/manage/finance/ledger/${r.id}`} className="after:absolute after:inset-0">
                  #{r.entryNo}
                </Link>
              </td>
              <td className={cn("hidden whitespace-nowrap text-fg-2", !compact && "sm:table-cell")}>{shortDate(r.occurredOn)}</td>
              {/* w-full + max-w-0 lets the description shrink and truncate, so the amount column always stays in view. */}
              <td className={cn("w-full max-w-0", compact ? "min-w-[10rem]" : "min-w-[12rem]")}>
                <span className={cn("block truncate font-medium", r.reversedBy && "line-through decoration-fg-3")}>{r.description}</span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-subhead text-fg-2">
                  <span className={cn(!compact && "sm:hidden")}>{shortDate(r.occurredOn)}</span>
                  <span className={cn(!compact && "lg:hidden")}>{r.category}</span>
                  {links.length > 0 && <span className="truncate">{links.join(" · ")}</span>}
                  {r.reversedBy && <Badge tone="warning">Reversed by #{r.reversedBy}</Badge>}
                  {r.reverses && <span>Reverses #{r.reverses}</span>}
                  {r.corrects && !r.reverses && <span>Corrects #{r.corrects}</span>}
                  {!!r.files && (
                    <span className="inline-flex items-center gap-0.5" title={`${r.files} attachment${r.files > 1 ? "s" : ""}`}>
                      <Paperclip className="size-3.5" aria-hidden />
                      {r.files}
                    </span>
                  )}
                  {compact && r.kind !== "INCOME" && r.kind !== "EXPENSE" && <KindBadge kind={r.kind} />}
                </span>
              </td>
              {!compact && <td className="hidden whitespace-nowrap text-fg-2 lg:table-cell">{r.category}</td>}
              {!compact && (
                <td className="hidden xl:table-cell">
                  <KindBadge kind={r.kind} />
                </td>
              )}
              <td className="text-right">
                <SignedAmount direction={r.direction} amountMinor={r.amountMinor} currency={r.currency} />
                {r.method && <span className="block text-subhead text-fg-2">{r.method}</span>}
              </td>
            </TR>
          );
        })}
      </TBody>
    </Table>
  );
}
