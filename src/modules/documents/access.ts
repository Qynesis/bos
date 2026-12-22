import type { Actor } from "@/platform/auth/actor";
import type { DocumentKind } from "@/generated/prisma/client";
import type { Permission } from "@/platform/authz/catalogue";

/**
 * Two ways to work with quotations and invoices:
 * - Full: documents.view / documents.*.create (the CEO by default) — every client, project and document.
 * - Own invoices: documents.invoice.create_own (everyone else by default) — invoices for a client typed in while
 *   starting the invoice, never linked to an existing client or project. They see, edit and issue only those.
 */
type DocRef = { kind: DocumentKind; projectId: string | null; createdById: string };

export const createPermission = (kind: DocumentKind): Permission => (kind === "QUOTATION" ? "documents.quote.create" : "documents.invoice.create");

/** Starts invoices only for new clients and sees only those: holds create_own but no full invoice access anywhere. */
export function ownInvoicesOnly(actor: Actor): boolean {
  return actor.can("documents.invoice.create_own") && !actor.canAnywhere("documents.invoice.create") && !actor.canAnywhere("documents.view");
}

/** An invoice this person started without a project, through "Make invoices for new clients". */
export function isOwnInvoice(actor: Actor, doc: DocRef): boolean {
  return doc.kind === "INVOICE" && doc.projectId === null && doc.createdById === actor.userId && actor.can("documents.invoice.create_own");
}

export const canSeeDocument = (actor: Actor, doc: DocRef) => actor.can("documents.view", doc.projectId) || isOwnInvoice(actor, doc);
export const canEditDocument = (actor: Actor, doc: DocRef) => actor.can(createPermission(doc.kind), doc.projectId) || isOwnInvoice(actor, doc);
export const canIssueDocument = (actor: Actor, doc: DocRef) => (actor.can("documents.issue", doc.projectId) && actor.can(createPermission(doc.kind), doc.projectId)) || isOwnInvoice(actor, doc);
