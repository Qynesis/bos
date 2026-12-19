import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { getActor } from "@/platform/auth/actor";
import { AppError } from "@/platform/errors";
import { findLock, sessionTokenFromCookie } from "@/platform/kiosk/lock";
import { assertCanUpload, storeResearchFile } from "@/modules/research/service";

export const dynamic = "force-dynamic";

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * One file for a research post: the request body is the file itself, its name is in ?name=. Streamed to storage, so a
 * long video never sits in memory. This route is left out of the proxy (see src/proxy.ts), so it checks the
 * client-mode lock here.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  // Only our own page can send this header: another site's script would need permission first (CORS), and never gets it.
  if (req.headers.get("x-bos-upload") !== "1") return refuse("Not allowed.", 403);
  const actor = await getActor();
  if (!actor) return refuse("Your session ended. Sign in again, then retry.", 401);
  const session = getSessionCookie(req);
  if (session && (await findLock(sessionTokenFromCookie(session)))) return refuse("Client mode is on. Unlock with your password to continue.", 423);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return refuse("Not found.", 404);
  if (!req.body) return refuse("The file is empty.", 400);
  try {
    await assertCanUpload(actor, id);
    return NextResponse.json(await storeResearchFile(actor, id, req.nextUrl.searchParams.get("name") ?? "", req.body));
  } catch (e) {
    if (e instanceof AppError) return refuse(e.message, e.code === "NOT_FOUND" ? 404 : e.code === "FORBIDDEN" ? 403 : 400);
    console.error("[research] upload failed", e);
    return refuse("The upload didn't finish. Check your connection and try again.", 500);
  }
}
