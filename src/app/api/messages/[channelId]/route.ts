import { NextResponse, type NextRequest } from "next/server";
import { getActor } from "@/platform/auth/actor";
import { listMessages } from "@/modules/messaging/queries";

export const dynamic = "force-dynamic";

/**
 * Messages of a channel. `?after=<iso>` returns what changed since then (polling transport); `?before=<iso>` pages
 * back. The client merges by id, so the overlapping `cursor` never duplicates anything.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ channelId: string }> }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const { channelId } = await params;
  const sp = req.nextUrl.searchParams;
  const res = await listMessages(actor, channelId, { after: sp.get("after") ?? undefined, before: sp.get("before") ?? undefined });
  if (!res) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json(res, { headers: { "cache-control": "no-store" } });
}
