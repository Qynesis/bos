import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { KIOSK_COOKIE, KIOSK_UI_COOKIE, kioskCookieOptions, readKiosk, signKiosk } from "@/platform/kiosk";

/**
 * Client mode lock (see src/platform/kiosk). Runs before rendering, so a locked browser never receives internal
 * pages, RSC payloads or internal API responses. Real authorization still happens in services (Actor).
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSession = Boolean(getSessionCookie(request));
  const kiosk = await readKiosk(request.cookies.get(KIOSK_COOKIE)?.value);

  // Entering client mode: lock this browser (only meaningful when someone is signed in).
  // Prefetches (a link merely visible on screen) must never lock the browser.
  if (pathname.startsWith("/client")) {
    if (!hasSession || kiosk || isPrefetch(request)) return NextResponse.next();
    const res = NextResponse.next();
    res.cookies.set(KIOSK_COOKIE, await signKiosk({ iat: Math.floor(Date.now() / 1000), failures: 0 }), kioskCookieOptions);
    res.cookies.set(KIOSK_UI_COOKIE, "1", { ...kioskCookieOptions, httpOnly: false });
    return res;
  }

  if (!kiosk) return NextResponse.next();

  // A lock without a session protects nothing (signing in again needs the password anyway): clear it.
  if (!hasSession) {
    const res = NextResponse.next();
    res.cookies.delete(KIOSK_COOKIE);
    res.cookies.delete(KIOSK_UI_COOKIE);
    return res;
  }

  // The client-mode editor's own APIs: they return only client-facing PDFs, Word files and brand images, and still
  // check the signed-in staff member's permissions.
  if (KIOSK_SAFE_API.some((r) => r.test(pathname))) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Client mode is on. Unlock with your password to continue." }, { status: 423 });
  }
  const url = request.nextUrl.clone();
  url.pathname = "/unlock";
  url.search = `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

const KIOSK_SAFE_API = [/^\/api\/documents\/[0-9a-f-]{36}\/(preview|file)$/i, /^\/api\/assets\/[0-9a-f-]{36}$/i];

function isPrefetch(request: NextRequest) {
  const h = request.headers;
  return (
    h.has("next-router-prefetch") ||
    h.has("next-router-segment-prefetch") ||
    h.get("sec-purpose")?.includes("prefetch") === true ||
    h.get("purpose") === "prefetch"
  );
}

export const config = {
  matcher: [
    "/manage/:path*",
    "/client/:path*",
    // Internal APIs. Public ones (/api/auth, /api/cron, /api/health, /api/p) stay reachable.
    "/api/((?!auth|cron|health|p/).*)",
  ],
};
