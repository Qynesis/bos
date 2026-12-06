import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireActor } from "@/platform/auth/actor";
import { getStudioDocument, kindLabel, studioOptions } from "@/modules/documents/queries";
import { createPermission } from "@/modules/documents/service";
import { Studio } from "@/modules/documents/components/studio";
import {
  acceptQuotationAction,
  deleteDraftAction,
  duplicateDocumentAction,
  emailDocumentAction,
  invoiceFromQuoteAction,
  issueDocumentAction,
  receiptForPaymentAction,
  recordPaymentAction,
  revokeShareLinkAction,
  saveDocumentAction,
  shareLinkAction,
  voidDocumentAction,
} from "../actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!UUID.test(id)) return { title: "Document" };
  const actor = await requireActor();
  const doc = await getStudioDocument(actor, id);
  return { title: doc ? `${doc.number ?? "Draft"} · ${kindLabel[doc.kind]}` : "Document" };
}

export default async function DocumentStudioPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const actor = await requireActor();
  const [doc, opts] = await Promise.all([getStudioDocument(actor, id), studioOptions(actor)]);
  if (!doc) notFound();
  const perms = {
    edit: actor.can(createPermission(doc.kind), doc.projectId),
    issue: actor.can("documents.issue", doc.projectId),
    void: actor.can("documents.void"),
    pay: actor.can("finance.entry.create"),
    invoice: actor.can("documents.invoice.create", doc.projectId),
  };
  return (
    <Studio
      key={`${doc.id}:${doc.revision}:${doc.status}`}
      doc={doc}
      opts={opts}
      perms={perms}
      previewUrl={`/api/documents/${doc.id}/preview`}
      backHref={`/manage/documents${doc.kind === "INVOICE" ? "?tab=invoices" : doc.kind === "RECEIPT" ? "?tab=receipts" : ""}`}
      saveAction={saveDocumentAction.bind(null, id)}
      issueAction={issueDocumentAction.bind(null, id)}
      acceptAction={acceptQuotationAction.bind(null, id)}
      voidAction={voidDocumentAction.bind(null, id)}
      deleteAction={deleteDraftAction.bind(null, id)}
      duplicateAction={duplicateDocumentAction.bind(null, id)}
      invoiceAction={invoiceFromQuoteAction.bind(null, id)}
      paymentAction={recordPaymentAction.bind(null, id, doc.currency)}
      receiptAction={receiptForPaymentAction}
      shareAction={shareLinkAction.bind(null, id)}
      revokeAction={revokeShareLinkAction}
      emailAction={emailDocumentAction.bind(null, id)}
    />
  );
}
