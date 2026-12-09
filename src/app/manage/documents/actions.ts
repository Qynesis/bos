"use server";
import { revalidatePath } from "next/cache";
import { runAction } from "@/platform/action";
import { requireActor } from "@/platform/auth/actor";
import { parseMoney } from "@/platform/money";
import { AppError } from "@/platform/errors";
import {
  acceptQuotation,
  createDocument,
  createInvoiceFromQuote,
  createReceiptForPayment,
  createShareLink,
  deleteDraft,
  duplicateDocument,
  emailDocument,
  issueDocument,
  recordPayment,
  revokeShareLink,
  saveDocument,
  voidDocument,
  PAYMENT_METHODS,
} from "@/modules/documents/service";

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
};

export async function createDocumentAction(form: FormData) {
  return runAction(async () => {
    const actor = await requireActor();
    const kind = (str(form, "kind") ?? "QUOTATION") as "QUOTATION" | "INVOICE" | "RECEIPT";
    const clientMode = str(form, "clientMode") ?? "existing";
    const newName = str(form, "newClientName");
    if (clientMode === "new" && !newName) throw new AppError("Enter the client's name.", "INVALID", { newClientName: "Enter the client's name." });
    return createDocument(actor, {
      kind,
      clientId: clientMode === "existing" ? (str(form, "clientId") ?? null) : null,
      projectId: str(form, "projectId") ?? null,
      templateId: str(form, "templateId") ?? null,
      projectName: str(form, "projectName"),
      newClient:
        clientMode === "new" && newName
          ? { name: newName, kind: str(form, "newClientKind") === "ORGANIZATION" ? "ORGANIZATION" : "INDIVIDUAL", phone: str(form, "newClientPhone"), email: str(form, "newClientEmail") }
          : null,
    });
  });
}

export async function saveDocumentAction(id: string, input: { model: unknown; internal?: unknown; title?: string; clientId?: string | null; projectId?: string | null; base?: string }) {
  return runAction(async () => saveDocument(await requireActor(), id, input));
}

export async function issueDocumentAction(id: string) {
  return runAction(async () => {
    const r = await issueDocument(await requireActor(), id);
    revalidatePath("/manage/documents");
    return r;
  });
}

export async function acceptQuotationAction(id: string) {
  return runAction(async () => acceptQuotation(await requireActor(), id), "Marked as accepted. The project is now active.");
}

export async function voidDocumentAction(id: string, form: FormData) {
  return runAction(async () => voidDocument(await requireActor(), id, String(form.get("reason") ?? "")), "Document voided");
}

export async function deleteDraftAction(id: string) {
  return runAction(async () => {
    await deleteDraft(await requireActor(), id);
    revalidatePath("/manage/documents");
  }, "Draft deleted");
}

export async function duplicateDocumentAction(id: string) {
  return runAction(async () => duplicateDocument(await requireActor(), id), "Copy created");
}

export async function invoiceFromQuoteAction(quoteId: string, form: FormData) {
  return runAction(async () => createInvoiceFromQuote(await requireActor(), quoteId, { term: str(form, "term") ?? "full", percent: str(form, "percent") ? Number(str(form, "percent")) : undefined }));
}

export async function recordPaymentAction(invoiceId: string, currency: string, form: FormData) {
  return runAction(async () => {
    const amountMinor = parseMoney(str(form, "amount") ?? "", currency);
    if (!amountMinor || amountMinor <= 0) throw new AppError("Enter the amount received.", "INVALID", { amount: "Enter the amount received." });
    const method = str(form, "method") as (typeof PAYMENT_METHODS)[number];
    return recordPayment(await requireActor(), invoiceId, { amountMinor, occurredOn: str(form, "occurredOn") ?? "", method, reference: str(form, "reference"), note: str(form, "note") });
  }, "Payment recorded");
}

export async function receiptForPaymentAction(entryId: string) {
  return runAction(async () => createReceiptForPayment(await requireActor(), entryId));
}

export async function shareLinkAction(id: string, days: number) {
  return runAction(async () => createShareLink(await requireActor(), id, days));
}

export async function revokeShareLinkAction(linkId: string) {
  return runAction(async () => revokeShareLink(await requireActor(), linkId), "Link turned off");
}

export async function emailDocumentAction(id: string, form: FormData) {
  return runAction(async () => emailDocument(await requireActor(), id, { to: str(form, "to") ?? "", subject: str(form, "subject") ?? "", message: str(form, "message") ?? "" }), "Email sent");
}
