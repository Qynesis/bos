"use server";
import { requireActor } from "@/platform/auth/actor";
import { runAction } from "@/platform/action";
import * as N from "@/modules/notifications/inbox";

export async function setNotificationReadAction(id: string, read: boolean) {
  const actor = await requireActor();
  return runAction(() => N.setNotificationRead(actor, id, read));
}

export async function markAllReadAction() {
  const actor = await requireActor();
  return runAction(() => N.markAllRead(actor), "All marked as read");
}

export async function clearReadAction() {
  const actor = await requireActor();
  return runAction(() => N.clearRead(actor), "Read notifications cleared");
}
