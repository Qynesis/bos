import Link from "next/link";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { shortDate } from "@/platform/lib/dates";
import { formatMoney } from "@/platform/money";
import type { DocumentRow } from "../queries";
import { DocStatusBadge } from "./status";

const KIND = { QUOTATION: "Quotation", INVOICE: "Invoice", RECEIPT: "Money receipt" } as const;

/** Quotations, invoices or receipts as a table; used on the documents, project and client pages. */
export function DocumentTable({ rows, showReceived = false, showKind = false }: { rows: DocumentRow[]; showReceived?: boolean; showKind?: boolean }) {
  return (
    <Table>
      <THead>
        <tr>
          <th>Number</th>
          <th>For</th>
          <th className="hidden md:table-cell">Project</th>
          <th className="hidden sm:table-cell">Date</th>
          <th className="text-right">Total</th>
          {showReceived && <th className="hidden text-right lg:table-cell">Received</th>}
          <th>Status</th>
        </tr>
      </THead>
      <TBody>
        {rows.map((r) => (
          <TR key={r.id} className="relative">
            <td className="whitespace-nowrap">
              <Link href={`/manage/documents/${r.id}`} className="font-semibold text-fg after:absolute after:inset-0">
                {r.number ?? <span className="text-fg-2">Draft</span>}
              </Link>
              {r.revision > 1 && <span className="ml-1.5 text-footnote text-fg-3">Rev {r.revision}</span>}
              {showKind && <span className="block text-subhead text-fg-2">{KIND[r.kind]}</span>}
            </td>
            <td className="max-w-[16rem]">
              <span className="block truncate">{r.clientName ?? <span className="text-fg-3">No client</span>}</span>
              <span className="block truncate text-subhead text-fg-2 md:hidden">{r.projectName ?? r.title}</span>
            </td>
            <td className="hidden max-w-[18rem] md:table-cell">
              <span className="block truncate">{r.projectName ?? r.title}</span>
              {r.projectCode && <span className="text-subhead text-fg-3">{r.projectCode}</span>}
            </td>
            <td className="hidden whitespace-nowrap text-fg-2 sm:table-cell">{shortDate(r.date)}</td>
            <td className="num whitespace-nowrap text-right font-medium">{formatMoney(r.totalMinor, r.currency)}</td>
            {showReceived && <td className="num hidden whitespace-nowrap text-right text-fg-2 lg:table-cell">{r.receivedMinor !== null ? formatMoney(r.receivedMinor, r.currency) : "—"}</td>}
            <td>
              <DocStatusBadge status={r.status} payment={r.payment} />
            </td>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}
