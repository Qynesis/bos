import { NextResponse } from "next/server";
import { db } from "@/platform/db";

export const dynamic = "force-dynamic";

/**
 * Liveness + database check for Docker's HEALTHCHECK and uptime monitors. Public, says nothing sensitive.
 * Storage and mail are checked on Settings → System instead: their outages shouldn't restart the app.
 */
export async function GET() {
  const started = Date.now();
  try {
    await Promise.race([db.$queryRaw`SELECT 1`, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 3000))]);
    return NextResponse.json({ ok: true, database: "up", ms: Date.now() - started }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false, database: "down" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
