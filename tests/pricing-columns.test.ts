import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { shoeStoreQuotation } from "@/modules/documents/fixtures";
import { documentTotal, parseModel, pricingColumnTotals, type Block } from "@/modules/documents/model";
import { blockExtras } from "@/modules/documents/resolve";
import { renderPdf } from "@/modules/documents/render/pdf";
import { renderDocx } from "@/modules/documents/render/docx";

type Pricing = Extract<Block, { type: "pricing" }>;
const ctx = { number: "INV-2026-0001", revision: 1, company: "Qynesis", draft: false };
const assets = { images: new Map(), signatories: new Map() };

/** The ShoeStore quotation with Days and Key work columns on its pricing table. */
function withColumns() {
  const m = parseModel(shoeStoreQuotation(null));
  const p = m.blocks.find((b): b is Pricing => b.type === "pricing")!;
  p.title = "Timeline ({sum} days)";
  p.columns = [
    { id: "work", label: "Key work", width: 3, align: "left", sum: false, suffix: "" },
    { id: "days", label: "Days", width: 1.2, align: "center", sum: true, suffix: " days" },
  ];
  p.items.forEach((it, i) => (it.cells = { work: `Phase ${i + 1} work`, days: String((i + 1) * 5) }));
  return { m, p };
}

/** One file out of a zip (a .docx), read through its central directory. */
function unzip(zip: Buffer, name: string): string {
  for (let i = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])), at = zip.readUInt32LE(i + 16), n = zip.readUInt16LE(i + 10); n > 0; n--) {
    const method = zip.readUInt16LE(at + 10), size = zip.readUInt32LE(at + 20), nameLen = zip.readUInt16LE(at + 28);
    const next = at + 46 + nameLen + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
    if (zip.toString("utf8", at + 46, at + 46 + nameLen) === name) {
      const local = zip.readUInt32LE(at + 42);
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + size);
      return (method === 8 ? inflateRawSync(data) : data).toString("utf8");
    }
    at = next;
  }
  throw new Error(`${name} not in the zip`);
}

async function pdfText(buf: Buffer) {
  const doc = await getDocument({ data: new Uint8Array(buf), verbosity: 0 }).promise;
  let out = "";
  for (let i = 1; i <= doc.numPages; i++) out += (await (await doc.getPage(i)).getTextContent()).items.map((x) => ("str" in x ? x.str : "")).join(" ") + "\n";
  return out;
}

describe("pricing table columns", () => {
  it("loads documents saved before columns existed", () => {
    const raw = shoeStoreQuotation(null);
    const m = parseModel(raw);
    const p = m.blocks.find((b): b is Pricing => b.type === "pricing")!;
    expect(p.columns).toEqual([]);
    expect(p.items.every((i) => JSON.stringify(i.cells) === "{}")).toBe(true);
  });

  it("adds up a column for the Total row and the heading, and leaves the money alone", () => {
    const { m, p } = withColumns();
    const before = documentTotal(parseModel(shoeStoreQuotation(null)));
    const days = p.items.reduce((a, _, i) => a + (i + 1) * 5, 0);
    expect(pricingColumnTotals(p)).toEqual(["", `${days} days`]);
    expect(blockExtras(p)).toEqual({ sum: String(days) });
    expect(documentTotal(m)).toBe(before);
  });

  it("prints the columns, their cells and the sum in the PDF and the Word file", async () => {
    const { m, p } = withColumns();
    const days = p.items.reduce((a, _, i) => a + (i + 1) * 5, 0);
    const pdf = await pdfText(await renderPdf(m, ctx, assets));
    for (const s of ["Key work", "Days", "Phase 1 work", `${days} days`]) expect(pdf).toContain(s);
    expect(pdf.toUpperCase()).toContain(`TIMELINE (${days} DAYS)`);
    const xml = unzip(await renderDocx(m, ctx, assets), "word/document.xml");
    const text = [...xml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((x) => x[1]).join(" ");
    for (const s of ["Key work", "Days", "Phase 1 work", `${days} days`]) expect(text).toContain(s);
  });

  it("leaves the Amount column out of a timeline; the money comes from the table that has it", async () => {
    const { m, p } = withColumns();
    expect(p.showAmount).toBe(true);
    const before = documentTotal(parseModel(shoeStoreQuotation(null)));
    const days = p.items.reduce((a, _, i) => a + (i + 1) * 5, 0);
    const timeline: Pricing = { ...structuredClone(p), id: "timeline", showAmount: false };
    m.blocks.splice(m.blocks.indexOf(p), 0, timeline);
    expect(documentTotal(m)).toBe(before);

    m.blocks = m.blocks.filter((b) => b !== p);
    expect(documentTotal(m)).toBe(0);
    const pdf = await pdfText(await renderPdf(m, ctx, assets));
    for (const s of ["Key work", "Days", "Phase 1 work", `${days} days`]) expect(pdf).toContain(s);
    expect(pdf).not.toContain("Amount (");
    const xml = unzip(await renderDocx(m, ctx, assets), "word/document.xml");
    const text = [...xml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((x) => x[1]).join(" ");
    expect(text).toContain(`${days} days`);
    expect(text).not.toContain("Amount (");
  });
});
