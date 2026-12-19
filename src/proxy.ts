import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { KIOSK_COOKIE, KIOSK_UI_COOKIE, kioskCookieOptions, readKiosk, signKiosk } from "@/platform/kiosk";
import { findLock, lockSession, sessionTokenFromCookie } from "@/platform/kiosk/lock";

/**
 * Client mode lock (see src/platform/kiosk). Runs before rendering, so a locked browser never receives internal
 * pages, RSC payloads or internal API responses. Real authorization still happens in services (Actor).
 *
 * The lock itself is a row on the server (kiosk/lock.ts) tied to the sign-in session; the signed cookie only saves a
 * database read while it is on. Without the cookie the proxy asks the database, so deleting the cookie in the
 * browser's developer tools, or letting it expire, unlocks nothing.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const sessionCookie = getSessionCookie(request);
  const kiosk = await readKiosk(request.cookies.get(KIOSK_COOKIE)?.value);

  // Entering client mode: lock this browser (only meaningful when someone is signed in).
  // Prefetches (a link merely visible on screen) must never lock the browser.
  if (pathname.startsWith("/client")) {
    if (!sessionCookie || isPrefetch(request)) return NextResponse.next();
    // Every visit makes sure the server-side lock exists, even when the cookie is already there.
    if (!(await lockSession(sessionTokenFromCookie(sessionCookie)))) return NextResponse.next();
    return kiosk ? NextResponse.next() : withLockCookies(NextResponse.next());
  }

  // A lock without a session protects nothing (signing in again needs the password anyway): clear the cookie.
  if (!sessionCookie) {
    if (!kiosk) return NextResponse.next();
    const res = NextResponse.next();
    res.cookies.delete(KIOSK_COOKIE);
    res.cookies.delete(KIOSK_UI_COOKIE);
    return res;
  }

  // The cookie says locked: trust it (the unlock screen checks the server before letting anyone out).
  // No cookie: the server decides. A lock found here means the cookie was deleted or expired; put it back.
  let restore = false;
  if (!kiosk) {
    if (!(await findLock(sessionTokenFromCookie(sessionCookie)))) return NextResponse.next();
    restore = true;
    console.warn(JSON.stringify({ level: "warn", event: "client_mode.cookie_restored", path: pathname }));
  }

  // The client-mode editor's own APIs: they return only client-facing PDFs, Word files and brand images, and still
  // check the signed-in staff member's permissions.
  if (KIOSK_SAFE_API.some((r) => r.test(pathname))) return restore ? withLockCookies(NextResponse.next()) : NextResponse.next();

  let res: NextResponse;
  if (pathname.startsWith("/api/")) {
    res = NextResponse.json({ error: "Client mode is on. Unlock with your password to continue." }, { status: 423 });
  } else {
    const url = request.nextUrl.clone();
    url.pathname = "/unlock";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    res = NextResponse.redirect(url);
  }
  return restore ? withLockCookies(res) : res;
}

async function withLockCookies(res: NextResponse) {
  res.cookies.set(KIOSK_COOKIE, await signKiosk({ iat: Math.floor(Date.now() / 1000), failures: 0 }), kioskCookieOptions);
  res.cookies.set(KIOSK_UI_COOKIE, "1", { ...kioskCookieOptions, httpOnly: false });
  return res;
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
    // Research uploads are left out because the proxy would hold each (up to 200 MB) body in memory and cut it at 10 MB;
    // that route checks the client-mode lock itself.
    "/api/((?!auth|cron|health|p/|research/[^/]+/upload$).*)",
  ],
};
