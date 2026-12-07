import { NextResponse } from "next/server";
import { getActor } from "@/platform/auth/actor";
import { db } from "@/platform/db";
import { getObjectBytes } from "@/platform/storage";

/**
 * Serves a stored brand image to signed-in staff (thumbnails in Settings and the studio). Signatures are private:
 * only people who manage them, may place others' signatures, or own that signature see them.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  if (!actor) return new NextResponse("Sign in first.", { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const asset = await db.brandAsset.findUnique({ where: { id }, include: { signatories: { select: { employee: { select: { userId: true } } } } } });
  if (!asset) return new NextResponse("Not found", { status: 404 });
  if (asset.kind === "SIGNATURE") {
    const own = asset.signatories.some((s) => s.employee.userId === actor.userId);
    if (!own && !actor.can("documents.template.manage") && !actor.can("documents.signature.use_others")) return new NextResponse("Not allowed", { status: 403 });
  }
  try {
    const bytes = await getObjectBytes(asset.key);
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": asset.mime,
        // Keys never change content, so the browser may keep it; private because it needs a session.
        "Cache-Control": "private, max-age=86400, immutable",
        "Content-Disposition": "inline",
      },
    });
  } catch {
    return new NextResponse("The file is missing from storage.", { status: 404 });
  }
}
