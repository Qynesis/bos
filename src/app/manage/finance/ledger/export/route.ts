import { NextResponse, type NextRequest } from "next/server";
import { getActor } from "@/platform/auth/actor";
import { db } from "@/platform/db";
import { audit } from "@/platform/audit";
import { todayISO } from "@/platform/lib/dates";
import { toMajor } from "@/platform/money";
import { exportEntries, type LedgerFilter } from "@/modules/finance/queries";

function cell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  // Quote everything; neutralise spreadsheet formulas in text cells.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** The filtered ledger as CSV (UTF-8 with BOM so Excel shows Bangla correctly). */
export async function GET(req: NextRequest) {
  const actor = await getActor();
  if (!actor) return NextResponse.redirect(new URL("/login", req.url));
  if (!actor.can("finance.view")) return new NextResponse("You don't have access to the ledger.", { status: 403 });
  const f = Object.fromEntries(req.nextUrl.searchParams.entries()) as LedgerFilter;
  const rows = await exportEntries(actor, f);
  const head = ["Entry", "Date", "Kind", "Direction", "Amount", "Signed amount", "Currency", "Category", "Description", "Project code", "Project", "Client", "Staff", "Invoice", "Method", "Reference", "Reason", "Reverses entry", "Corrects entry", "Recorded at", "Hash"];
  const lines = [head.map(cell).join(",")];
  for (const r of rows) {
    const major = toMajor(r.amountMinor, r.currency);
    lines.push(
      [
        r.entryNo,
        r.occurredOn.toISOString().slice(0, 10),
        r.kind,
        r.direction,
        major,
        r.direction === "IN" ? major : -major,
        r.currency,
        r.category.name,
        r.description,
        r.project?.code,
        r.project?.name,
        r.client?.name,
        r.employee?.fullName,
        r.document?.number,
        r.method,
        r.reference,
        r.reason,
        r.reverses?.entryNo,
        r.corrects?.entryNo,
        r.createdAt.toISOString(),
        r.hash,
      ]
        .map(cell)
        .join(","),
    );
  }
  await db.$transaction((tx) => audit(tx, actor.userId, { action: "ledger.export", entity: "ledger", summary: `Exported ${rows.length} ledger entries` }));
  return new NextResponse(`﻿${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="bos-ledger-${todayISO()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
