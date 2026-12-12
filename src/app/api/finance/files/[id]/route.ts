import { NextResponse, type NextRequest } from "next/server";
import { getActor } from "@/platform/auth/actor";
import { db } from "@/platform/db";
import { getObjectStream } from "@/platform/storage";

/**
 * A ledger attachment, for finance viewers only. The app streams the file itself: storage is only reachable from
 * inside the server (http://rustfs:9000 in Docker), so a signed link to it would not open in the browser.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  if (!actor) return NextResponse.redirect(new URL("/login", req.url));
  if (!actor.can("finance.view")) return new NextResponse("You don't have access to finance files.", { status: 403 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const f = await db.storedFile.findUnique({ where: { id }, select: { key: true, name: true, mime: true, ledgerEntryId: true } });
  if (!f || !f.ledgerEntryId) return new NextResponse("Not found", { status: 404 });
  const inline = req.nextUrl.searchParams.get("download") !== "1";
  try {
    const obj = await getObjectStream(f.key);
    const ascii = f.name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "");
    const headers: Record<string, string> = {
      "Content-Type": f.mime || obj.mime || "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      "Cache-Control": "private, no-store",
      // Uploads are limited to PDFs, images, Office files, text and zip (no HTML or SVG), and the browser may not guess otherwise.
      "X-Content-Type-Options": "nosniff",
    };
    if (obj.size !== undefined) headers["Content-Length"] = String(obj.size);
    return new NextResponse(obj.body, { headers });
  } catch {
    return new NextResponse("The file is missing from storage.", { status: 404 });
  }
}
