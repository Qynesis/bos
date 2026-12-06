import { describe, expect, it } from "vitest";
import { GENESIS_HASH, canonical, chainHash, type LedgerWrite } from "@/modules/finance/ledger";

const entry: LedgerWrite = {
  kind: "INCOME",
  direction: "IN",
  amountMinor: 2_250_000n,
  currency: "BDT",
  categoryId: "cat-advance",
  occurredOn: new Date("2026-12-07T00:00:00Z"),
  documentId: "doc-1",
  method: "BANK",
  reference: "TRX-88231",
  description: "Payment for INV-2026-0001",
  createdById: "user-1",
};

describe("ledger hash chain", () => {
  it("is deterministic", () => {
    expect(chainHash(GENESIS_HASH, entry)).toBe(chainHash(GENESIS_HASH, { ...entry }));
    expect(chainHash(GENESIS_HASH, entry)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("changes when any covered field changes (tampering is detectable)", () => {
    const base = chainHash(GENESIS_HASH, entry);
    expect(chainHash(GENESIS_HASH, { ...entry, amountMinor: 2_250_001n })).not.toBe(base);
    expect(chainHash(GENESIS_HASH, { ...entry, reference: "TRX-0" })).not.toBe(base);
    expect(chainHash(GENESIS_HASH, { ...entry, occurredOn: new Date("2026-12-08T00:00:00Z") })).not.toBe(base);
  });

  it("links each entry to the previous hash", () => {
    const first = chainHash(GENESIS_HASH, entry);
    expect(chainHash(first, entry)).not.toBe(first);
  });

  it("treats missing optional fields as null, so stored rows hash the same as new writes", () => {
    expect(canonical({ ...entry, projectId: undefined })).toBe(canonical({ ...entry, projectId: null }));
  });
});
