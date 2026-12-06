import { NextResponse, type NextRequest } from "next/server";
import { issuePdf, openShareLink } from "@/modules/documents/service";
import { fileResponse } from "@/modules/documents/http";

export const dynamic = "force-dynamic";

/** The shared document's official PDF (no login). Views are counted on the page, not here. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = await openShareLink(token, { count: false });
  if (!link) return NextResponse.json({ error: "This link has expired or was turned off." }, { status: 404 });
  const { bytes, filename } = await issuePdf(link.issue.id);
  return fileResponse(bytes, filename, "pdf", req.nextUrl.searchParams.get("inline") === "1");
}
