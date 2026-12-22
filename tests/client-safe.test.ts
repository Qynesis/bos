import { describe, expect, it } from "vitest";
import { clientSafeStudio } from "@/modules/documents/client-safe";
import { parseModel } from "@/modules/documents/model";
import { shoeStoreQuotation } from "@/modules/documents/fixtures";
import type { StudioDocument } from "@/modules/documents/queries";
import { clientSafeIntakeInput } from "@/modules/clients/schema";

const internalDoc = (): StudioDocument => ({
  id: "doc-1",
  kind: "QUOTATION",
  title: "Shoe store — low margin, push for upsell",
  number: "QYN-2026-1015",
  revision: 2,
  status: "ISSUED",
  clientId: "client-1",
  projectId: "project-1",
  createdById: "user-1",
  client: { id: "client-1", name: "Seven Plus Official", email: "owner@example.com", phone: "+8801000000000", whatsapp: "+8801000000001" },
  project: { id: "project-1", name: "Shoe store website", code: "SHOE" },
  source: { id: "doc-0", kind: "QUOTATION", number: "QYN-2026-1001" },
  derived: [{ id: "doc-2", kind: "INVOICE", number: "INV-1", status: "DRAFT", totalMinor: 100, title: "Internal invoice name" }],
  model: parseModel(shoeStoreQuotation(null)),
  issuedModel: null,
  issues: [{ id: "issue-1", revision: 2, issuedAt: "2026-11-21T05:00:00.000Z", issuedBy: "Rahim (sales)", totalMinor: 5000000 }],
  shareLinks: [{ id: "link-1", revision: 2, createdAt: "2026-11-21T05:00:00.000Z", expiresAt: null, revokedAt: null, viewCount: 3, lastViewedAt: null }],
  payments: [{ id: "pay-1", entryNo: 7, amountMinor: 1000000, occurredOn: "2026-11-25", method: "bKash", reference: "TX1", reversed: false, direction: "IN" }],
  receivedMinor: 1000000,
  showsPayments: true,
  totalMinor: 5000000,
  currency: "BDT",
  voidReason: "Old reason",
  acceptedAt: null,
  updatedAt: "2026-11-21T05:00:00.000Z",
  internal: { notes: "Cost is 60% of price" } as unknown as StudioDocument["internal"],
});

describe("client mode document", () => {
  const safe = clientSafeStudio(internalDoc());

  it("removes everything internal", () => {
    expect(safe.internal).toBeNull();
    expect(safe.payments).toEqual([]);
    expect(safe.receivedMinor).toBe(0);
    expect(safe.shareLinks).toEqual([]);
    expect(safe.derived).toEqual([]);
    expect(safe.source).toBeNull();
    expect(safe.voidReason).toBeNull();
    expect(safe.issues.every((i) => i.issuedBy === "")).toBe(true);
    expect(safe.client).toEqual({ id: "client-1", name: "Seven Plus Official", email: null, phone: null, whatsapp: null });
    expect(safe.project?.code).toBe("");
  });

  it("replaces the internal document name with a client-facing one", () => {
    expect(safe.title).toBe("Quotation for Seven Plus Official");
  });

  it("keeps what the client sees on paper", () => {
    expect(safe.number).toBe("QYN-2026-1015");
    expect(safe.totalMinor).toBe(5000000);
    expect(safe.model.clientName).toBe("Seven Plus Official");
  });

  it("leaks none of the internal strings anywhere in the result", () => {
    const json = JSON.stringify(safe);
    for (const s of ["low margin", "owner@example.com", "+8801000000000", "SHOE", "Rahim", "bKash", "Cost is 60%", "Internal invoice name", "Old reason"])
      expect(json, s).not.toContain(s);
  });
});

describe("client-safe intake form", () => {
  const base = { kind: "INDIVIDUAL", name: "Karim", phone: "01700000000", title: "Website", brief: "A shop" } as const;

  it("drops internal fields a client tries to send", () => {
    const out = clientSafeIntakeInput.parse({ ...base, internalNotes: "x", internalEstimate: 1, status: "ACCEPTED", clientId: "c" } as never);
    for (const k of ["internalNotes", "internalEstimate", "status", "clientId"]) expect(out).not.toHaveProperty(k);
  });

  it("rejects a filled honeypot", () => {
    expect(clientSafeIntakeInput.safeParse({ ...base, company_website: "spam.example" }).success).toBe(false);
  });

  it("asks organisations who to talk to", () => {
    const r = clientSafeIntakeInput.safeParse({ ...base, kind: "ORGANIZATION" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["contactName"]);
  });

  it("normalises email and rejects bad ones", () => {
    expect(clientSafeIntakeInput.parse({ ...base, email: " Karim@Example.COM " }).email).toBe("karim@example.com");
    expect(clientSafeIntakeInput.safeParse({ ...base, email: "not-an-email" }).success).toBe(false);
  });
});
