/**
 * Client mode lock ("kiosk"). Entering any /client/* page on a signed-in browser locks that sign-in session on the
 * server (./lock.ts) and sets a signed, httpOnly cookie that saves the proxy a database read while locked. While
 * locked, every internal route (/manage, internal APIs) redirects to /unlock, which asks for the staff member's own
 * password. A customer holding the device can't reach internal data with Back, the address bar, a new tab, or by
 * deleting the cookie. Five wrong passwords (counted on the server) sign the browser out.
 *
 * Shared by src/proxy.ts and server code, so it uses only Web Crypto (no "server-only", no Node APIs).
 */
export const KIOSK_COOKIE = "bos_kiosk";
/** Readable companion cookie so client code can detect the lock (e.g. on a back-forward cache restore). */
export const KIOSK_UI_COOKIE = "bos_kiosk_ui";
export const KIOSK_MAX_AGE = 12 * 60 * 60;
export const KIOSK_MAX_FAILURES = 5;

/** `failures` is kept for the cookie format only; the server-side lock row counts wrong passwords. */
export type KioskState = { iat: number; failures: number };

const enc = new TextEncoder();

async function hmac(data: string): Promise<string> {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  const key = await crypto.subtle.importKey("raw", enc.encode(`kiosk:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function signKiosk(state: KioskState): Promise<string> {
  const body = `${state.iat}.${state.failures}`;
  return `${body}.${await hmac(body)}`;
}

/** Returns the state when the cookie is genuine and not expired; null otherwise. */
export async function readKiosk(value: string | undefined | null): Promise<KioskState | null> {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [iat, failures, sig] = parts;
  const expected = await hmac(`${iat}.${failures}`);
  if (expected.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff !== 0) return null;
  const state = { iat: Number(iat), failures: Number(failures) };
  if (!Number.isFinite(state.iat) || Date.now() / 1000 - state.iat > KIOSK_MAX_AGE) return null;
  return state;
}

export const kioskCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: KIOSK_MAX_AGE,
};

/** Only same-site workspace paths may be the destination after unlocking. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/manage") || next.startsWith("//")) return "/manage";
  return next;
}
