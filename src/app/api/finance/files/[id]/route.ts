import { NextResponse, type NextRequest } from "next/server";
import { getActor } from "@/platform/auth/actor";
import { db } from "@/platform/db";
import { presignGet } from "@/platform/storage";

/** A ledger attachment: finance viewers only, via a short-lived signed link. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  if (!actor) return NextResponse.redirect(new URL("/login", req.url));
  if (!actor.can("finance.view")) return new NextResponse("You don't have access to finance files.", { status: 403 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const f = await db.storedFile.findUnique({ where: { id }, select: { key: true, name: true, purpose: true, ledgerEntryId: true } });
  if (!f || !f.ledgerEntryId) return new NextResponse("Not found", { status: 404 });
  const inline = req.nextUrl.searchParams.get("download") !== "1";
  return NextResponse.redirect(await presignGet(f.key, { filename: f.name, inline, expiresIn: 120 }), 303);
}
