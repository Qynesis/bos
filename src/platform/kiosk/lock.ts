import "server-only";
import { db } from "@/platform/db";

/**
 * The server-side half of the client mode lock. The cookie in ./index.ts only spares a database read while the lock
 * is on; this row is what counts. Deleting the cookie in the browser's developer tools, or waiting for it to expire,
 * therefore unlocks nothing: the next request finds the row, puts the cookie back and goes to /unlock.
 *
 * Rows hang off the Better Auth session (one per signed-in browser), so signing out or the session expiring ends the
 * lock, and a person's other devices stay unlocked.
 */

/** Better Auth's session cookie is `<token>.<signature>`; the token is what the sessions table stores. */
export function sessionTokenFromCookie(value: string | null | undefined): string | null {
  if (!value) return null;
  const token = value.split(".")[0];
  return token && /^[A-Za-z0-9_-]{16,128}$/.test(token) ? token : null;
}

export type ServerLock = { sessionId: string; failures: number };

/** The lock on the browser holding this session token, if any. */
export async function findLock(sessionToken: string | null): Promise<ServerLock | null> {
  if (!sessionToken) return null;
  return db.clientModeLock.findFirst({
    where: { session: { token: sessionToken, expiresAt: { gt: new Date() } } },
    select: { sessionId: true, failures: true },
  });
}

/** Locks the browser holding this session token. Does nothing for an unknown or expired session. */
export async function lockSession(sessionToken: string | null): Promise<boolean> {
  if (!sessionToken) return false;
  const session = await db.session.findUnique({ where: { token: sessionToken }, select: { id: true, userId: true, expiresAt: true } });
  if (!session || session.expiresAt <= new Date()) return false;
  await db.clientModeLock.upsert({
    where: { sessionId: session.id },
    create: { sessionId: session.id, userId: session.userId },
    update: {},
  });
  return true;
}

/** Counts a wrong password and returns the new total. */
export async function recordFailure(sessionId: string): Promise<number> {
  const row = await db.clientModeLock.update({ where: { sessionId }, data: { failures: { increment: 1 } }, select: { failures: true } });
  return row.failures;
}

export async function unlockSession(sessionId: string): Promise<void> {
  await db.clientModeLock.deleteMany({ where: { sessionId } });
}
