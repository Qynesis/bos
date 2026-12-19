import "server-only";
import { db, type Tx } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { audit } from "@/platform/audit";
import { dispatchSoon, emit } from "@/platform/events/outbox";
import { AppError, ForbiddenError, NotFoundError } from "@/platform/errors";
import { deleteObject, newKey, putObject, putObjectStream } from "@/platform/storage";
import { createProject } from "@/modules/projects/service";
import { inspectImage } from "@/modules/settings/image";
import { canContribute, canLeadResearch, canSeeResearch, isOpenResearch } from "./access";
import { commentInput, decisionLabel, ENTRY_SIZES, entryInput, entryKindLabel, entrySizeLabel, extensionOf, fileType, groupOfMime, MAX_UPLOAD, newResearchInput, outcomeInput } from "./schema";

const UPLOAD_PURPOSE = "research";

export async function createResearch(actor: Actor, raw: Record<string, unknown>) {
  const input = newResearchInput.parse(raw);
  return createProject(actor, {
    kind: "RESEARCH",
    status: "ACTIVE",
    name: input.name,
    summary: input.summary,
    code: input.code,
    startOn: input.startOn,
    internalDeliveryOn: input.internalDeliveryOn,
    driveUrl: input.driveUrl,
    managerEmployeeId: input.leadEmployeeId,
    memberEmployeeIds: input.memberIds,
  });
}

/** The project, when this person may see its research; otherwise it doesn't exist for them. */
async function projectFor(actor: Actor, projectId: string) {
  const p = await db.project.findUnique({ where: { id: projectId }, select: { id: true, code: true, name: true, kind: true, status: true } });
  if (!p || !canSeeResearch(actor, projectId)) throw new NotFoundError("Research");
  return p;
}

async function openProjectFor(actor: Actor, projectId: string) {
  const p = await projectFor(actor, projectId);
  if (!canContribute(actor, projectId)) throw new ForbiddenError("Only members of this research can add to it. Ask its lead to add you.");
  if (!isOpenResearch(p)) throw new AppError("This research is finished, so it can't be changed. A lead can reopen it.", "CONFLICT");
  return p;
}

// ───────── files ─────────

/** Throws unless this person may upload here now (checked before the body is read). */
export async function assertCanUpload(actor: Actor, projectId: string) {
  await openProjectFor(actor, projectId);
}

/**
 * Stores one file straight from the request. It belongs to nobody's post yet: the post that lists its id takes it, and
 * uploads that are never used are removed after a day.
 */
export async function storeResearchFile(actor: Actor, projectId: string, rawName: string, body: ReadableStream<Uint8Array>) {
  const p = await openProjectFor(actor, projectId);
  // Control characters and slashes have no place in a file name.
  const name = rawName.replace(/[\u0000-\u001f\u007f/\\]/g, " ").trim().slice(-200) || "file";
  const type = fileType(name);
  if (!type) throw new AppError(`Files ending in “.${extensionOf(name) || "?"}” can't be added. Use PDF, Word, Excel, PowerPoint, CSV, text, zip, pictures or MP4, MOV and WebM video.`);
  const max = MAX_UPLOAD[type.group];
  const key = newKey(`research/${p.id}`, name);
  let size: number;
  let mime = type.mime;
  if (type.group === "image") {
    // Read whole (10 MB at most) so a file that isn't really a picture is refused and never breaks the report.
    const bytes = await readAll(body, max);
    mime = inspectImage(bytes, max).mime;
    await putObject(key, bytes, mime);
    size = bytes.byteLength;
  } else size = await putObjectStream(key, body, mime, max);
  const f = await db.storedFile.create({ data: { key, name, mime, size, purpose: UPLOAD_PURPOSE, projectId: p.id, uploadedById: actor.userId }, select: { id: true, name: true, mime: true, size: true } });
  return f;
}

async function readAll(body: ReadableStream<Uint8Array>, max: number): Promise<Buffer> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      throw new AppError(`The picture is larger than ${max / 1024 / 1024} MB.`);
    }
    chunks.push(value);
  }
}

/** Research uploads that belong to no post: left over from a cancelled form, or taken out of a post. */
export async function removeUnusedUploads(before: Date): Promise<number> {
  const old = await db.storedFile.findMany({ where: { purpose: UPLOAD_PURPOSE, researchEntryId: null, createdAt: { lt: before } }, select: { id: true, key: true }, take: 200 });
  let removed = 0;
  for (const f of old) {
    // Claim the row first: a post that takes the file in the same moment keeps it.
    const { count } = await db.storedFile.deleteMany({ where: { id: f.id, researchEntryId: null } });
    if (!count) continue;
    removed++;
    await deleteObject(f.key).catch((e) => console.warn("[research] unused upload not removed from storage", f.key, e instanceof Error ? e.message : e));
  }
  return removed;
}

/** Gives a post exactly these files. Only its own files, or this person's unused uploads to the same project, can be listed. */
async function setFiles(tx: Tx, actor: Actor, entry: { id: string; projectId: string; kind: string }, fileIds: string[]) {
  const files = fileIds.length
    ? await tx.storedFile.findMany({ where: { id: { in: fileIds }, purpose: UPLOAD_PURPOSE, projectId: entry.projectId, OR: [{ researchEntryId: entry.id }, { researchEntryId: null, uploadedById: actor.userId }] }, select: { id: true, mime: true } })
    : [];
  if (files.length !== fileIds.length) throw new AppError("A file is no longer available. Remove it and upload it again.", "INVALID", { fileIds: "Upload the file again." });
  const only = entry.kind === "PICTURE" ? "image" : entry.kind === "VIDEO" ? "video" : null;
  if (only && files.some((f) => groupOfMime(f.mime) !== only))
    throw new AppError(only === "image" ? "Only pictures go here." : "Only videos go here.", "INVALID", { fileIds: only === "image" ? "Add PNG or JPG pictures, or choose “Document”." : "Add MP4, MOV or WebM videos, or choose “Document”." });
  await tx.storedFile.updateMany({ where: { researchEntryId: entry.id, id: { notIn: fileIds } }, data: { researchEntryId: null } });
  // One by one, so a file another post took in the meantime is noticed. Files are listed by date, so they get one in the
  // order the person chose them (parallel uploads finish in any order).
  const now = Date.now();
  for (const [i, id] of fileIds.entries()) {
    const { count } = await tx.storedFile.updateMany({ where: { id, OR: [{ researchEntryId: null }, { researchEntryId: entry.id }] }, data: { researchEntryId: entry.id, createdAt: new Date(now + i) } });
    if (!count) throw new AppError("A file is no longer available. Upload it again.", "INVALID", { fileIds: "Upload the file again." });
  }
}

// ───────── posts ─────────

export async function addEntry(actor: Actor, projectId: string, raw: Record<string, unknown>): Promise<{ id: string }> {
  const p = await openProjectFor(actor, projectId);
  const { fileIds, ...input } = entryInput.parse(raw);
  const entry = await db.$transaction(async (tx) => {
    const e = await tx.researchEntry.create({
      data: { projectId, authorId: actor.userId, kind: input.kind, title: input.title, body: input.body ?? null, formulas: input.formulas ?? null, url: input.url ?? null, points: input.points },
    });
    await setFiles(tx, actor, e, fileIds);
    await audit(tx, actor.userId, { action: "research.add", entity: "research_entry", entityId: e.id, summary: `${p.code}: added ${entryKindLabel[e.kind].toLowerCase()} “${e.title}”` });
    await emit(tx, "research.posted", { entryId: e.id });
    return e;
  });
  dispatchSoon();
  return { id: entry.id };
}

async function entryFor(actor: Actor, id: string) {
  const e = await db.researchEntry.findUnique({ where: { id } });
  if (!e || e.deletedAt || !canSeeResearch(actor, e.projectId)) throw new NotFoundError("Post");
  return e;
}

export async function updateEntry(actor: Actor, id: string, raw: Record<string, unknown>) {
  const before = await entryFor(actor, id);
  const p = await openProjectFor(actor, before.projectId);
  if (before.authorId !== actor.userId) throw new ForbiddenError("Only the person who posted this can edit it.");
  const { fileIds, ...input } = entryInput.parse(raw);
  await db.$transaction(async (tx) => {
    const e = await tx.researchEntry.update({
      where: { id },
      data: { kind: input.kind, title: input.title, body: input.body ?? null, formulas: input.formulas ?? null, url: input.url ?? null, points: input.points, editedAt: new Date() },
    });
    await setFiles(tx, actor, e, fileIds);
    await audit(tx, actor.userId, {
      action: "research.edit",
      entity: "research_entry",
      entityId: id,
      summary: `${p.code}: edited “${e.title}”${before.points !== e.points ? ` (size ${entrySizeLabel(before.points)} → ${entrySizeLabel(e.points)})` : ""}`,
    });
  });
}

/** A lead can correct how much work a post was, since the contribution percentages are counted from it. */
export async function setEntrySize(actor: Actor, id: string, points: number) {
  const before = await entryFor(actor, id);
  const p = await openProjectFor(actor, before.projectId);
  if (!canLeadResearch(actor, before.projectId)) throw new ForbiddenError("Only a lead can change the size of someone's work.");
  if (!ENTRY_SIZES.some((s) => s.points === points)) throw new AppError("Choose small, medium or large.");
  if (before.points === points) return;
  await db.$transaction(async (tx) => {
    await tx.researchEntry.update({ where: { id }, data: { points } });
    await audit(tx, actor.userId, { action: "research.size", entity: "research_entry", entityId: id, summary: `${p.code}: “${before.title}” counts as ${entrySizeLabel(points).toLowerCase()} (was ${entrySizeLabel(before.points).toLowerCase()})` });
  });
}

export async function removeEntry(actor: Actor, id: string) {
  const e = await entryFor(actor, id);
  const p = await openProjectFor(actor, e.projectId);
  if (e.authorId !== actor.userId && !canLeadResearch(actor, e.projectId)) throw new ForbiddenError("Only the person who posted this, or a lead, can remove it.");
  await db.$transaction(async (tx) => {
    await tx.researchEntry.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(tx, actor.userId, { action: "research.remove", entity: "research_entry", entityId: id, summary: `${p.code}: removed “${e.title}”` });
  });
}

// ───────── discussion ─────────

export async function addComment(actor: Actor, entryId: string, raw: Record<string, unknown>) {
  const e = await entryFor(actor, entryId);
  await openProjectFor(actor, e.projectId);
  const input = commentInput.parse(raw);
  let parentId: string | null = null;
  if (input.parentId) {
    const parent = await db.researchComment.findFirst({ where: { id: input.parentId, entryId, deletedAt: null }, select: { id: true, parentId: true } });
    if (!parent) throw new AppError("That comment was removed.", "CONFLICT");
    // One level of replies: answering a reply continues the same thread.
    parentId = parent.parentId ?? parent.id;
  }
  await db.$transaction(async (tx) => {
    const c = await tx.researchComment.create({ data: { entryId, parentId, authorId: actor.userId, body: input.body } });
    await emit(tx, "research.commented", { commentId: c.id });
  });
  dispatchSoon();
}

export async function removeComment(actor: Actor, id: string) {
  const c = await db.researchComment.findUnique({ where: { id }, include: { entry: { select: { projectId: true, title: true } } } });
  if (!c || c.deletedAt) throw new NotFoundError("Comment");
  const p = await openProjectFor(actor, c.entry.projectId);
  if (c.authorId !== actor.userId && !canLeadResearch(actor, c.entry.projectId)) throw new ForbiddenError("Only the person who wrote this, or a lead, can remove it.");
  await db.$transaction(async (tx) => {
    await tx.researchComment.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(tx, actor.userId, { action: "research.comment.remove", entity: "research_comment", entityId: id, summary: `${p.code}: removed a comment on “${c.entry.title}”` });
  });
}

// ───────── finishing ─────────

/** Closes the research with a decision. From here the findings are a record, and the report is final. */
export async function finishResearch(actor: Actor, projectId: string, raw: Record<string, unknown>) {
  const p = await projectFor(actor, projectId);
  if (!canLeadResearch(actor, projectId)) throw new ForbiddenError("Only a lead can finish the research.");
  if (!isOpenResearch(p)) throw new AppError("This research is already finished.", "CONFLICT");
  const input = outcomeInput.parse(raw);
  const data = { decision: input.decision, conclusion: input.conclusion, nextSteps: input.nextSteps ?? null, finishedAt: new Date(), finishedById: actor.userId };
  await db.$transaction(async (tx) => {
    await tx.researchOutcome.upsert({ where: { projectId }, create: { projectId, ...data }, update: data });
    await tx.project.update({ where: { id: projectId }, data: { status: "DELIVERED" } });
    await audit(tx, actor.userId, { action: "research.finish", entity: "project", entityId: projectId, summary: `${p.code}: research finished (${decisionLabel[input.decision]})` });
    await emit(tx, "research.finished", { projectId, byUserId: actor.userId });
  });
  dispatchSoon();
}

/** Opens finished research again. The conclusion stays as the starting text for the next time. */
export async function reopenResearch(actor: Actor, projectId: string) {
  const p = await projectFor(actor, projectId);
  if (!canLeadResearch(actor, projectId)) throw new ForbiddenError("Only a lead can reopen the research.");
  if (p.kind !== "RESEARCH" || isOpenResearch(p)) throw new AppError("This research is already open.", "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.project.update({ where: { id: projectId }, data: { status: "ACTIVE" } });
    await audit(tx, actor.userId, { action: "research.reopen", entity: "project", entityId: projectId, summary: `${p.code}: research reopened` });
  });
}

/** Moves finished research on to being built: the same project continues as an in-house product, findings included. */
export async function startExecution(actor: Actor, projectId: string) {
  const p = await projectFor(actor, projectId);
  if (!canLeadResearch(actor, projectId)) throw new ForbiddenError("Only a lead can start the execution.");
  const outcome = await db.researchOutcome.findUnique({ where: { projectId }, select: { decision: true } });
  if (p.kind !== "RESEARCH" || p.status !== "DELIVERED" || outcome?.decision !== "GO") throw new AppError("Finish the research with “Go ahead” first.", "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.project.update({ where: { id: projectId }, data: { kind: "INTERNAL", status: "ACTIVE" } });
    await audit(tx, actor.userId, { action: "research.execute", entity: "project", entityId: projectId, summary: `${p.code}: execution started, now an in-house product` });
  });
}
