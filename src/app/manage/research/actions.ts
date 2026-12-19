"use server";
import { requireActor } from "@/platform/auth/actor";
import { runAction } from "@/platform/action";
import { formToObject } from "@/platform/lib/zod";
import * as research from "@/modules/research/service";

export async function createResearchAction(form: FormData) {
  const actor = await requireActor();
  return runAction(() => research.createResearch(actor, formToObject(form)).then((p) => ({ id: p.id })), "Research created");
}

export async function addEntryAction(projectId: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => research.addEntry(actor, projectId, formToObject(form)), "Posted");
}

export async function updateEntryAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => research.updateEntry(actor, id, formToObject(form)), "Post saved");
}

export async function removeEntryAction(id: string) {
  const actor = await requireActor();
  return runAction(() => research.removeEntry(actor, id), "Post removed");
}

export async function setEntrySizeAction(id: string, points: number) {
  const actor = await requireActor();
  return runAction(() => research.setEntrySize(actor, id, points), "Size changed");
}

export async function addCommentAction(entryId: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => research.addComment(actor, entryId, formToObject(form)));
}

export async function removeCommentAction(id: string) {
  const actor = await requireActor();
  return runAction(() => research.removeComment(actor, id), "Comment removed");
}

export async function finishResearchAction(projectId: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => research.finishResearch(actor, projectId, formToObject(form)), "Research finished");
}

export async function reopenResearchAction(projectId: string) {
  const actor = await requireActor();
  return runAction(() => research.reopenResearch(actor, projectId), "Research reopened");
}

export async function startExecutionAction(projectId: string) {
  const actor = await requireActor();
  return runAction(() => research.startExecution(actor, projectId), "Execution started");
}
