"use server";
import { requireActor } from "@/platform/auth/actor";
import { runAction } from "@/platform/action";
import { formToObject } from "@/platform/lib/zod";
import * as S from "@/modules/announcements/service";

export async function postAnnouncementAction(form: FormData) {
  const actor = await requireActor();
  return runAction(async () => ({ id: (await S.postAnnouncement(actor, formToObject(form))).id }), "Announcement sent");
}

export async function acknowledgeAction(id: string) {
  const actor = await requireActor();
  return runAction(() => S.acknowledge(actor, id).then(() => null), "Thanks, noted");
}

export async function markSeenAction(id: string) {
  const actor = await requireActor();
  return runAction(() => S.markSeen(actor, id).then(() => null));
}

export async function withdrawAnnouncementAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => S.withdrawAnnouncement(actor, id, String(form.get("reason") ?? "") || undefined).then(() => null), "Announcement withdrawn");
}

export async function unpinAnnouncementAction(id: string) {
  const actor = await requireActor();
  return runAction(() => S.unpinAnnouncement(actor, id).then(() => null), "Unpinned");
}
