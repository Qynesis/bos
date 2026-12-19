import { NextResponse, type NextRequest } from "next/server";
import { getActor } from "@/platform/auth/actor";
import { db } from "@/platform/db";
import { getObjectStream } from "@/platform/storage";
import { canSeeResearch } from "@/modules/research/access";

export const dynamic = "force-dynamic";

/**
 * A file from a research post, for people who can see that research. The app streams it (storage isn't reachable from
 * outside). Byte ranges are supported because browsers need them to play and skip through videos. ?download=1 saves it.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ fileId: string }> }) {
  const actor = await getActor();
  if (!actor) return NextResponse.redirect(new URL("/login", req.url));
  const { fileId } = await params;
  const missing = () => new NextResponse("Not found", { status: 404 });
  if (!/^[0-9a-f-]{36}$/i.test(fileId)) return missing();
  const f = await db.storedFile.findUnique({ where: { id: fileId }, select: { key: true, name: true, mime: true, size: true, purpose: true, uploadedById: true, projectId: true, researchEntry: { select: { projectId: true, deletedAt: true } } } });
  if (!f || f.purpose !== "research") return missing();
  // A file that isn't in a post yet is only for the person who just uploaded it (the preview in the form).
  const visible = f.researchEntry ? !f.researchEntry.deletedAt && canSeeResearch(actor, f.researchEntry.projectId) : f.uploadedById === actor.userId && f.projectId !== null && canSeeResearch(actor, f.projectId);
  if (!visible) return missing();

  const ascii = f.name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "");
  const inline = req.nextUrl.searchParams.get("download") !== "1";
  const headers: Record<string, string> = {
    // Set when it was uploaded, from a fixed list without HTML or SVG; the browser may not guess otherwise.
    "Content-Type": f.mime,
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    "Cache-Control": f.mime.startsWith("image/") ? "private, max-age=3600" : "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Accept-Ranges": "bytes",
  };
  const range = parseRange(req.headers.get("range"), f.size);
  if (range === "invalid") return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${f.size}` } });
  try {
    const obj = await getObjectStream(f.key, range ? `bytes=${range.start}-${range.end}` : undefined);
    headers["Content-Length"] = String(range ? range.end - range.start + 1 : f.size);
    if (range) headers["Content-Range"] = `bytes ${range.start}-${range.end}/${f.size}`;
    return new NextResponse(obj.body, { status: range ? 206 : 200, headers });
  } catch {
    return new NextResponse("The file is missing from storage.", { status: 404 });
  }
}

/** A single "bytes=a-b", "bytes=a-" or "bytes=-n" range; anything else is answered with the whole file. */
function parseRange(header: string | null, size: number): { start: number; end: number } | "invalid" | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start > end || start >= size ? "invalid" : { start, end };
}
