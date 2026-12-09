"use server";
import { redirect } from "next/navigation";
import { requireActor } from "@/platform/auth/actor";
import { runAction } from "@/platform/action";
import { formToObject } from "@/platform/lib/zod";
import { AppError } from "@/platform/errors";
import * as S from "@/modules/settings/service";
import * as SYS from "@/modules/system/service";

async function fileBytes(form: FormData): Promise<Uint8Array> {
  const f = form.get("file");
  if (!(f instanceof File) || !f.size) throw new AppError("Choose an image first.");
  return new Uint8Array(await f.arrayBuffer());
}

// Company
export async function updateCompanyAction(form: FormData) {
  const actor = await requireActor();
  return runAction(() => S.updateCompany(actor, formToObject(form)), "Company profile saved");
}

export async function setLogoAction(assetId: string | null) {
  const actor = await requireActor();
  return runAction(() => S.setCompanyLogo(actor, assetId), assetId ? "Logo changed" : "Logo removed");
}

// Brand images
export async function uploadAssetAction(form: FormData) {
  const actor = await requireActor();
  return runAction(
    async () => S.uploadAsset(actor, { kind: String(form.get("kind") ?? ""), name: String(form.get("name") ?? ""), bytes: await fileBytes(form), useAsLogo: form.get("useAsLogo") === "on" }),
    "Image uploaded",
  );
}

export async function renameAssetAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => S.renameAsset(actor, id, formToObject(form)), "Name saved");
}

export async function setAssetArchivedAction(id: string, archived: boolean) {
  const actor = await requireActor();
  return runAction(() => S.setAssetArchived(actor, id, archived), archived ? "Image archived" : "Image restored");
}

// Signatures
export async function createSignatoryAction(form: FormData) {
  const actor = await requireActor();
  return runAction(() => S.createSignatory(actor, formToObject(form)), "Signatory added");
}

export async function updateSignatoryAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => S.updateSignatory(actor, id, formToObject(form)), "Signatory saved");
}

export async function setSignatoryActiveAction(id: string, active: boolean) {
  const actor = await requireActor();
  return runAction(() => S.setSignatoryActive(actor, id, active), active ? "Signing turned on" : "Signing turned off");
}

export async function setSignatureImageAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(async () => S.setSignatureImage(actor, id, await fileBytes(form)), "Signature saved");
}

export async function removeSignatureImageAction(id: string) {
  const actor = await requireActor();
  return runAction(() => S.setSignatureImage(actor, id, null), "Signature image removed");
}

export async function setOwnSignatureAction(form: FormData) {
  const actor = await requireActor();
  return runAction(async () => S.setOwnSignature(actor, await fileBytes(form)), "Your signature is saved");
}

export async function uploadClientSignatureAction(documentId: string, form: FormData) {
  const actor = await requireActor();
  return runAction(async () => S.uploadClientSignature(actor, documentId, await fileBytes(form)), "Signature added");
}

// Numbering
export async function updateSequenceAction(key: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => S.updateSequence(actor, key, formToObject(form)), "Numbering saved");
}

// Templates
export async function renameTemplateAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => S.renameTemplate(actor, id, formToObject(form)), "Template renamed");
}

export async function makeDefaultTemplateAction(id: string) {
  const actor = await requireActor();
  return runAction(() => S.makeDefaultTemplate(actor, id), "Default template changed");
}

export async function duplicateTemplateAction(id: string) {
  const actor = await requireActor();
  return runAction(() => S.duplicateTemplate(actor, id), "Template copied");
}

export async function setTemplateArchivedAction(id: string, archived: boolean) {
  const actor = await requireActor();
  return runAction(() => S.setTemplateArchived(actor, id, archived), archived ? "Template archived" : "Template restored");
}

export async function saveAsTemplateAction(documentId: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => S.saveDocumentAsTemplate(actor, documentId, formToObject(form)), "Template saved");
}

/** Opens the template's layout in the studio as a scratch draft. */
export async function editTemplateAction(templateId: string) {
  const actor = await requireActor();
  const res = await runAction(() => S.startTemplateEdit(actor, templateId));
  if (!res.ok) return res;
  redirect(`/manage/documents/${res.data.id}?template=${templateId}`);
}

export async function finishTemplateEditAction(documentId: string, templateId: string) {
  const actor = await requireActor();
  const res = await runAction(() => S.finishTemplateEdit(actor, documentId, templateId));
  if (!res.ok) return res;
  redirect(`/manage/settings/templates?saved=${templateId}`);
}

// System
export async function sendTestEmailAction() {
  const actor = await requireActor();
  return runAction(async () => {
    const to = await SYS.sendTestEmail(actor);
    return to;
  }, "Test email sent. Check your inbox.");
}

export async function retryParkedAction(id: string | null) {
  const actor = await requireActor();
  return runAction(() => SYS.retryParked(actor, id), "Put back in line");
}
