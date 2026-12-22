import type { DocumentKind } from "@/generated/prisma/client";
import type { StudioDocument } from "./queries";

export const kindLabel: Record<DocumentKind, string> = { QUOTATION: "Quotation", INVOICE: "Invoice", RECEIPT: "Money receipt" };

/**
 * The studio document as client mode may see it: costs and margins, internal notes, payments, share links, who issued
 * it, related documents, contact details and the internal document name are removed. Pure, so it is unit-tested.
 */
export function clientSafeStudio(d: StudioDocument): StudioDocument {
  return {
    ...d,
    title: `${kindLabel[d.kind]}${d.model.clientName ? ` for ${d.model.clientName}` : ""}`,
    client: d.client ? { id: d.client.id, name: d.client.name, email: null, phone: null, whatsapp: null } : null,
    project: d.project ? { id: d.project.id, name: d.project.name, code: "" } : null,
    source: null,
    derived: [],
    issues: d.issues.map((i) => ({ ...i, issuedBy: "" })),
    shareLinks: [],
    payments: [],
    receivedMinor: 0,
    showsPayments: false,
    voidReason: null,
    internal: null,
  };
}
