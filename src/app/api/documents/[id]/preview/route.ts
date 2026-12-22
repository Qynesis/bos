import { NextResponse } from "next/server";
import { getActor } from "@/platform/auth/actor";
import { db } from "@/platform/db";
import { documentModel } from "@/modules/documents/model";
import { renderWorking } from "@/modules/documents/service";
import { canEditDocument, canSeeDocument } from "@/modules/documents/access";
import { fileResponse } from "@/modules/documents/http";

export const dynamic = "force-dynamic";

/** Live studio preview: renders the posted (unsaved) model exactly as the PDF will look. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const { id } = await params;
  const doc = await db.document.findUnique({ where: { id }, select: { kind: true, number: true, revision: true, projectId: true, createdById: true } });
  if (!doc || !canSeeDocument(actor, doc)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!canEditDocument(actor, doc)) return NextResponse.json({ error: "No access." }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { model?: unknown; asIssued?: boolean } | null;
  const parsed = documentModel.safeParse(body?.model);
  if (!parsed.success) return NextResponse.json({ error: "Some fields are invalid.", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  const { bytes, filename } = await renderWorking(doc, parsed.data, "pdf", Boolean(body?.asIssued));
  return fileResponse(bytes, filename, "pdf", true);
}
