import { NextResponse } from "next/server";
import { getActor } from "@/platform/auth/actor";
import { openNotification } from "@/modules/notifications/inbox";

/** Opening a notification: mark it read, then go where it points (or back to the list). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  const back = new URL("/manage/notifications", req.url);
  if (!actor) return NextResponse.redirect(new URL("/login", req.url));
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.redirect(back);
  const n = await openNotification(actor, id);
  return NextResponse.redirect(n?.url ? new URL(n.url, req.url) : back, 303);
}
