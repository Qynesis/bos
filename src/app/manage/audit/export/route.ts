import { NextResponse, type NextRequest } from "next/server";
import { getActor } from "@/platform/auth/actor";
import { db } from "@/platform/db";
import { audit } from "@/platform/audit";
import { csvBody } from "@/platform/lib/csv";
import { APP_TZ, todayISO } from "@/platform/lib/dates";

const dhaka = new Intl.DateTimeFormat("sv-SE", { timeZone: APP_TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
import { exportAudit, type AuditFilter } from "@/modules/audit/queries";

/** The filtered audit trail as CSV. Exporting is itself audited. */
export async function GET(req: NextRequest) {
  const actor = await getActor();
  if (!actor) return NextResponse.redirect(new URL("/login", req.url));
  if (!actor.can("audit.view")) return new NextResponse("You don't have access to the audit trail.", { status: 403 });
  const f = Object.fromEntries(req.nextUrl.searchParams.entries()) as AuditFilter;
  const rows = await exportAudit(actor, f);
  const body = csvBody([
    ["#", "Time (Dhaka)", "Time (UTC)", "Who", "Action", "Entity", "Entity ID", "Summary", "Details", "IP", "Browser"],
    ...rows.map((r) => [r.id, dhaka.format(r.createdAt), r.createdAt.toISOString(), r.actorName, r.action, r.entity, r.entityId, r.summary, r.data ? JSON.stringify(r.data) : "", r.ip, r.userAgent]),
  ]);
  await db.$transaction((tx) => audit(tx, actor.userId, { action: "audit.export", entity: "audit", summary: `Exported ${rows.length} audit rows` }));
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="bos-audit-${todayISO()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
