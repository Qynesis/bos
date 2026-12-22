import "server-only";
import { randomUUID } from "node:crypto";
import { db, type Tx } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { audit, diff } from "@/platform/audit";
import { AppError, ForbiddenError, NotFoundError } from "@/platform/errors";
import { putObject } from "@/platform/storage";
import { todayISO } from "@/platform/lib/dates";
import { DEFAULT_SEQUENCES, type SequenceKey } from "@/platform/numbering";
import type { Prisma, AssetKind } from "@/generated/prisma/client";
import { parseModel, type DocumentModel } from "@/modules/documents/model";
import { canSeeDocument, CLIENT_SIGNATURE_PREFIX, createDocument, createPermission, deleteDraft, KIND_LABEL } from "@/modules/documents/service";
import { canEditDocument } from "@/modules/documents/access";
import { companyInput, newSignatoryInput, previewNumber, saveAsTemplateInput, sequenceInput, signatoryInput, templateNameInput, assetNameInput, assetKinds } from "./schema";
import { inspectImage } from "./image";

// ───────── company profile ─────────

export async function updateCompany(actor: Actor, raw: Record<string, unknown>) {
  actor.require("settings.manage");
  const input = companyInput.parse(raw);
  const before = await db.companySettings.findUnique({ where: { id: 1 } });
  if (!before) throw new AppError("Company settings are missing. Run the seed.", "CONFLICT");
  const data = {
    name: input.name,
    legalName: input.legalName ?? null,
    tagline: input.tagline ?? null,
    email: input.email ?? null,
    phone: input.phone ?? null,
    website: input.website ?? null,
    address: input.address ?? null,
    defaultCurrency: input.defaultCurrency,
  };
  const changes = diff(before, data);
  if (!Object.keys(changes as object).length) return;
  await db.$transaction(async (tx) => {
    await tx.companySettings.update({ where: { id: 1 }, data });
    await audit(tx, actor.userId, { action: "settings.company.update", entity: "company_settings", entityId: "1", summary: "Updated the company profile", data: changes });
  });
}

export async function setCompanyLogo(actor: Actor, assetId: string | null) {
  actor.require("settings.manage");
  if (assetId) {
    const a = await db.brandAsset.findUnique({ where: { id: assetId } });
    if (!a || a.archived) throw new NotFoundError("Logo");
    if (a.kind !== "LOGO") throw new AppError("Pick an image uploaded as a logo.");
  }
  await db.$transaction(async (tx) => {
    await tx.companySettings.update({ where: { id: 1 }, data: { logoAssetId: assetId } });
    await audit(tx, actor.userId, { action: "settings.logo.set", entity: "company_settings", entityId: "1", summary: assetId ? "Changed the company logo" : "Removed the company logo", data: { assetId } });
  });
}

// ───────── brand images ─────────

function requireAssetPermission(actor: Actor, kind: AssetKind) {
  if (kind === "LOGO" && (actor.can("settings.manage") || actor.can("documents.template.manage"))) return;
  actor.require("documents.template.manage");
}

async function storeAsset(tx: Tx, actor: Actor, kind: AssetKind, name: string, bytes: Uint8Array, opts: { prefix?: string; archived?: boolean } = {}) {
  const info = inspectImage(bytes);
  const ext = info.mime === "image/png" ? "png" : "jpg";
  const prefix = opts.prefix ?? `brand/${kind.toLowerCase()}/`;
  const key = `${prefix}${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${ext}`;
  const asset = await tx.brandAsset.create({ data: { kind, name, key, mime: info.mime, width: info.width, height: info.height, archived: opts.archived ?? false, createdById: actor.userId } });
  await audit(tx, actor.userId, { action: "asset.upload", entity: "brand_asset", entityId: asset.id, summary: `Uploaded ${kind.toLowerCase()} “${name}”`, data: { mime: info.mime, width: info.width, height: info.height, bytes: bytes.length } });
  // Upload last: if storage fails the transaction rolls back and no row points at a missing object.
  await putObject(key, bytes, info.mime);
  return asset;
}

export async function uploadAsset(actor: Actor, input: { kind: string; name: string; bytes: Uint8Array; useAsLogo?: boolean }) {
  const kind = (assetKinds as readonly string[]).includes(input.kind) ? (input.kind as AssetKind) : null;
  if (!kind || kind === "SIGNATURE") throw new AppError("Choose what the image is for.");
  requireAssetPermission(actor, kind);
  const { name } = assetNameInput.parse({ name: input.name });
  if (input.useAsLogo) actor.require("settings.manage");
  return db.$transaction(
    async (tx) => {
      const asset = await storeAsset(tx, actor, kind, name, input.bytes);
      if (input.useAsLogo && kind === "LOGO") {
        await tx.companySettings.update({ where: { id: 1 }, data: { logoAssetId: asset.id } });
        await audit(tx, actor.userId, { action: "settings.logo.set", entity: "company_settings", entityId: "1", summary: "Changed the company logo", data: { assetId: asset.id } });
      }
      return { id: asset.id };
    },
    { timeout: 20_000 },
  );
}

export async function renameAsset(actor: Actor, id: string, raw: Record<string, unknown>) {
  const a = await db.brandAsset.findUnique({ where: { id } });
  if (!a || a.kind === "SIGNATURE") throw new NotFoundError("Image");
  requireAssetPermission(actor, a.kind);
  const { name } = assetNameInput.parse(raw);
  await db.$transaction(async (tx) => {
    await tx.brandAsset.update({ where: { id }, data: { name } });
    await audit(tx, actor.userId, { action: "asset.rename", entity: "brand_asset", entityId: id, summary: `Renamed “${a.name}” to “${name}”` });
  });
}

/** Images are never deleted (issued documents may embed them); archiving hides them from pickers. */
export async function setAssetArchived(actor: Actor, id: string, archived: boolean) {
  const a = await db.brandAsset.findUnique({ where: { id } });
  if (!a || a.kind === "SIGNATURE") throw new NotFoundError("Image");
  requireAssetPermission(actor, a.kind);
  if (archived) {
    const c = await db.companySettings.findUnique({ where: { id: 1 }, select: { logoAssetId: true } });
    if (c?.logoAssetId === id) throw new AppError("This is the company logo. Choose another logo first.", "CONFLICT");
  }
  await db.$transaction(async (tx) => {
    await tx.brandAsset.update({ where: { id }, data: { archived } });
    await audit(tx, actor.userId, { action: archived ? "asset.archive" : "asset.restore", entity: "brand_asset", entityId: id, summary: `${archived ? "Archived" : "Restored"} “${a.name}”` });
  });
}

// ───────── signatures ─────────

export async function createSignatory(actor: Actor, raw: Record<string, unknown>) {
  actor.require("documents.template.manage");
  const input = newSignatoryInput.parse(raw);
  const emp = await db.employee.findUnique({ where: { id: input.employeeId }, select: { id: true, fullName: true, status: true, signatory: { select: { id: true } } } });
  if (!emp) throw new NotFoundError("Person");
  if (emp.signatory) throw new AppError(`${emp.fullName} can already sign. Edit their entry instead.`, "CONFLICT", { employeeId: "Already a signatory." });
  if (emp.status === "EXITED") throw new AppError(`${emp.fullName} has left the company.`, "CONFLICT", { employeeId: "This person has left." });
  return db.$transaction(async (tx) => {
    const s = await tx.signatory.create({ data: { employeeId: emp.id, displayName: input.displayName, title: input.title } });
    await audit(tx, actor.userId, { action: "signatory.create", entity: "signatory", entityId: s.id, summary: `Added ${input.displayName} (${input.title}) as a signatory` });
    return { id: s.id };
  });
}

export async function updateSignatory(actor: Actor, id: string, raw: Record<string, unknown>) {
  actor.require("documents.template.manage");
  const s = await db.signatory.findUnique({ where: { id } });
  if (!s) throw new NotFoundError("Signatory");
  const input = signatoryInput.parse(raw);
  await db.$transaction(async (tx) => {
    await tx.signatory.update({ where: { id }, data: input });
    await audit(tx, actor.userId, { action: "signatory.update", entity: "signatory", entityId: id, summary: `Updated signatory ${input.displayName}`, data: diff(s, input) });
  });
}

export async function setSignatoryActive(actor: Actor, id: string, active: boolean) {
  actor.require("documents.template.manage");
  const s = await db.signatory.findUnique({ where: { id }, include: { employee: { select: { status: true } } } });
  if (!s) throw new NotFoundError("Signatory");
  if (active && s.employee.status === "EXITED") throw new AppError(`${s.displayName} has left the company and can't sign.`, "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.signatory.update({ where: { id }, data: { active } });
    await audit(tx, actor.userId, { action: active ? "signatory.enable" : "signatory.disable", entity: "signatory", entityId: id, summary: `${active ? "Allowed" : "Stopped"} ${s.displayName} ${active ? "to sign" : "signing"} documents` });
  });
}

/** Stores a new signature image. The old image stays (archived) so earlier documents keep rendering as issued. */
export async function setSignatureImage(actor: Actor, id: string, bytes: Uint8Array | null) {
  actor.require("documents.template.manage");
  const s = await db.signatory.findUnique({ where: { id } });
  if (!s) throw new NotFoundError("Signatory");
  await db.$transaction(
    async (tx) => {
      let assetId: string | null = null;
      if (bytes) {
        const info = inspectImage(bytes);
        if (info.mime !== "image/png") throw new AppError("Signatures must be PNG so the background can stay transparent.");
        assetId = (await storeAsset(tx, actor, "SIGNATURE", `Signature: ${s.displayName}`, bytes)).id;
      }
      if (s.signatureAssetId) await tx.brandAsset.update({ where: { id: s.signatureAssetId }, data: { archived: true } });
      await tx.signatory.update({ where: { id }, data: { signatureAssetId: assetId } });
      await audit(tx, actor.userId, { action: bytes ? "signatory.image.set" : "signatory.image.remove", entity: "signatory", entityId: id, summary: `${bytes ? (s.signatureAssetId ? "Replaced" : "Added") : "Removed"} ${s.displayName}'s signature image` });
    },
    { timeout: 20_000 },
  );
}

/**
 * Anyone allowed to sign with their own signature can store it themselves (from the studio or their account):
 * it makes them a signatory if they aren't one yet.
 */
export async function setOwnSignature(actor: Actor, bytes: Uint8Array) {
  actor.require("documents.signature.use_own");
  if (!actor.employeeId) throw new AppError("Only staff with an employee record can sign documents.", "CONFLICT");
  const emp = await db.employee.findUnique({ where: { id: actor.employeeId }, select: { id: true, fullName: true, designation: { select: { name: true } }, signatory: true } });
  if (!emp) throw new NotFoundError("Employee");
  const info = inspectImage(bytes);
  if (info.mime !== "image/png") throw new AppError("Signatures must be PNG so the background can stay transparent.");
  return db.$transaction(
    async (tx) => {
      let s = emp.signatory;
      if (!s) {
        s = await tx.signatory.create({ data: { employeeId: emp.id, displayName: emp.fullName, title: emp.designation?.name ?? "" } });
        await audit(tx, actor.userId, { action: "signatory.create", entity: "signatory", entityId: s.id, summary: `${emp.fullName} added their own signature` });
      } else if (!s.active) throw new AppError("Your signature is turned off. Ask an admin to turn it on in Settings.", "CONFLICT");
      const asset = await storeAsset(tx, actor, "SIGNATURE", `Signature: ${s.displayName}`, bytes);
      if (s.signatureAssetId) await tx.brandAsset.update({ where: { id: s.signatureAssetId }, data: { archived: true } });
      await tx.signatory.update({ where: { id: s.id }, data: { signatureAssetId: asset.id } });
      await audit(tx, actor.userId, { action: "signatory.image.set", entity: "signatory", entityId: s.id, summary: `${s.displayName} ${s.signatureAssetId ? "replaced" : "added"} their signature image` });
      return { signatoryId: s.id };
    },
    { timeout: 20_000 },
  );
}

/** A signature the client gave us (scan or photo), placed on one document. Anyone who may edit the document. */
export async function uploadClientSignature(actor: Actor, documentId: string, bytes: Uint8Array) {
  const doc = await db.document.findUnique({ where: { id: documentId }, select: { id: true, kind: true, projectId: true, createdById: true, title: true, status: true } });
  if (!doc || !canSeeDocument(actor, doc)) throw new NotFoundError("Document");
  if (!canEditDocument(actor, doc)) actor.require(createPermission(doc.kind), doc.projectId);
  if (doc.status === "VOID") throw new AppError("This document is void.", "CONFLICT");
  return db.$transaction(
    async (tx) => {
      // Archived from the start: client signatures belong to one document and never show in image pickers.
      const asset = await storeAsset(tx, actor, "SIGNATURE", `Client signature: ${doc.title}`.slice(0, 120), bytes, { prefix: CLIENT_SIGNATURE_PREFIX, archived: true });
      return { assetId: asset.id };
    },
    { timeout: 20_000 },
  );
}

// ───────── numbering ─────────

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Pattern that matches numbers written in `format` (any year), capturing the running number. */
function formatPattern(format: string) {
  const parts = format.split(/(\{YYYY\}|\{N\})/).filter(Boolean);
  return new RegExp(`^${parts.map((p) => (p === "{YYYY}" ? "\\d{4}" : p === "{N}" ? "(\\d+)" : escapeRe(p))).join("")}$`);
}

async function existingNumbers(tx: Tx, key: SequenceKey, prefix: string): Promise<string[]> {
  const starts = prefix ? { startsWith: prefix } : undefined;
  switch (key) {
    case "QUOTATION":
    case "INVOICE":
    case "RECEIPT":
      return (await tx.document.findMany({ where: { number: starts ?? { not: null } }, select: { number: true } })).map((r) => r.number!);
    case "PROJECT":
      return (await tx.project.findMany({ where: starts ? { code: starts } : {}, select: { code: true } })).map((r) => r.code);
    case "CLIENT":
      return (await tx.client.findMany({ where: starts ? { code: starts } : {}, select: { code: true } })).map((r) => r.code);
    case "EMPLOYEE":
      return (await tx.employee.findMany({ where: starts ? { code: starts } : {}, select: { code: true } })).map((r) => r.code);
  }
}

/** Highest running number already used in this format, so the counter never hands out a number twice. */
export async function highestUsed(tx: Tx, key: SequenceKey, format: string): Promise<{ value: number; number: string } | null> {
  const prefix = format.split(/\{YYYY\}|\{N\}/)[0];
  const re = formatPattern(format);
  let best: { value: number; number: string } | null = null;
  for (const n of await existingNumbers(tx, key, prefix)) {
    const m = re.exec(n);
    if (!m) continue;
    const v = Number(m[1]);
    if (!best || v > best.value) best = { value: v, number: n };
  }
  return best;
}

export async function updateSequence(actor: Actor, key: string, raw: Record<string, unknown>) {
  actor.require("settings.manage");
  const def = DEFAULT_SEQUENCES.find((s) => s.key === key);
  if (!def) throw new NotFoundError("Numbering");
  const input = sequenceInput.parse(raw);
  await db.$transaction(async (tx) => {
    // Lock the counter so nobody takes a number while it changes.
    const rows = await tx.$queryRaw<{ format: string; padding: number; next_value: number }[]>`SELECT format, padding, next_value FROM sequences WHERE key = ${def.key} FOR UPDATE`;
    const cur = rows[0];
    if (!cur) throw new AppError(`Numbering for ${def.label.toLowerCase()} is not set up. Run the seed.`, "CONFLICT");
    const used = await highestUsed(tx, def.key, input.format);
    if (used && input.nextValue <= used.value) {
      throw new AppError(`${used.number} is already used.`, "CONFLICT", {
        nextValue: `${used.number} is already used. Start at ${used.value + 1} or higher so numbers never repeat.`,
      });
    }
    const before = { format: cur.format, padding: cur.padding, nextValue: Number(cur.next_value) };
    const changes = diff(before, input);
    if (!Object.keys(changes as object).length) return;
    await tx.sequence.update({ where: { key: def.key }, data: input });
    await audit(tx, actor.userId, {
      action: "settings.numbering.update",
      entity: "sequence",
      entityId: def.key,
      summary: `Changed ${def.label.toLowerCase()} numbering: next is ${previewNumber(input.format, input.nextValue, input.padding)}`,
      data: changes,
    });
  });
}

// ───────── document templates ─────────

async function getTemplate(id: string) {
  const t = await db.docTemplate.findUnique({ where: { id } });
  if (!t) throw new NotFoundError("Template");
  return t;
}

export async function renameTemplate(actor: Actor, id: string, raw: Record<string, unknown>) {
  actor.require("documents.template.manage");
  const t = await getTemplate(id);
  const { name } = templateNameInput.parse(raw);
  await db.$transaction(async (tx) => {
    await tx.docTemplate.update({ where: { id }, data: { name } });
    await audit(tx, actor.userId, { action: "template.rename", entity: "doc_template", entityId: id, summary: `Renamed template “${t.name}” to “${name}”` });
  });
}

export async function makeDefaultTemplate(actor: Actor, id: string) {
  actor.require("documents.template.manage");
  const t = await getTemplate(id);
  if (t.archived) throw new AppError("Restore the template before making it the default.", "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.docTemplate.updateMany({ where: { kind: t.kind, isDefault: true }, data: { isDefault: false } });
    await tx.docTemplate.update({ where: { id }, data: { isDefault: true } });
    await audit(tx, actor.userId, { action: "template.default", entity: "doc_template", entityId: id, summary: `New ${KIND_LABEL[t.kind].toLowerCase()}s now start from “${t.name}”` });
  });
}

export async function duplicateTemplate(actor: Actor, id: string) {
  actor.require("documents.template.manage");
  const t = await getTemplate(id);
  return db.$transaction(async (tx) => {
    const copy = await tx.docTemplate.create({ data: { kind: t.kind, name: `${t.name} (copy)`.slice(0, 120), model: t.model as Prisma.InputJsonValue, createdById: actor.userId } });
    await audit(tx, actor.userId, { action: "template.duplicate", entity: "doc_template", entityId: copy.id, summary: `Copied template “${t.name}”` });
    return { id: copy.id };
  });
}

export async function setTemplateArchived(actor: Actor, id: string, archived: boolean) {
  actor.require("documents.template.manage");
  const t = await getTemplate(id);
  if (archived && t.isDefault) throw new AppError(`This is the default ${KIND_LABEL[t.kind].toLowerCase()} template. Make another one the default first.`, "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.docTemplate.update({ where: { id }, data: { archived } });
    await audit(tx, actor.userId, { action: archived ? "template.archive" : "template.restore", entity: "doc_template", entityId: id, summary: `${archived ? "Archived" : "Restored"} template “${t.name}”` });
  });
}

/**
 * A document's layout without anything about one client: who it's for, dates and signature images are cleared
 * (a client's signature never becomes part of a template; company slots keep the chosen person).
 */
function asTemplateModel(m: DocumentModel): DocumentModel {
  return {
    ...m,
    clientName: "",
    projectName: "",
    date: todayISO(),
    dueDate: null,
    blocks: m.blocks.map((b) => (b.type === "signatures" ? { ...b, slots: b.slots.map((s) => ({ ...s, imageAssetId: null, date: "" })) } : b)),
  };
}

/** Saves a document's layout as a new template, or over an existing one of the same kind. */
export async function saveDocumentAsTemplate(actor: Actor, documentId: string, raw: Record<string, unknown>) {
  actor.require("documents.template.manage");
  const doc = await db.document.findUnique({ where: { id: documentId } });
  if (!doc || !canSeeDocument(actor, doc)) throw new NotFoundError("Document");
  const input = saveAsTemplateInput.parse(raw);
  const model = asTemplateModel(parseModel(doc.model)) as Prisma.InputJsonValue;
  return db.$transaction(async (tx) => {
    let id: string;
    let name: string;
    if (input.replaceId) {
      const t = await tx.docTemplate.findUnique({ where: { id: input.replaceId } });
      if (!t) throw new NotFoundError("Template");
      if (t.kind !== doc.kind) throw new AppError(`Pick a ${KIND_LABEL[doc.kind].toLowerCase()} template to replace.`, "INVALID", { replaceId: "Different kind of document." });
      name = input.name ?? t.name;
      await tx.docTemplate.update({ where: { id: t.id }, data: { model, name, archived: false } });
      id = t.id;
      await audit(tx, actor.userId, { action: "template.update", entity: "doc_template", entityId: id, summary: `Updated template “${name}” from ${doc.number ?? doc.title}` });
    } else {
      if (!input.name) throw new AppError("Name the template.", "INVALID", { name: "Template name is required." });
      name = input.name;
      const t = await tx.docTemplate.create({ data: { kind: doc.kind, name, model, createdById: actor.userId } });
      id = t.id;
      await audit(tx, actor.userId, { action: "template.create", entity: "doc_template", entityId: id, summary: `Saved ${doc.number ?? doc.title} as template “${name}”` });
    }
    if (input.makeDefault) {
      await tx.docTemplate.updateMany({ where: { kind: doc.kind, isDefault: true, id: { not: id } }, data: { isDefault: false } });
      await tx.docTemplate.update({ where: { id }, data: { isDefault: true } });
    }
    return { id, name };
  });
}

/**
 * Editing a template's layout happens in the studio: this starts a scratch draft from the template; the studio then
 * offers "Update template", which writes the layout back and deletes the draft.
 */
export async function startTemplateEdit(actor: Actor, templateId: string) {
  actor.require("documents.template.manage");
  const t = await getTemplate(templateId);
  if (t.archived) throw new AppError("Restore the template before editing it.", "CONFLICT");
  return createDocument(actor, { kind: t.kind, templateId: t.id, projectName: "" });
}

export async function finishTemplateEdit(actor: Actor, documentId: string, templateId: string) {
  const t = await getTemplate(templateId);
  const doc = await db.document.findUnique({ where: { id: documentId }, select: { number: true, kind: true } });
  if (!doc) throw new NotFoundError("Document");
  if (doc.number) throw new ForbiddenError("This document was issued, so it isn't a template draft any more.");
  await saveDocumentAsTemplate(actor, documentId, { replaceId: t.id, name: t.name });
  await deleteDraft(actor, documentId);
  return { id: t.id };
}
