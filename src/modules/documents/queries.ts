import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import type { DocumentKind, DocumentStatus, Prisma } from "@/generated/prisma/client";
import { receivedFor } from "@/modules/finance/ledger";
import { parseModel, type DocumentModel } from "./model";
import { parseInternal, type InternalData } from "./service";
import { clientSafeStudio, kindLabel } from "./client-safe";
import { canSeeDocument, ownInvoicesOnly } from "./access";

/**
 * Documents the person may see: everything with company-wide documents.view, else those of their projects, plus the
 * invoices they started for new clients (documents.invoice.create_own).
 */
export function documentVisibility(actor: Actor): Prisma.DocumentWhereInput {
  if (actor.can("documents.view")) return {};
  const ids = [...actor.access.projects.entries()].filter(([, p]) => p.has("documents.view")).map(([id]) => id);
  if (!actor.can("documents.invoice.create_own")) return { projectId: { in: ids } };
  return { OR: [{ projectId: { in: ids } }, { kind: "INVOICE", projectId: null, createdById: actor.userId }] };
}

export const DOCUMENT_KINDS = ["QUOTATION", "INVOICE", "RECEIPT"] as const;
export { kindLabel };
export const kindPlural: Record<DocumentKind, string> = { QUOTATION: "Quotations", INVOICE: "Invoices", RECEIPT: "Receipts" };

export type PaymentState = "unpaid" | "partial" | "paid";
export type DocumentRow = {
  id: string;
  kind: DocumentKind;
  title: string;
  number: string | null;
  revision: number;
  status: DocumentStatus;
  clientName: string | null;
  clientId: string | null;
  projectId: string | null;
  projectName: string | null;
  projectCode: string | null;
  currency: string;
  totalMinor: number;
  receivedMinor: number | null;
  payment: PaymentState | null;
  date: string;
  updatedAt: string;
};

export async function listDocuments(actor: Actor, f: { kind?: DocumentKind; status?: string; q?: string; clientId?: string; projectId?: string } = {}): Promise<DocumentRow[]> {
  const and: Prisma.DocumentWhereInput[] = [documentVisibility(actor)];
  if (f.kind) and.push({ kind: f.kind });
  if (f.clientId) and.push({ clientId: f.clientId });
  if (f.projectId) and.push({ projectId: f.projectId });
  if (f.status === "draft") and.push({ status: "DRAFT" });
  else if (f.status === "issued") and.push({ status: "ISSUED" });
  else if (f.status === "accepted") and.push({ status: "ACCEPTED" });
  else if (f.status === "void") and.push({ status: "VOID" });
  else if (f.status !== "all") and.push({ status: { not: "VOID" } });
  if (f.q) {
    const q = f.q.trim();
    and.push({ OR: [{ title: { contains: q, mode: "insensitive" } }, { number: { contains: q, mode: "insensitive" } }, { client: { name: { contains: q, mode: "insensitive" } } }, { project: { name: { contains: q, mode: "insensitive" } } }] });
  }
  const rows = await db.document.findMany({
    where: { AND: and },
    orderBy: [{ updatedAt: "desc" }],
    take: 300,
    select: {
      id: true,
      kind: true,
      title: true,
      number: true,
      revision: true,
      status: true,
      currency: true,
      totalMinor: true,
      model: true,
      updatedAt: true,
      clientId: true,
      projectId: true,
      client: { select: { name: true } },
      project: { select: { name: true, code: true } },
    },
  });
  // Whether an invoice is paid is finance: not shown to someone who only makes their own invoices.
  const seesPayments = actor.can("finance.view") || actor.canAnywhere("documents.invoice.create");
  const invoiceIds = seesPayments ? rows.filter((r) => r.kind === "INVOICE" && r.status !== "DRAFT").map((r) => r.id) : [];
  const received = await receivedFor(invoiceIds);
  return rows.map((r) => {
    const rec = seesPayments && r.kind === "INVOICE" && r.status !== "DRAFT" ? (received.get(r.id) ?? 0) : null;
    const total = Number(r.totalMinor);
    const model = r.model as { date?: string };
    return {
      id: r.id,
      kind: r.kind,
      title: r.title,
      number: r.number,
      revision: r.revision,
      status: r.status,
      clientName: r.client?.name ?? null,
      clientId: r.clientId,
      projectId: r.projectId,
      projectName: r.project?.name ?? null,
      projectCode: r.project?.code ?? null,
      currency: r.currency,
      totalMinor: total,
      receivedMinor: rec,
      payment: rec === null || r.status === "VOID" ? null : rec <= 0 ? "unpaid" : rec >= total ? "paid" : "partial",
      date: model.date ?? r.updatedAt.toISOString().slice(0, 10),
      updatedAt: r.updatedAt.toISOString(),
    };
  });
}

export async function documentCounts(actor: Actor) {
  const g = await db.document.groupBy({ by: ["kind"], where: { AND: [documentVisibility(actor), { status: { not: "VOID" } }] }, _count: true });
  return Object.fromEntries(g.map((x) => [x.kind, x._count])) as Partial<Record<DocumentKind, number>>;
}

export type StudioDocument = {
  id: string;
  kind: DocumentKind;
  title: string;
  number: string | null;
  revision: number;
  status: DocumentStatus;
  clientId: string | null;
  projectId: string | null;
  createdById: string;
  client: { id: string; name: string; email: string | null; phone: string | null; whatsapp: string | null } | null;
  project: { id: string; name: string; code: string } | null;
  source: { id: string; kind: DocumentKind; number: string | null } | null;
  derived: { id: string; kind: DocumentKind; number: string | null; status: DocumentStatus; totalMinor: number; title: string }[];
  model: DocumentModel;
  /** The latest issued snapshot, for comparing with the working copy. */
  issuedModel: DocumentModel | null;
  issues: { id: string; revision: number; issuedAt: string; issuedBy: string; totalMinor: number }[];
  shareLinks: { id: string; revision: number; createdAt: string; expiresAt: string | null; revokedAt: string | null; viewCount: number; lastViewedAt: string | null }[];
  payments: { id: string; entryNo: number; amountMinor: number; occurredOn: string; method: string | null; reference: string | null; reversed: boolean; direction: "IN" | "OUT" }[];
  receivedMinor: number;
  /** Payments are shown (finance or full invoice access); off for someone who only makes their own invoices. */
  showsPayments: boolean;
  totalMinor: number;
  currency: string;
  voidReason: string | null;
  acceptedAt: string | null;
  updatedAt: string;
  /** Present only for people with projects.financials.view. */
  internal: InternalData | null;
};

export async function getStudioDocument(actor: Actor, id: string): Promise<StudioDocument | null> {
  const d = await db.document.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, name: true, email: true, phone: true, whatsapp: true } },
      project: { select: { id: true, name: true, code: true } },
      sourceDocument: { select: { id: true, kind: true, number: true } },
      derived: { orderBy: { createdAt: "asc" }, select: { id: true, kind: true, number: true, status: true, totalMinor: true, title: true } },
      issues: { orderBy: { revision: "desc" }, include: { shareLinks: { orderBy: { createdAt: "desc" } } } },
      ledgerEntries: { orderBy: { entryNo: "asc" }, include: { reversedBy: { select: { id: true } } } },
    },
  });
  if (!d || !canSeeDocument(actor, d)) return null;
  const issuerIds = [...new Set(d.issues.map((i) => i.issuedById))];
  const users = issuerIds.length ? await db.user.findMany({ where: { id: { in: issuerIds } }, select: { id: true, name: true } }) : [];
  const userName = new Map(users.map((u) => [u.id, u.name]));
  const received = d.ledgerEntries.reduce((a, e) => a + Number(e.amountMinor) * (e.direction === "IN" ? 1 : -1), 0);
  // Payments are finance: not shown to someone who only makes their own invoices.
  const showMoney = actor.can("finance.view") || actor.can("documents.invoice.create", d.projectId);
  return {
    id: d.id,
    kind: d.kind,
    title: d.title,
    number: d.number,
    revision: d.revision,
    status: d.status,
    clientId: d.clientId,
    projectId: d.projectId,
    createdById: d.createdById,
    client: d.client,
    project: d.project,
    source: d.sourceDocument,
    derived: d.derived.map((x) => ({ ...x, totalMinor: Number(x.totalMinor) })),
    model: parseModel(d.model),
    issuedModel: d.issues[0] ? parseModel(d.issues[0].model) : null,
    issues: d.issues.map((i) => ({ id: i.id, revision: i.revision, issuedAt: i.issuedAt.toISOString(), issuedBy: userName.get(i.issuedById) ?? "Someone", totalMinor: Number(i.totalMinor) })),
    shareLinks: d.issues.flatMap((i) =>
      i.shareLinks.map((l) => ({
        id: l.id,
        revision: i.revision,
        createdAt: l.createdAt.toISOString(),
        expiresAt: l.expiresAt?.toISOString() ?? null,
        revokedAt: l.revokedAt?.toISOString() ?? null,
        viewCount: l.viewCount,
        lastViewedAt: l.lastViewedAt?.toISOString() ?? null,
      })),
    ),
    payments: showMoney
      ? d.ledgerEntries.map((e) => ({
          id: e.id,
          entryNo: e.entryNo,
          amountMinor: Number(e.amountMinor),
          occurredOn: e.occurredOn.toISOString().slice(0, 10),
          method: e.method,
          reference: e.reference,
          reversed: Boolean(e.reversedBy),
          direction: e.direction,
        }))
      : [],
    receivedMinor: showMoney ? received : 0,
    showsPayments: showMoney,
    totalMinor: Number(d.totalMinor),
    currency: d.currency,
    voidReason: d.voidReason,
    acceptedAt: d.acceptedAt?.toISOString() ?? null,
    updatedAt: d.updatedAt.toISOString(),
    internal: actor.can("projects.financials.view", d.projectId) ? parseInternal(d.internal) : null,
  };
}

/** Choices for the studio's "for" pickers and signature slots. */
export async function studioOptions(actor: Actor) {
  // Someone who only makes invoices for new clients gets no client or project list, and no pickers.
  const ownOnly = ownInvoicesOnly(actor);
  const [clients, projects, signatories, assets, own] = await Promise.all([
    !ownOnly && actor.can("clients.view") ? db.client.findMany({ orderBy: { name: "asc" }, take: 1000, select: { id: true, name: true, code: true } }) : [],
    ownOnly
      ? []
      : db.project.findMany({
          // Quotations and invoices are for clients, so in-house work isn't offered.
          where: { kind: "CLIENT", ...(actor.can("documents.view") ? {} : { id: { in: [...actor.access.memberProjectIds] } }) },
          orderBy: { createdAt: "desc" },
          take: 500,
          select: { id: true, name: true, code: true, clientId: true },
        }),
    db.signatory.findMany({ where: { active: true }, orderBy: { displayName: "asc" }, select: { id: true, displayName: true, title: true, signatureAssetId: true, employee: { select: { userId: true } } } }),
    db.brandAsset.findMany({ where: { archived: false, kind: { in: ["LOGO", "IMAGE", "STAMP"] } }, orderBy: { createdAt: "desc" }, select: { id: true, kind: true, name: true } }),
    db.signatory.findFirst({ where: { employee: { userId: actor.userId } }, select: { id: true, active: true, signatureAssetId: true } }),
  ]);
  const canOthers = actor.can("documents.signature.use_others");
  const canOwn = actor.can("documents.signature.use_own");
  return {
    clients,
    projects,
    signatories: signatories
      .filter((s) => canOthers || (canOwn && s.employee.userId === actor.userId))
      .map((s) => ({ id: s.id, name: s.displayName, title: s.title, hasImage: Boolean(s.signatureAssetId) })),
    assets,
    ownSignature: own ? { id: own.id, hasImage: Boolean(own.signatureAssetId), active: own.active } : null,
    canAddOwnSignature: canOwn && Boolean(actor.employeeId),
    canManageSignatures: actor.can("documents.template.manage"),
    /** May link the document to a client or project record (not when making own invoices for new clients). */
    canLink: !ownOnly,
    canSeeClients: actor.can("clients.view"),
  };
}
export type StudioOptions = Awaited<ReturnType<typeof studioOptions>>;

export async function templateOptions(kind?: DocumentKind) {
  return db.docTemplate.findMany({ where: { archived: false, ...(kind ? { kind } : {}) }, orderBy: [{ isDefault: "desc" }, { name: "asc" }], select: { id: true, kind: true, name: true, isDefault: true } });
}

// ───────── client mode (shown on a staff device in front of the client) ─────────

/**
 * The studio document with everything internal removed on the server: costs and margins, internal notes, payments,
 * share links, who issued it, related documents and the internal document name. Never send getStudioDocument's
 * result to a /client page.
 */
export async function getClientStudioDocument(actor: Actor, id: string): Promise<StudioDocument | null> {
  const d = await getStudioDocument(actor, id);
  if (!d || d.status === "VOID") return null;
  return clientSafeStudio(d);
}

/** Studio pickers for client mode: only this document's client and project, never the client list. */
export async function clientStudioOptions(actor: Actor, doc: StudioDocument) {
  const o = await studioOptions(actor);
  return {
    ...o,
    clients: o.clients.filter((c) => c.id === doc.clientId),
    projects: o.projects.filter((p) => p.id === doc.projectId),
    canManageSignatures: false,
  };
}

/** One client's own quotations and invoices for the client-mode hub (client-facing columns only). */
export async function clientModeDocuments(actor: Actor, clientId: string) {
  const rows = await db.document.findMany({
    where: { AND: [documentVisibility(actor), { clientId, status: { not: "VOID" }, kind: { in: ["QUOTATION", "INVOICE"] } }] },
    orderBy: { updatedAt: "desc" },
    take: 50,
    select: { id: true, kind: true, number: true, status: true, currency: true, totalMinor: true, model: true, updatedAt: true },
  });
  return rows.map((r) => {
    const m = r.model as { projectName?: string; date?: string };
    return { id: r.id, kind: r.kind, number: r.number, status: r.status, currency: r.currency, totalMinor: Number(r.totalMinor), projectName: m.projectName ?? "", date: m.date ?? r.updatedAt.toISOString().slice(0, 10) };
  });
}
