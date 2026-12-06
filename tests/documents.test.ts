import { describe, expect, it } from "vitest";
import { documentTotal, parseModel, termAmount } from "@/modules/documents/model";
import { fileName, makeResolver, richParts, boldRuns } from "@/modules/documents/resolve";
import { shoeStoreQuotation } from "@/modules/documents/fixtures";

const ctx = { number: "QYN-2026-1015", revision: 1, company: "Qynesis", draft: false };

describe("document model", () => {
  const m = parseModel(shoeStoreQuotation(null));

  it("totals the ShoeStore quotation like the paper original (BDT 17,000)", () => {
    expect(m.currency).toBe("BDT");
    expect(documentTotal(m)).toBe(1_700_000);
  });

  it("works out payment-term amounts from percentages or fixed amounts", () => {
    expect(termAmount({ percent: 50, fixed: null }, 1_700_000)).toBe(850_000);
    expect(termAmount({ percent: null, fixed: 300_000 }, 1_700_000)).toBe(300_000);
  });

  it("fills placeholders", () => {
    const r = makeResolver(m, ctx);
    expect(r("Quotation {number} for {client}")).toBe(`Quotation QYN-2026-1015 for ${m.clientName}`);
    expect(r("{total}")).toContain("17,000");
  });

  it("names files the way Qynesis names them by hand", () => {
    expect(fileName("Quotation", ctx, m, "pdf")).toMatch(/^Qynesis_Quotation_.+_QYN-2026-1015\.pdf$/);
  });

  it("reads **bold** and bullet lines from plain text", () => {
    expect(boldRuns("a **b** c")).toEqual([
      { text: "a ", bold: false },
      { text: "b", bold: true },
      { text: " c", bold: false },
    ]);
    expect(richParts("Intro line\n- one\n- two")).toEqual([
      { kind: "p", text: "Intro line" },
      { kind: "ul", items: ["one", "two"] },
    ]);
  });
});
