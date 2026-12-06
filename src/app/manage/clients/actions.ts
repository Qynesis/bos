"use server";
import { requireActor } from "@/platform/auth/actor";
import { runAction } from "@/platform/action";
import { formToObject } from "@/platform/lib/zod";
import * as clients from "@/modules/clients/service";

export async function createClientAction(form: FormData) {
  const actor = await requireActor();
  return runAction(async () => {
    const c = await clients.createClient(actor, formToObject(form));
    return { id: c.id };
  }, "Client added");
}

export async function updateClientAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => clients.updateClient(actor, id, formToObject(form)).then(() => null), "Client updated");
}

export async function updateClientInternalAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => clients.updateClientInternal(actor, id, formToObject(form)), "Internal notes saved");
}

export async function addContactAction(clientId: string, form: FormData) {
  const actor = await requireActor();
  const raw = formToObject(form);
  return runAction(() => clients.addContact(actor, clientId, { ...raw, isPrimary: raw.isPrimary === "on" }), "Contact added");
}

export async function removeContactAction(contactId: string) {
  const actor = await requireActor();
  return runAction(() => clients.removeContact(actor, contactId), "Contact removed");
}

export async function createIntakeLinkAction(clientId: string | null, form: FormData) {
  const actor = await requireActor();
  const raw = formToObject(form);
  return runAction(() => clients.createIntakeLink(actor, { clientId, note: (raw.note as string) || undefined, days: Number(raw.days) || 7 }), "Link created");
}

export async function reviewIntakeAction(intakeId: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => clients.reviewIntake(actor, intakeId, formToObject(form)), "Review saved");
}

export async function addClientNoteAction(clientId: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => clients.addClientNote(actor, clientId, formToObject(form)), "Note added");
}
