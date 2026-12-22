import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { db, type Tx } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { audit } from "@/platform/audit";
import { dispatchSoon, emit } from "@/platform/events/outbox";
import { nextNumber } from "@/platform/numbering";
import { AppError, ForbiddenError, NotFoundError } from "@/platform/errors";
import { dateOnly, todayISO } from "@/platform/lib/dates";
import { appUrl, newToken } from "@/platform/lib/tokens";
import { getObjectBytes, putObject } from "@/platform/storage";
import { sendMail } from "@/platform/mail";
import { formatMoney, isCurrencyCode } from "@/platform/money";
import type { Prisma, DocumentKind } from "@/generated/prisma/client";
import { createClient } from "@/modules/clients/service";
import { appendLedgerEntry, categoryIdByKey, receivedFor } from "@/modules/finance/ledger";
import { documentModel, documentTotal, moneyBlock, newId, parseModel, pricingTotals, termAmount, type DocumentModel, type DocumentModelInput } from "./model";
import { contactLine } from "./templates";
import { fileName, type RenderContext } from "./resolve";
import { loadAssets } from "./assets";
import { renderPdf } from "./render/pdf";
import { renderDocx } from "./render/docx";
import { canEditDocument, canIssueDocument, canSeeDocument, createPermission } from "./access";

export { canSeeDocument, createPermission };

export const KIND_LABEL: Record<DocumentKind, string> = { QUOTATION: "Quotation", INVOICE: "Invoice", RECEIPT: "Money receipt" };
const lower = (k: DocumentKind) => KIND_LABEL[k].toLowerCase();

function requireEdit(actor: Actor, doc: { kind: DocumentKind; projectId: string | null; createdById: string }) {
  if (!canEditDocument(actor, doc)) actor.require(createPermission(doc.kind), doc.projectId);
}

// ───────── internal pricing layer ─────────

export const internalData = z.object({
  /** Cost per pricing line (minor units), keyed by pricing item id. */
  costs: z.record(z.string(), z.number().int().min(0).max(1e15)).default({}),
  notes: z.string().max(4000).default(""),
});
export type InternalData = z.infer<typeof internalData>;
export function parseInternal(raw: unknown): InternalData {
  const r = internalData.safeParse(raw ?? {});
  return r.success ? r.data : { costs: {}, notes: "" };
}

// ───────── create ─────────

async function companyHeader() {
  const c = await db.companySettings.findUnique({ where: { id: 1 } });
  if (!c) throw new AppError("Company settings are missing. Run the seed.", "CONFLICT");
  return c;
}

async function startingModel(kind: DocumentKind, templateId?: string | null): Promise<{ templateId: string | null; model: DocumentModel }> {
  const tpl = templateId
    ? await db.docTemplate.findFirst({ where: { id: templateId, kind, archived: false } })
    : await db.docTemplate.findFirst({ where: { kind, archived: false }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] });
  if (!tpl) throw new AppError(`There is no ${lower(kind)} template yet. Run the seed or add one in Settings.`, "CONFLICT");
  const company = await companyHeader();
  const m = parseModel(tpl.model);
  // Company details and the logo always come from Settings at creation time, so templates never go stale.
  m.header.companyName = company.name;
  m.header.lines = [contactLine(company)].filter(Boolean);
  if (company.logoAssetId) m.header.logo.assetId = company.logoAssetId;
  m.date = todayISO();
  m.currency = company.defaultCurrency || m.currency;
  return { templateId: tpl.id, model: m };
}

function scopeFromProject(p: { summary: string | null; requirements: { title: string }[] }): string | null {
  const lines: string[] = [];
  if (p.summary?.trim()) lines.push(p.summary.trim());
  if (p.requirements.length) {
    if (lines.length) lines.push("");
    for (const r of p.requirements) lines.push(`- ${r.title}`);
  }
  return lines.length ? lines.join("\n") : null;
}

export const newDocumentInput = z.object({
  kind: z.enum(["QUOTATION", "INVOICE", "RECEIPT"]),
  clientId: z.uuid().nullish(),
  projectId: z.uuid().nullish(),
  templateId: z.uuid().nullish(),
  newClient: z.object({ name: z.string().trim().min(1).max(160), kind: z.enum(["INDIVIDUAL", "ORGANIZATION"]), phone: z.string().trim().max(40).optional(), email: z.string().trim().max(200).optional() }).nullish(),
  projectName: z.string().trim().max(200).optional(),
});

const NO_CLIENT = "Quotations and invoices are for client projects. This is in-house work without a client.";

export async function createDocument(actor: Actor, raw: z.input<typeof newDocumentInput>): Promise<{ id: string }> {
  const input = newDocumentInput.parse(raw);
  const project = input.projectId
    ? await db.project.findUnique({ where: { id: input.projectId }, include: { requirements: { orderBy: { sortOrder: "asc" }, select: { title: true } } } })
    : null;
  if (input.projectId && !project) throw new NotFoundError("Project");
  // Without full invoice access, an invoice is only for a client typed in here: no existing client or project.
  const own = !actor.can(createPermission(input.kind), project?.id ?? null) && input.kind === "INVOICE" && actor.can("documents.invoice.create_own");
  if (own && (project || input.clientId)) throw new ForbiddenError("You can make invoices for new clients only. Ask a CEO to invoice an existing client or project.");
  if (own && !input.newClient) throw new AppError("Enter the client's name.", "INVALID", { newClientName: "Enter the client's name." });
  if (!own) actor.require(createPermission(input.kind), project?.id ?? null);
  if (project && project.kind !== "CLIENT") throw new AppError(NO_CLIENT, "CONFLICT");

  let clientId = project?.clientId ?? input.clientId ?? null;
  if (!clientId && input.newClient) {
    const c = await createClient(actor, { kind: input.newClient.kind, name: input.newClient.name, phone: input.newClient.phone || undefined, email: input.newClient.email || undefined }, { forOwnInvoice: own });
    clientId = c.id;
  }
  const client = clientId ? await db.client.findUnique({ where: { id: clientId }, select: { id: true, name: true } }) : null;
  if (clientId && !client) throw new NotFoundError("Client");

  const { templateId, model } = await startingModel(input.kind, input.templateId);
  model.clientName = client?.name ?? "";
  model.projectName = project?.name ?? input.projectName ?? "";
  if (project?.currency && isCurrencyCode(project.currency)) model.currency = project.currency;
  if (input.kind === "QUOTATION" && project) {
    const scope = scopeFromProject(project);
    const block = model.blocks.find((b) => b.type === "richText");
    if (scope && block && block.type === "richText") block.text = scope;
  }
  const title = [model.projectName || client?.name || "Untitled"].join("");

  const doc = await db.$transaction(async (tx) => {
    const d = await tx.document.create({
      data: {
        kind: input.kind,
        title,
        projectId: project?.id ?? null,
        clientId: client?.id ?? null,
        templateId,
        currency: model.currency,
        totalMinor: BigInt(documentTotal(model)),
        model: model as Prisma.InputJsonValue,
        createdById: actor.userId,
      },
    });
    await audit(tx, actor.userId, { action: "document.create", entity: "document", entityId: d.id, summary: `Started a ${lower(input.kind)} for ${title}` });
    return d;
  });
  return { id: doc.id };
}

export async function duplicateDocument(actor: Actor, id: string): Promise<{ id: string }> {
  const src = await db.document.findUnique({ where: { id } });
  if (!src) throw new NotFoundError("Document");
  requireEdit(actor, src);
  const m = parseModel(src.model);
  m.date = todayISO();
  const doc = await db.$transaction(async (tx) => {
    const d = await tx.document.create({
      data: {
        kind: src.kind,
        title: `${src.title} (copy)`.slice(0, 200),
        projectId: src.projectId,
        clientId: src.clientId,
        templateId: src.templateId,
        currency: m.currency,
        totalMinor: BigInt(documentTotal(m)),
        model: m as Prisma.InputJsonValue,
        internal: src.internal as Prisma.InputJsonValue,
        createdById: actor.userId,
      },
    });
    await audit(tx, actor.userId, { action: "document.duplicate", entity: "document", entityId: d.id, summary: `Copied ${src.number ?? src.title}` });
    return d;
  });
  return { id: doc.id };
}

// ───────── edit ─────────

/** Where client signatures (scans or photos the client gave us) are stored; never a staff signature. */
export const CLIENT_SIGNATURE_PREFIX = "brand/client-signature/";

/**
 * Signatures can't be smuggled in through autosave: every newly placed company signature needs the right to place
 * it (own or others'), company slots never carry a raw image, client slots only take client signature uploads, and
 * no image block or logo may point at a stored signature. Slots unchanged since the last save are left alone, so a
 * colleague can still edit a document someone else signed.
 */
async function checkSignaturesAndImages(actor: Actor, model: DocumentModel, previousRaw: unknown) {
  const prev = documentModel.safeParse(previousRaw);
  const before = new Map<string, { signatoryId: string | null; imageAssetId: string | null }>();
  if (prev.success) for (const b of prev.data.blocks) if (b.type === "signatures") for (const sl of b.slots) before.set(sl.id, sl);
  const assetIds = new Set<string>();
  if (model.header.logo.assetId) assetIds.add(model.header.logo.assetId);
  const clientImages = new Set<string>();
  for (const b of model.blocks) {
    if (b.type === "image" && b.assetId) assetIds.add(b.assetId);
    if (b.type !== "signatures") continue;
    for (const sl of b.slots) {
      const old = before.get(sl.id);
      if (sl.party === "COMPANY") {
        if (sl.imageAssetId && sl.imageAssetId !== old?.imageAssetId) throw new AppError("Company signatures come from Settings → Signatures. Pick the person instead.", "INVALID");
        if (sl.signatoryId && sl.signatoryId !== old?.signatoryId) {
          const s = await db.signatory.findUnique({ where: { id: sl.signatoryId }, select: { active: true, displayName: true, employee: { select: { userId: true } } } });
          if (!s || !s.active) throw new AppError("That signature can't be used any more. Pick another person.", "CONFLICT");
          if (s.employee.userId === actor.userId) actor.require("documents.signature.use_own");
          else if (!actor.can("documents.signature.use_others")) throw new ForbiddenError(`You can't place ${s.displayName}'s signature. Ask them, or someone allowed to place others' signatures.`);
        }
      } else if (sl.imageAssetId && sl.imageAssetId !== old?.imageAssetId) clientImages.add(sl.imageAssetId);
    }
  }
  const ids = [...assetIds, ...clientImages];
  if (!ids.length) return;
  const assets = new Map((await db.brandAsset.findMany({ where: { id: { in: ids } }, select: { id: true, kind: true, key: true } })).map((a) => [a.id, a]));
  for (const id of assetIds) {
    const a = assets.get(id);
    if (a && a.kind === "SIGNATURE") throw new AppError("Signatures can only be placed in a signature block.", "INVALID");
  }
  for (const id of clientImages) {
    const a = assets.get(id);
    if (!a) throw new NotFoundError("Signature image");
    if (a.kind === "SIGNATURE" && !a.key.startsWith(CLIENT_SIGNATURE_PREFIX)) throw new AppError("Upload the client's signature in the signature block.", "INVALID");
  }
}

export const saveInput = z.object({
  model: z.unknown(),
  internal: z.unknown().optional(),
  title: z.string().trim().min(1).max(200).optional(),
  clientId: z.uuid().nullable().optional(),
  projectId: z.uuid().nullable().optional(),
  /** updatedAt the editor last loaded or saved. A save based on an older copy is refused instead of overwriting. */
  base: z.iso.datetime().optional(),
});

/** Marks a save refused because someone else saved in between (the studio offers to reload). */
export const STALE_FIELD = "base";

/**
 * Autosave. Drafts change freely; an issued document keeps its working copy here until the next revision is issued.
 * Accepted and void documents are locked. `internal` (costs) needs projects.financials.view.
 */
export async function saveDocument(actor: Actor, id: string, raw: z.input<typeof saveInput>): Promise<{ savedAt: string }> {
  const input = saveInput.parse(raw);
  const doc = await db.document.findUnique({ where: { id } });
  if (!doc) throw new NotFoundError("Document");
  requireEdit(actor, doc);
  if (doc.status === "VOID") throw new AppError("This document is void and can't be changed. Duplicate it to start again.", "CONFLICT");
  if (doc.status === "ACCEPTED") throw new AppError("This quotation was accepted and is locked. Duplicate it to make changes.", "CONFLICT");
  const parsed = documentModel.safeParse(input.model);
  if (!parsed.success) throw new AppError("Some document fields are invalid. Undo the last change and try again.", "INVALID");
  const model = parsed.data;
  if (!isCurrencyCode(model.currency)) throw new AppError("Choose a valid currency.", "INVALID");
  await checkSignaturesAndImages(actor, model, doc.model);

  const data: Prisma.DocumentUpdateInput = { model: model as Prisma.InputJsonValue, modelVersion: model.version };
  if (doc.status === "DRAFT") {
    data.totalMinor = BigInt(documentTotal(model));
    data.currency = model.currency;
  }
  if (input.title) data.title = input.title;
  // Own invoices stay with the client they were started for and outside projects.
  const linksLocked = !actor.can(createPermission(doc.kind), doc.projectId);
  if (linksLocked && ((input.clientId !== undefined && input.clientId !== doc.clientId) || (input.projectId !== undefined && input.projectId !== doc.projectId))) {
    throw new ForbiddenError("Only a CEO can link this invoice to another client or a project.");
  }
  if (input.internal !== undefined) {
    if (!actor.can("projects.financials.view", doc.projectId)) throw new ForbiddenError();
    data.internal = internalData.parse(input.internal) as Prisma.InputJsonValue;
  }
  if (input.clientId !== undefined && input.clientId !== doc.clientId) {
    const c = input.clientId ? await db.client.findUnique({ where: { id: input.clientId }, select: { id: true } }) : null;
    if (input.clientId && !c) throw new NotFoundError("Client");
    data.client = input.clientId ? { connect: { id: input.clientId } } : { disconnect: true };
  }
  if (input.projectId !== undefined && input.projectId !== doc.projectId) {
    if (doc.number) throw new AppError("The project of an issued document can't be changed.", "CONFLICT");
    const p = input.projectId ? await db.project.findUnique({ where: { id: input.projectId }, select: { id: true, clientId: true } }) : null;
    if (input.projectId && !p) throw new NotFoundError("Project");
    if (p && !p.clientId) throw new AppError(NO_CLIENT, "CONFLICT");
    if (p) actor.require(createPermission(doc.kind), p.id);
    data.project = p ? { connect: { id: p.id } } : { disconnect: true };
    if (p?.clientId && input.clientId === undefined) data.client = { connect: { id: p.clientId } };
  }

  const updated = await db.$transaction(async (tx) => {
    if (input.base) {
      // Lock the row, then check nobody saved since this editor's copy (another tab, another person).
      const [row] = await tx.$queryRaw<{ updated_at: Date }[]>`SELECT updated_at FROM documents WHERE id = ${id}::uuid FOR UPDATE`;
      if (row && row.updated_at.getTime() !== new Date(input.base).getTime()) {
        throw new AppError("Someone else changed this document in another window. Reload to see the latest version; your last change wasn't saved.", "CONFLICT", { [STALE_FIELD]: "stale" });
      }
    }
    const u = await tx.document.update({ where: { id }, data });
    // Autosave runs every few seconds: one audit row per person per document per 15 minutes is enough.
    const recent = await tx.auditLog.findFirst({
      where: { entity: "document", entityId: id, actorId: actor.userId, action: "document.edit", createdAt: { gt: new Date(Date.now() - 15 * 60_000) } },
      select: { id: true },
    });
    if (!recent) await audit(tx, actor.userId, { action: "document.edit", entity: "document", entityId: id, summary: `Edited ${doc.number ?? doc.title}` });
    return u;
  });
  return { savedAt: updated.updatedAt.toISOString() };
}

// ───────── issue ─────────

/** Freezes company signatures into the snapshot (name, title, image) and checks who may place them. */
async function freezeSignatures(tx: Tx, actor: Actor, m: DocumentModel, docId: string) {
  for (const b of m.blocks) {
    if (b.type !== "signatures" || b.hidden) continue;
    for (const slot of b.slots) {
      if (slot.party !== "COMPANY" || !slot.signatoryId) continue;
      const s = await tx.signatory.findUnique({ where: { id: slot.signatoryId }, include: { employee: { select: { userId: true } } } });
      if (!s || !s.active) throw new AppError("A signature on this document belongs to someone who can no longer sign. Pick another signatory.", "CONFLICT");
      const own = s.employee.userId === actor.userId;
      if (own) actor.require("documents.signature.use_own");
      else actor.require("documents.signature.use_others");
      slot.name = slot.name || s.displayName;
      slot.title = slot.title || s.title;
      slot.imageAssetId = slot.imageAssetId ?? s.signatureAssetId;
      await audit(tx, actor.userId, { action: "signature.place", entity: "document", entityId: docId, summary: `Placed ${s.displayName}'s signature${own ? "" : " (someone else's)"}` });
    }
  }
}

function checkReady(kind: DocumentKind, m: DocumentModel) {
  if (!m.clientName.trim()) throw new AppError(`Add who the ${lower(kind)} is for before issuing it.`, "INVALID");
  if (kind !== "QUOTATION" || moneyBlock(m)) {
    if (documentTotal(m) <= 0) throw new AppError(`The total is zero. Add prices before issuing the ${lower(kind)}.`, "INVALID");
  }
}

export async function issueDocument(actor: Actor, id: string): Promise<{ number: string; revision: number }> {
  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM documents WHERE id = ${id}::uuid FOR UPDATE`;
    const doc = await tx.document.findUnique({ where: { id }, include: { issues: { orderBy: { revision: "desc" }, take: 1 } } });
    if (!doc) throw new NotFoundError("Document");
    if (!canIssueDocument(actor, doc)) {
      actor.require("documents.issue", doc.projectId);
      requireEdit(actor, doc);
    }
    if (doc.status === "VOID") throw new AppError("This document is void. Duplicate it to issue a new one.", "CONFLICT");
    if (doc.status === "ACCEPTED") throw new AppError("This quotation was already accepted.", "CONFLICT");
    const m = parseModel(doc.model);
    const last = doc.issues[0];
    if (last && JSON.stringify(parseModel(last.model)) === JSON.stringify(m)) throw new AppError(`Nothing changed since revision ${last.revision}.`, "CONFLICT");
    checkReady(doc.kind, m);
    const first = !doc.number;
    if (first && m.date < todayISO()) m.date = todayISO();
    const number = doc.number ?? (await nextNumber(tx, doc.kind));
    const revision = doc.revision + 1;
    const frozen = structuredClone(m);
    await freezeSignatures(tx, actor, frozen, doc.id);
    const total = BigInt(documentTotal(m));
    const issue = await tx.documentIssue.create({
      data: { documentId: doc.id, number, revision, model: frozen as Prisma.InputJsonValue, totalMinor: total, currency: m.currency, issuedById: actor.userId },
    });
    await tx.document.update({
      where: { id },
      data: { number, revision, status: "ISSUED", issuedAt: new Date(), totalMinor: total, currency: m.currency, model: frozen as Prisma.InputJsonValue },
    });
    if (doc.kind === "QUOTATION" && doc.projectId) {
      await tx.project.updateMany({ where: { id: doc.projectId, status: "LEAD" }, data: { status: "QUOTED" } });
    }
    await audit(tx, actor.userId, {
      action: first ? "document.issue" : "document.revise",
      entity: "document",
      entityId: id,
      summary: `${first ? "Issued" : "Issued revision " + revision + " of"} ${KIND_LABEL[doc.kind].toLowerCase()} ${number} (${formatMoney(total, m.currency)})`,
    });
    await emit(tx, "document.issued", { documentId: id, issueId: issue.id });
    return { number, revision };
  });
  dispatchSoon();
  return result;
}

export async function acceptQuotation(actor: Actor, id: string) {
  const doc = await db.document.findUnique({ where: { id } });
  if (!doc || doc.kind !== "QUOTATION") throw new NotFoundError("Quotation");
  actor.require("documents.issue", doc.projectId);
  if (doc.status !== "ISSUED") throw new AppError(doc.status === "DRAFT" ? "Issue the quotation before marking it accepted." : "Only an issued quotation can be accepted.", "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.document.update({ where: { id }, data: { status: "ACCEPTED", acceptedAt: new Date() } });
    if (doc.projectId) {
      await tx.project.update({ where: { id: doc.projectId }, data: { contractMinor: doc.totalMinor, currency: doc.currency } });
      await tx.project.updateMany({ where: { id: doc.projectId, status: { in: ["LEAD", "QUOTED"] } }, data: { status: "ACTIVE" } });
    }
    if (doc.clientId) await tx.client.updateMany({ where: { id: doc.clientId, status: "LEAD" }, data: { status: "ACTIVE" } });
    await audit(tx, actor.userId, { action: "document.accept", entity: "document", entityId: id, summary: `Client accepted ${doc.number} (${formatMoney(doc.totalMinor, doc.currency)})` });
    await emit(tx, "document.accepted", { documentId: id });
  });
  dispatchSoon();
}

export async function voidDocument(actor: Actor, id: string, reason: string) {
  const r = reason?.trim();
  if (!r) throw new AppError("Say why the document is void.", "INVALID", { reason: "Say why the document is void." });
  const doc = await db.document.findUnique({ where: { id } });
  if (!doc) throw new NotFoundError("Document");
  actor.require("documents.void");
  if (doc.status === "DRAFT") throw new AppError("Drafts don't need voiding. Delete the draft instead.", "CONFLICT");
  if (doc.status === "VOID") return;
  const paid = (await receivedFor([id])).get(id) ?? 0;
  if (paid > 0) throw new AppError("Payments are recorded against this invoice. Reverse them in Finance before voiding it.", "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.document.update({ where: { id }, data: { status: "VOID", voidedAt: new Date(), voidReason: r } });
    await tx.shareLink.updateMany({ where: { issue: { documentId: id }, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(tx, actor.userId, { action: "document.void", entity: "document", entityId: id, summary: `Voided ${doc.number}: ${r}` });
  });
}

export async function deleteDraft(actor: Actor, id: string) {
  const doc = await db.document.findUnique({ where: { id }, include: { _count: { select: { issues: true, derived: true, ledgerEntries: true } } } });
  if (!doc) throw new NotFoundError("Document");
  requireEdit(actor, doc);
  if (doc.number || doc._count.issues) throw new AppError("Issued documents are kept for the record. Void it instead.", "CONFLICT");
  if (doc._count.derived) throw new AppError("Other documents were made from this draft. Delete those first.", "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.document.delete({ where: { id } });
    await audit(tx, actor.userId, { action: "document.delete", entity: "document", entityId: id, summary: `Deleted draft ${doc.title}` });
  });
}

// ───────── invoice from quotation ─────────

export const invoiceFromQuoteInput = z.object({
  /** A payment-term id from the quotation, or "full" for the whole amount, or "custom". */
  term: z.string().min(1).max(40),
  percent: z.coerce.number().min(0.01).max(100).optional(),
});

export async function createInvoiceFromQuote(actor: Actor, quoteId: string, raw: z.input<typeof invoiceFromQuoteInput>): Promise<{ id: string }> {
  const input = invoiceFromQuoteInput.parse(raw);
  const quote = await db.document.findUnique({ where: { id: quoteId } });
  if (!quote || quote.kind !== "QUOTATION") throw new NotFoundError("Quotation");
  actor.require("documents.invoice.create", quote.projectId);
  if (quote.status !== "ISSUED" && quote.status !== "ACCEPTED") throw new AppError("Issue the quotation first, then make invoices from it.", "CONFLICT");
  const qm = parseModel(quote.model);
  const total = documentTotal(qm);
  const termsBlock = qm.blocks.find((b) => b.type === "paymentTerms" && !b.hidden);
  const terms = termsBlock?.type === "paymentTerms" ? termsBlock.items : [];

  const { templateId, model } = await startingModel("INVOICE");
  model.clientName = qm.clientName;
  model.projectName = qm.projectName;
  model.currency = qm.currency;
  model.currencyDisplay = qm.currencyDisplay;
  const pricing = moneyBlock(model) ?? model.blocks.find((b) => b.type === "pricing");
  if (!pricing || pricing.type !== "pricing") throw new AppError("The invoice template has no pricing table. Add one in Settings.", "CONFLICT");
  pricing.showAmount = true;
  const ref = `as per quotation ${quote.number}`;
  let titleBit: string;
  if (input.term === "full") {
    const qp = moneyBlock(qm);
    if (qp) {
      pricing.items = qp.items.map((i) => ({ ...i, id: newId("i") }));
      pricing.columns = qp.columns;
      pricing.showQty = qp.showQty;
      pricing.discount = qp.discount;
      pricing.tax = qp.tax;
    }
    titleBit = "Full amount";
  } else {
    const term = input.term === "custom" ? null : terms.find((t) => t.id === input.term);
    if (input.term !== "custom" && !term) throw new AppError("That payment term is no longer on the quotation.", "INVALID");
    const amount = term ? termAmount(term, total) : input.percent ? Math.round((total * input.percent) / 100) : null;
    if (!amount || amount <= 0) throw new AppError("Enter the percentage to invoice.", "INVALID", { percent: "Enter a percentage." });
    const label = term ? term.label.replace(/^./, (c) => c.toUpperCase()) : `${input.percent}% payment`;
    pricing.items = [{ id: newId("i"), description: `${label} for ${qm.projectName || "the project"}, ${ref}`, qty: 1, unit: "", unitPrice: amount, cells: {} }];
    // One line for a share of the quotation: the quotation's per-phase columns (days, key work) don't apply to it.
    pricing.columns = [];
    titleBit = label;
  }
  // Earlier invoices on the same quotation are listed for reference in the notes.
  const earlier = await db.document.findMany({ where: { sourceDocumentId: quoteId, kind: "INVOICE", status: { in: ["ISSUED", "ACCEPTED"] } }, select: { number: true, totalMinor: true } });
  const notes = model.blocks.find((b) => b.type === "bullets");
  if (notes?.type === "bullets") {
    notes.items = [`Quotation ${quote.number}: total ${formatMoney(total, qm.currency)}.`, ...earlier.map((e) => `Invoice ${e.number}: ${formatMoney(e.totalMinor, qm.currency)}.`), ...notes.items];
  }

  const doc = await db.$transaction(async (tx) => {
    const d = await tx.document.create({
      data: {
        kind: "INVOICE",
        title: `${titleBit}: ${qm.projectName || qm.clientName}`.slice(0, 200),
        projectId: quote.projectId,
        clientId: quote.clientId,
        templateId,
        sourceDocumentId: quote.id,
        currency: model.currency,
        totalMinor: BigInt(documentTotal(model)),
        model: model as Prisma.InputJsonValue,
        createdById: actor.userId,
      },
    });
    await audit(tx, actor.userId, { action: "document.create", entity: "document", entityId: d.id, summary: `Started an invoice from ${quote.number}` });
    return d;
  });
  return { id: doc.id };
}

// ───────── payments & receipts ─────────

export { PAYMENT_METHODS } from "@/modules/finance/schema";
import { PAYMENT_METHODS } from "@/modules/finance/schema";

export const paymentInput = z.object({
  amountMinor: z.number().int().positive("Enter the amount received."),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the date."),
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().max(120).optional(),
  note: z.string().trim().max(500).optional(),
});

export async function recordPayment(actor: Actor, invoiceId: string, raw: z.input<typeof paymentInput>) {
  actor.require("finance.entry.create");
  const input = paymentInput.parse(raw);
  if (input.occurredOn > todayISO()) throw new AppError("The payment date can't be in the future.", "INVALID", { occurredOn: "Pick today or an earlier date." });
  const doc = await db.document.findUnique({ where: { id: invoiceId } });
  if (!doc || doc.kind !== "INVOICE") throw new NotFoundError("Invoice");
  if (doc.status !== "ISSUED" && doc.status !== "ACCEPTED") throw new AppError(doc.status === "DRAFT" ? "Issue the invoice before recording payments." : "This invoice is void.", "CONFLICT");
  const received = (await receivedFor([invoiceId])).get(invoiceId) ?? 0;
  const due = Number(doc.totalMinor) - received;
  if (input.amountMinor > due) throw new AppError(`That is more than the ${formatMoney(due, doc.currency)} still due.`, "INVALID", { amount: `At most ${formatMoney(due, doc.currency)}.` });
  const m = parseModel(doc.model);
  const isAdvance = m.blocks.some((b) => b.type === "pricing" && b.items.some((i) => /advance/i.test(i.description)));
  const entry = await db.$transaction(async (tx) => {
    const e = await appendLedgerEntry(tx, {
      kind: "INCOME",
      direction: "IN",
      amountMinor: BigInt(input.amountMinor),
      currency: doc.currency,
      categoryId: await categoryIdByKey(tx, isAdvance ? "advance" : "client_payment"),
      occurredOn: dateOnly(input.occurredOn),
      projectId: doc.projectId,
      clientId: doc.clientId,
      documentId: doc.id,
      method: input.method,
      reference: input.reference || null,
      description: `Payment for invoice ${doc.number}${input.note ? `: ${input.note}` : ""}`,
      createdById: actor.userId,
    });
    await audit(tx, actor.userId, { action: "payment.record", entity: "ledger_entry", entityId: e.id, summary: `Recorded ${formatMoney(input.amountMinor, doc.currency)} for ${doc.number} (${input.method})` });
    await emit(tx, "ledger.recorded", { entryId: e.id });
    return e;
  });
  dispatchSoon();
  return { entryId: entry.id, fullyPaid: input.amountMinor === due };
}

/** A money receipt draft for one recorded payment, ready to issue. */
export async function createReceiptForPayment(actor: Actor, entryId: string): Promise<{ id: string }> {
  const e = await db.ledgerEntry.findUnique({ where: { id: entryId }, include: { document: true } });
  if (!e || !e.document || e.kind !== "INCOME") throw new NotFoundError("Payment");
  actor.require("documents.invoice.create", e.projectId);
  const inv = e.document;
  const im = parseModel(inv.model);
  const { templateId, model } = await startingModel("RECEIPT");
  model.clientName = im.clientName;
  model.projectName = im.projectName;
  model.currency = e.currency;
  model.currencyDisplay = im.currencyDisplay;
  model.date = e.occurredOn.toISOString().slice(0, 10);
  const pricing = moneyBlock(model) ?? model.blocks.find((b) => b.type === "pricing");
  if (pricing?.type === "pricing") {
    pricing.items = [{ id: newId("i"), description: `Payment against invoice ${inv.number}`, qty: 1, unit: "", unitPrice: Number(e.amountMinor), cells: {} }];
    pricing.columns = [];
    pricing.showAmount = true;
  }
  const method = model.blocks.find((b) => b.type === "richText");
  if (method?.type === "richText") method.text = `Payment method: **${e.method ?? "Other"}**${e.reference ? `  ·  Reference: ${e.reference}` : ""}`;
  const doc = await db.$transaction(async (tx) => {
    const d = await tx.document.create({
      data: {
        kind: "RECEIPT",
        title: `Receipt for ${inv.number}`,
        projectId: inv.projectId,
        clientId: inv.clientId,
        templateId,
        sourceDocumentId: inv.id,
        currency: model.currency,
        totalMinor: BigInt(documentTotal(model)),
        model: model as Prisma.InputJsonValue,
        createdById: actor.userId,
      },
    });
    await audit(tx, actor.userId, { action: "document.create", entity: "document", entityId: d.id, summary: `Started a receipt for payment #${e.entryNo}` });
    return d;
  });
  return { id: doc.id };
}

// ───────── files ─────────

async function latestIssue(documentId: string, revision?: number) {
  return db.documentIssue.findFirst({ where: { documentId, ...(revision ? { revision } : {}) }, orderBy: { revision: "desc" }, include: { document: { select: { kind: true, status: true } } } });
}

async function company() {
  return (await db.companySettings.findUnique({ where: { id: 1 }, select: { name: true } }))?.name ?? "Qynesis";
}

/** The official PDF of an issued revision: rendered once, stored, and served byte-identical afterwards. */
export async function issuePdf(issueId: string): Promise<{ bytes: Buffer; filename: string }> {
  const issue = await db.documentIssue.findUnique({ where: { id: issueId }, include: { document: { select: { kind: true } } } });
  if (!issue) throw new NotFoundError("Document");
  const m = parseModel(issue.model);
  const ctx: RenderContext = { number: issue.number, revision: issue.revision, company: await company(), draft: false };
  const filename = fileName(issue.document.kind, ctx, m, "pdf");
  if (issue.pdfKey) {
    try {
      return { bytes: Buffer.from(await getObjectBytes(issue.pdfKey)), filename };
    } catch {
      // Storage lost the file: render again from the frozen model below.
    }
  }
  const bytes = await renderPdf(m, ctx, await loadAssets(m));
  if (!issue.pdfKey) {
    try {
      const key = `documents/${issue.documentId}/${issue.number}-r${issue.revision}.pdf`;
      await putObject(key, bytes, "application/pdf");
      await db.documentIssue.updateMany({ where: { id: issue.id, pdfKey: null }, data: { pdfKey: key, pdfSha256: createHash("sha256").update(bytes).digest("hex") } });
    } catch (e) {
      console.warn("[documents] could not archive the issued PDF", e instanceof Error ? e.message : e);
    }
  }
  return { bytes, filename };
}

export async function issueDocx(issueId: string): Promise<{ bytes: Buffer; filename: string }> {
  const issue = await db.documentIssue.findUnique({ where: { id: issueId }, include: { document: { select: { kind: true } } } });
  if (!issue) throw new NotFoundError("Document");
  const m = parseModel(issue.model);
  const ctx: RenderContext = { number: issue.number, revision: issue.revision, company: await company(), draft: false };
  return { bytes: await renderDocx(m, ctx, await loadAssets(m)), filename: fileName(issue.document.kind, ctx, m, "docx") };
}

/**
 * Renders a working model (studio preview, draft download). `asIssued` renders an issued document's unchanged
 * working copy without the watermark; anything else is a draft of the next revision and carries DRAFT.
 */
export async function renderWorking(doc: { kind: DocumentKind; number: string | null; revision: number }, model: DocumentModel, format: "pdf" | "docx", asIssued = false) {
  const ctx: RenderContext = asIssued && doc.number
    ? { number: doc.number, revision: doc.revision, company: await company(), draft: false }
    : { number: doc.number, revision: doc.number ? doc.revision + 1 : 0, company: await company(), draft: true };
  const assets = await loadAssets(model);
  const bytes = format === "pdf" ? await renderPdf(model, ctx, assets) : await renderDocx(model, ctx, assets);
  return { bytes, filename: fileName(doc.kind, ctx, model, format) };
}

// ───────── sharing ─────────

export async function createShareLink(actor: Actor, documentId: string, days = 30) {
  const issue = await latestIssue(documentId);
  if (!issue) throw new AppError("Issue the document before sharing it.", "CONFLICT");
  const doc = await db.document.findUnique({ where: { id: documentId }, include: { client: { select: { name: true, phone: true, whatsapp: true, email: true } } } });
  if (!doc) throw new NotFoundError("Document");
  if (!canSeeDocument(actor, doc)) actor.require("documents.view", doc.projectId);
  if (doc.status === "VOID") throw new AppError("This document is void and can't be shared.", "CONFLICT");
  const { token, hash } = newToken(32);
  const d = Math.min(Math.max(days, 1), 365);
  await db.$transaction(async (tx) => {
    const link = await tx.shareLink.create({ data: { issueId: issue.id, tokenHash: hash, expiresAt: new Date(Date.now() + d * 86400_000), createdById: actor.userId } });
    await audit(tx, actor.userId, { action: "document.share", entity: "document", entityId: documentId, summary: `Created a ${d}-day link to ${issue.number}`, data: { shareLinkId: link.id } });
  });
  const m = parseModel(issue.model);
  const url = appUrl(`/p/d/${token}`);
  const label = KIND_LABEL[doc.kind].toLowerCase();
  const message = `Hello ${m.clientName || doc.client?.name || ""}, here is your ${label} ${issue.number} from ${await company()}: ${url}`;
  return { url, message, phone: doc.client?.whatsapp ?? doc.client?.phone ?? null, email: doc.client?.email ?? null, days: d };
}

export async function revokeShareLink(actor: Actor, linkId: string) {
  const link = await db.shareLink.findUnique({ where: { id: linkId }, include: { issue: { include: { document: true } } } });
  if (!link) throw new NotFoundError("Link");
  requireEdit(actor, link.issue.document);
  if (link.revokedAt) return;
  await db.$transaction(async (tx) => {
    await tx.shareLink.update({ where: { id: linkId }, data: { revokedAt: new Date() } });
    await audit(tx, actor.userId, { action: "document.share.revoke", entity: "document", entityId: link.issue.documentId, summary: `Turned off a link to ${link.issue.number}` });
  });
}

export const emailInput = z.object({
  to: z.email("Enter a valid email address."),
  subject: z.string().trim().min(1, "Add a subject.").max(200),
  message: z.string().trim().max(4000).default(""),
});

export async function emailDocument(actor: Actor, documentId: string, raw: z.input<typeof emailInput>) {
  const input = emailInput.parse(raw);
  const share = await createShareLink(actor, documentId, 30);
  const issue = await latestIssue(documentId);
  if (!issue) throw new AppError("Issue the document before emailing it.", "CONFLICT");
  const pdf = await issuePdf(issue.id);
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
  const body = input.message || `Please find ${KIND_LABEL[issue.document.kind].toLowerCase()} ${issue.number} attached.`;
  const ok = await sendMail({
    to: input.to,
    subject: input.subject,
    text: `${body}\n\nView online: ${share.url}`,
    html: `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#0f1419">${esc(body).replace(/\n/g, "<br>")}<p><a href="${share.url}">View ${esc(issue.number)} online</a></p></div>`,
    attachments: [{ filename: pdf.filename, content: pdf.bytes, contentType: "application/pdf" }],
  });
  if (!ok) throw new AppError("The email couldn't be sent. Check the mail settings, or share the link instead.", "CONFLICT");
  await db.$transaction((tx) => audit(tx, actor.userId, { action: "document.email", entity: "document", entityId: documentId, summary: `Emailed ${issue.number} to ${input.to}` }));
}

/** Public link lookup (no login). Returns the frozen revision the link points at, or null if not available. */
export async function openShareLink(token: string, { count }: { count: boolean }) {
  const hash = createHash("sha256").update(token).digest("hex");
  const link = await db.shareLink.findUnique({ where: { tokenHash: hash }, include: { issue: { include: { document: { select: { kind: true, status: true } } } } } });
  if (!link || link.revokedAt || (link.expiresAt && link.expiresAt < new Date()) || link.issue.document.status === "VOID") return null;
  if (count) await db.shareLink.update({ where: { id: link.id }, data: { viewCount: { increment: 1 }, lastViewedAt: new Date() } });
  return link;
}

// ───────── helpers for pages ─────────

export function pricingSummary(m: DocumentModel) {
  const p = moneyBlock(m);
  return p ? pricingTotals(p) : null;
}

export type { DocumentModelInput };
