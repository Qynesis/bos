import { NextResponse } from "next/server";
import { getActor } from "@/platform/auth/actor";
import { shellCounts } from "@/modules/notifications/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  return NextResponse.json(await shellCounts(actor));
}
