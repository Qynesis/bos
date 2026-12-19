import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";
import { shoeStoreQuotation } from "@/modules/documents/fixtures";
import { parseModel } from "@/modules/documents/model";
import { renderPdf } from "@/modules/documents/render/pdf";
import type { ReportEntry, ResearchReport } from "@/modules/research/report/model";
import { renderReportPdf } from "@/modules/research/report/pdf";

/** Every piece of text with its height above the foot of the page, page by page. */
async function pages(pdf: Buffer) {
  const doc = await getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise;
  return Promise.all(
    Array.from({ length: doc.numPages }, async (_, i) => {
      const { items } = await (await doc.getPage(i + 1)).getTextContent();
      return items.flatMap((x) => ("str" in x && x.str.trim() ? [{ text: x.str, y: x.transform[5] as number }] : []));
    }),
  );
}

/** The footer is at the foot of every page and nothing else runs into it. */
function expectFooters(all: Awaited<ReturnType<typeof pages>>, expected: (n: number) => string) {
  all.forEach((page, i) => {
    const footer = page.find((x) => x.text === expected(i + 1));
    expect(footer, `page ${i + 1}`).toBeDefined();
    expect(footer!.y).toBeGreaterThan(15);
    expect(footer!.y).toBeLessThan(40);
    expect(page.filter((x) => x.y < 45 && x.y !== footer!.y)).toEqual([]);
  });
}

describe("long PDFs", () => {
  const at = new Date("2026-12-19T06:00:00Z");
  const entry = (no: string, x: Partial<ReportEntry> = {}): ReportEntry => ({ byId: "a", no, id: no, title: `Entry ${no}`, by: "Maruf", at, body: "Talked to **14 shops**.\n- one\n- two", formulas: null, url: null, images: [], files: [], discussion: [], ...x });
  const formulas = "cost_order = minutes * price_minute\nprofit >= 0 -> orders >= 1200\na = b\nc = d";
  // The count of posts before the formulas shifts them down the page, so one of these lands on every kind of page end.
  const report = (before: number): ResearchReport => ({
    company: "Qynesis", name: "Voice ordering", code: "VOICE", summary: "Can a shop take orders by voice?", final: false, outcome: null, startOn: at, targetOn: null, generatedAt: at, people: [], totalPoints: 0, stats: [], milestones: [], tasks: [],
    sections: [
      { no: 1, kind: "REMARK", title: "Remarks", entries: Array.from({ length: before }, (_, i) => entry(`1.${i + 1}`)) },
      { no: 2, kind: "MATH", title: "Mathematical analysis", entries: Array.from({ length: 9 }, (_, i) => entry(`2.${i + 1}`, { formulas })) },
    ],
  });

  it.each([1, 3, 5, 7, 9])("research report with %i remarks first: footers in place, formulas under their own heading", async (before) => {
    const all = await pages(await renderReportPdf(report(before)));
    expect(all.length).toBeGreaterThan(2);
    expectFooters(all, (n) => `Page ${n} of ${all.length}`);
    for (const page of all) {
      const headings = page.filter((x) => /^2\.\d$/.test(x.text)).length;
      expect(page.filter((x) => x.text.startsWith("profit")).length).toBe(headings);
    }
  });

  it("quotation: footers in place", async () => {
    const m = shoeStoreQuotation(null);
    const long = Array.from({ length: 12 }, (_, i) => ({ id: `long${i}`, type: "richText" as const, title: `Part ${i}`, text: "The shop sells shoes in three branches. ".repeat(40) }));
    const model = parseModel({ ...m, blocks: [...(m.blocks ?? []), ...long], footer: { text: "Qynesis", pageNumbers: true } });
    const all = await pages(await renderPdf(model, { number: "QYN-2026-1015", revision: 1, company: "Qynesis", draft: false }, { images: new Map(), signatories: new Map() }));
    expect(all.length).toBeGreaterThan(2);
    expectFooters(all, (n) => `Page ${n} of ${all.length}`);
  });
});
