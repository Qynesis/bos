"use server";
import { requireActor } from "@/platform/auth/actor";
import { runAction } from "@/platform/action";
import { formToObject } from "@/platform/lib/zod";
import * as A from "@/modules/account/service";

export async function updateOwnNameAction(form: FormData) {
  const actor = await requireActor();
  return runAction(() => A.updateOwnName(actor, formToObject(form)), "Name saved");
}

export async function setEmailPreferencesAction(form: FormData) {
  const actor = await requireActor();
  return runAction(() => A.setEmailPreferences(actor, form), "Email settings saved");
}
