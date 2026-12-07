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
import { finishTemplateEditAction, saveAsTemplateAction, setOwnSignatureAction, uploadClientSignatureAction } from "../../settings/actions";
import { templateOptions } from "@/modules/documents/queries";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!UUID.test(id)) return { title: "Document" };
  const actor = await requireActor();
  const doc = await getStudioDocument(actor, id);
  return { title: doc ? `${doc.number ?? "Draft"} · ${kindLabel[doc.kind]}` : "Document" };
}

export default async function DocumentStudioPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ template?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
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
  const managesTemplates = actor.can("documents.template.manage");
  const templates = managesTemplates ? await templateOptions(doc.kind) : [];
  const editing = managesTemplates && !doc.number && sp.template ? (templates.find((t) => t.id === sp.template) ?? null) : null;
  const studioOpts = {
    ...opts,
    signing: perms.edit
      ? {
          own: opts.ownSignature,
          canAddOwn: opts.canAddOwnSignature,
          manageHref: opts.canManageSignatures ? "/manage/settings/signatures" : null,
          ownAction: setOwnSignatureAction,
          clientAction: uploadClientSignatureAction.bind(null, id),
        }
      : undefined,
  };
  return (
    <Studio
      key={`${doc.id}:${doc.revision}:${doc.status}`}
      doc={doc}
      opts={studioOpts}
      templateTools={
        managesTemplates
          ? {
              templates: templates.map((t) => ({ id: t.id, name: t.name, isDefault: t.isDefault })),
              saveAction: saveAsTemplateAction.bind(null, id),
              editing: editing ? { id: editing.id, name: editing.name } : null,
              finishAction: editing ? finishTemplateEditAction.bind(null, id, editing.id) : null,
            }
          : null
      }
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
