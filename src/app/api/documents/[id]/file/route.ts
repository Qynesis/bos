import { NextResponse, type NextRequest } from "next/server";
import { getActor } from "@/platform/auth/actor";
import { db } from "@/platform/db";
import { audit } from "@/platform/audit";
import { parseModel } from "@/modules/documents/model";
import { issueDocx, issuePdf, renderWorking } from "@/modules/documents/service";
import { fileResponse } from "@/modules/documents/http";
import { canSeeDocument } from "@/modules/documents/access";

export const dynamic = "force-dynamic";

/**
 * Downloads. Issued documents serve the official revision (?rev=n, default latest); ?draft=1 renders the working
 * copy with a DRAFT mark. ?format=pdf|docx, ?inline=1 opens in the browser.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const { id } = await params;
  const sp = req.nextUrl.searchParams;
  const format = sp.get("format") === "docx" ? "docx" : "pdf";
  const doc = await db.document.findUnique({ where: { id }, select: { id: true, kind: true, number: true, revision: true, projectId: true, createdById: true, model: true } });
  if (!doc || !canSeeDocument(actor, doc)) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const rev = Number(sp.get("rev")) || undefined;
  const issue = sp.get("draft") ? null : await db.documentIssue.findFirst({ where: { documentId: id, ...(rev ? { revision: rev } : {}) }, orderBy: { revision: "desc" }, select: { id: true, number: true, revision: true } });
  if (rev && !issue) return NextResponse.json({ error: "That revision doesn't exist." }, { status: 404 });

  const file = issue ? (format === "pdf" ? await issuePdf(issue.id) : await issueDocx(issue.id)) : await renderWorking(doc, parseModel(doc.model), format);
  await db.$transaction((tx) =>
    audit(tx, actor.userId, { action: "document.download", entity: "document", entityId: id, summary: `Downloaded ${issue ? `${issue.number} rev ${issue.revision}` : "a draft"} (${format.toUpperCase()})` }),
  );
  return fileResponse(file.bytes, file.filename, format, sp.get("inline") === "1");
}
