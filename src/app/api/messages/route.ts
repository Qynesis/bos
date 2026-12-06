import { NextResponse } from "next/server";
import { getActor } from "@/platform/auth/actor";
import { listChannels } from "@/modules/messaging/queries";

export const dynamic = "force-dynamic";

/** Inbox list: channels with unread counts and latest message (polled by the messages screen). */
export async function GET() {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  if (!actor.can("messages.use")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return NextResponse.json({ channels: await listChannels(actor) });
}
