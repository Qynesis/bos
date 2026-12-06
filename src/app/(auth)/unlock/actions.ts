"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { verifyPassword } from "better-auth/crypto";
import { db } from "@/platform/db";
import { auth } from "@/platform/auth/auth";
import { requireActor } from "@/platform/auth/actor";
import { audit } from "@/platform/audit";
import { KIOSK_COOKIE, KIOSK_MAX_FAILURES, KIOSK_UI_COOKIE, kioskCookieOptions, readKiosk, safeNext, signKiosk } from "@/platform/kiosk";

export type UnlockState = { error?: string; remaining?: number } | null;

async function clearLock() {
  const jar = await cookies();
  jar.delete(KIOSK_COOKIE);
  jar.delete(KIOSK_UI_COOKIE);
}

/** Leaves client mode after checking the signed-in staff member's own password. */
export async function unlockAction(_prev: UnlockState, form: FormData): Promise<UnlockState> {
  const actor = await requireActor();
  const next = safeNext(String(form.get("next") ?? ""));
  const password = String(form.get("password") ?? "");
  const jar = await cookies();
  const state = await readKiosk(jar.get(KIOSK_COOKIE)?.value);
  if (!state) redirect(next); // not locked (expired or already unlocked)

  const account = await db.account.findFirst({ where: { userId: actor.userId, providerId: "credential" }, select: { password: true } });
  const ok = Boolean(password && account?.password && (await verifyPassword({ hash: account.password, password })));

  if (ok) {
    await clearLock();
    await db.$transaction((tx) => audit(tx, actor.userId, { action: "client_mode.exit", entity: "user", entityId: actor.userId, summary: "Left client mode" }));
    redirect(next);
  }

  const failures = state.failures + 1;
  if (failures >= KIOSK_MAX_FAILURES) {
    await db.$transaction((tx) =>
      audit(tx, actor.userId, { action: "client_mode.locked_out", entity: "user", entityId: actor.userId, summary: `Signed out after ${failures} wrong passwords in client mode` }),
    );
    await auth.api.signOut({ headers: await headers() }).catch(() => undefined);
    await clearLock();
    redirect("/login?reason=client-mode");
  }
  jar.set(KIOSK_COOKIE, await signKiosk({ iat: state.iat, failures }), kioskCookieOptions);
  return { error: "That password isn't right.", remaining: KIOSK_MAX_FAILURES - failures };
}

/** Signing out is always allowed from the lock screen: it exposes nothing. */
export async function signOutFromLock() {
  await auth.api.signOut({ headers: await headers() }).catch(() => undefined);
  await clearLock();
  redirect("/login");
}
