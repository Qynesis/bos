import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireActor } from "@/platform/auth/actor";
import { clientStudioOptions, getClientStudioDocument, kindLabel } from "@/modules/documents/queries";
import { createPermission } from "@/modules/documents/service";
import { Studio } from "@/modules/documents/components/studio";
import { uploadClientSignatureAction } from "@/app/manage/settings/actions";
import {
  clientAcceptAction,
  clientFormAction,
  clientIssueAction,
  clientNoArgAction,
  clientReceiptAction,
  clientRevokeAction,
  clientShareAction,
  saveClientDocumentAction,
} from "../../actions";


const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Client-mode editor: the same studio, fed only client-safe data by the server (getClientStudioDocument), with
 * internal tools hidden and their actions refused. The internal editor lives at /manage/documents/[id].
 */
export default async function ClientDocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const actor = await requireActor();
  const doc = await getClientStudioDocument(actor, id);
  if (!doc || doc.kind === "RECEIPT") notFound();
  const opts = await clientStudioOptions(actor, doc);
  const edit = actor.can(createPermission(doc.kind), doc.projectId);
  return (
    <Studio
      key={`${doc.id}:${doc.revision}:${doc.status}`}
      clientMode
      doc={doc}
      opts={{
        ...opts,
        signing: edit ? { own: null, canAddOwn: false, manageHref: null, ownAction: clientFormAction, clientAction: uploadClientSignatureAction.bind(null, id) } : undefined,
      }}
      perms={{ edit, issue: false, void: false, pay: false, invoice: false }}
      previewUrl={`/api/documents/${doc.id}/preview`}
      backHref={doc.clientId ? `/client?client=${doc.clientId}` : "/client"}
      saveAction={saveClientDocumentAction.bind(null, id)}
      issueAction={clientIssueAction}
      acceptAction={clientAcceptAction}
      voidAction={clientFormAction}
      deleteAction={clientNoArgAction}
      duplicateAction={clientNoArgAction}
      invoiceAction={clientFormAction}
      paymentAction={clientFormAction}
      receiptAction={clientReceiptAction}
      shareAction={clientShareAction}
      revokeAction={clientRevokeAction}
      emailAction={clientFormAction}
    />
  );
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!UUID.test(id)) return { title: "Document" };
  const actor = await requireActor();
  const doc = await getClientStudioDocument(actor, id);
  return { title: doc ? `${doc.number ?? "Draft"} · ${kindLabel[doc.kind]}` : "Document" };
}
