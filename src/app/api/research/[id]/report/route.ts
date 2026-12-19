import { NextResponse, type NextRequest } from "next/server";
import { getActor } from "@/platform/auth/actor";
import { audit } from "@/platform/audit";
import { db } from "@/platform/db";
import { AppError } from "@/platform/errors";
import { fileResponse } from "@/modules/documents/http";
import { buildReport, reportFileName } from "@/modules/research/report/model";
import { renderReportDocx } from "@/modules/research/report/docx";
import { renderReportPdf } from "@/modules/research/report/pdf";

export const dynamic = "force-dynamic";

/** The research report. ?format=pdf|docx, ?discussion=0 leaves the comments out, ?inline=1 opens in the browser. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  if (!actor) return NextResponse.redirect(new URL("/login", req.url));
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const sp = req.nextUrl.searchParams;
  const format = sp.get("format") === "docx" ? "docx" : "pdf";
  try {
    const report = await buildReport(actor, id, { discussion: sp.get("discussion") !== "0" });
    const bytes = format === "pdf" ? await renderReportPdf(report) : await renderReportDocx(report);
    await db.$transaction((tx) => audit(tx, actor.userId, { action: "research.report", entity: "project", entityId: id, summary: `Downloaded the research report of ${report.code} (${format === "pdf" ? "PDF" : "Word"})` }));
    return fileResponse(bytes, reportFileName(report, format), format, sp.get("inline") === "1");
  } catch (e) {
    if (e instanceof AppError) return new NextResponse(e.message, { status: e.code === "NOT_FOUND" ? 404 : 403 });
    console.error("[research] report failed", e);
    return new NextResponse("The report couldn't be made. Try again; if it keeps happening, tell the BOS admin.", { status: 500 });
  }
}
