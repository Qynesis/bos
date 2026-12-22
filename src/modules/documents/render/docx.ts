import "server-only";
import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  type ITableCellBorders,
  type ParagraphChild,
} from "docx";
import { longDate } from "@/platform/lib/dates";
import { documentTotal, pricingColumnTotals, pricingTotals, sumColumn, termAmount, type Block, type DocumentModel } from "../model";
import { amount, blockExtras, boldRuns, makeResolver, money, richParts, type RenderContext, type Resolver } from "../resolve";
import type { PdfAssets, PdfImage } from "./pdf";

// Word measures in twips (1/20 pt) and half-points for font sizes.
const tw = (pt: number) => Math.round(pt * 20);
const hp = (pt: number) => Math.round(pt * 2);
const px = (pt: number) => Math.round((pt * 96) / 72);
const hex = (c: string) => c.replace("#", "").toUpperCase();
const ALIGN = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT } as const;

type Ctx = { m: DocumentModel; r: Resolver; a: PdfAssets; font: string; width: number };

function runs(text: string, size: number, opts: { bold?: boolean; color?: string } = {}): TextRun[] {
  return boldRuns(text).map((r) => new TextRun({ text: r.text, bold: opts.bold || r.bold, size: hp(size), color: opts.color }));
}

function image(img: PdfImage, widthPt: number, maxHeightPt?: number): ImageRun {
  const ratio = img.width && img.height ? img.height / img.width : 0.75;
  let w = widthPt;
  let h = widthPt * ratio;
  if (maxHeightPt && h > maxHeightPt) {
    h = maxHeightPt;
    w = h / ratio;
  }
  return new ImageRun({ type: img.format, data: img.data, transformation: { width: px(w), height: px(h) } });
}

const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const noBorders: ITableCellBorders = { top: none, bottom: none, left: none, right: none };

function heading(c: Ctx, b: Block): Paragraph[] {
  if (!b.title.trim()) return [];
  const t = c.r(b.title, blockExtras(b));
  return [
    new Paragraph({
      keepNext: true,
      spacing: { before: tw(13), after: tw(5) },
      children: [new TextRun({ text: c.m.theme.headingUppercase ? t.toUpperCase() : t, bold: true, size: hp(c.m.theme.headingSize) })],
    }),
  ];
}

function bullets(c: Ctx, items: string[]): Paragraph[] {
  return items.map(
    (it) =>
      new Paragraph({
        indent: { left: tw(18), hanging: tw(11) },
        spacing: { after: tw(1.2) },
        children: [new TextRun({ text: "•\t", size: hp(c.m.theme.tableSize) }), ...runs(c.r(it), c.m.theme.tableSize)],
        tabStops: [{ type: "left", position: tw(18) }],
      }),
  );
}

type Col = { label: string; width: number; align: "left" | "center" | "right" };

function grid(c: Ctx, cols: Col[], rows: { text: string; bold?: boolean }[][], total: { text: string }[] | null): Table {
  const t = c.m.theme;
  const sum = cols.reduce((a, x) => a + x.width, 0);
  const widths = cols.map((x) => Math.round((x.width / sum) * c.width));
  const line = { style: BorderStyle.SINGLE, size: 3, color: hex(t.border) };
  const borders: ITableCellBorders = { top: line, bottom: line, left: line, right: line };
  const cell = (text: string, i: number, o: { bold?: boolean; fill?: string; color?: string } = {}) =>
    new TableCell({
      width: { size: widths[i], type: WidthType.DXA },
      borders,
      verticalAlign: VerticalAlign.CENTER,
      margins: { left: tw(5), right: tw(5), top: tw(4), bottom: tw(4) },
      shading: o.fill ? { type: ShadingType.CLEAR, color: "auto", fill: hex(o.fill) } : undefined,
      children: [new Paragraph({ alignment: ALIGN[cols[i].align], children: runs(text, t.tableSize, { bold: o.bold, color: o.color }) })],
    });
  return new Table({
    width: { size: c.width, type: WidthType.DXA },
    columnWidths: widths,
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, children: cols.map((col, i) => cell(col.label, i, { bold: true, fill: t.accent, color: hex(t.accentText) })) }),
      ...rows.map((r) => new TableRow({ cantSplit: true, children: cols.map((_, i) => cell(r[i]?.text ?? "", i, { bold: r[i]?.bold })) })),
      ...(total ? [new TableRow({ cantSplit: true, children: cols.map((_, i) => cell(total[i]?.text ?? "", i, { bold: true, fill: t.totalFill })) })] : []),
    ],
  });
}

function block(c: Ctx, b: Block): (Paragraph | Table)[] {
  const t = c.m.theme;
  switch (b.type) {
    case "richText":
      return [
        ...heading(c, b),
        ...richParts(c.r(b.text)).flatMap((p) => (p.kind === "p" ? [new Paragraph({ spacing: { after: tw(4) }, children: runs(p.text, t.baseSize) })] : bullets(c, p.items))),
      ];
    case "table": {
      const cols = b.columns.map((x) => ({ label: c.r(x.label), width: x.width, align: x.align }));
      const rows = b.rows.map((row, i) => b.columns.map((x, ci) => ({ text: b.numbered && ci === 0 ? String(i + 1) : c.r(row.cells[x.id] ?? "") })));
      let total = null;
      if (b.total.show) {
        const s = b.total.sumColumn ? sumColumn(b, b.total.sumColumn) : null;
        total = b.columns.map((x) => ({ text: x.id === b.total.sumColumn && s !== null ? `${Number.isInteger(s) ? s : s.toFixed(1)}${b.total.suffix}` : c.r(b.total.cells[x.id] ?? "") }));
      }
      return [...heading(c, b), grid(c, cols, rows, total)];
    }
    case "pricing": {
      const T = pricingTotals(b);
      const L = b.labels;
      if (!b.showAmount) {
        // No money in this table (a timeline): item, scope and the extra columns; a Total row only for added-up columns.
        const sums = pricingColumnTotals(b);
        const plainCols: Col[] = [{ label: c.r(L.item), width: 0.75, align: "left" }, { label: c.r(L.description), width: 5, align: "left" }, ...b.columns.map((x) => ({ label: c.r(x.label), width: (x.width * 5) / 6, align: x.align }))];
        const plainRows = b.items.map((it, i) => [{ text: String(i + 1) }, { text: c.r(it.description) }, ...b.columns.map((x) => ({ text: c.r(it.cells[x.id] ?? "") }))]);
        const plainTotal = sums.some(Boolean) ? [{ text: "" }, { text: c.r(L.total) }, ...sums.map((text) => ({ text }))] : null;
        return [...heading(c, b), grid(c, plainCols, plainRows, plainTotal)];
      }
      const cols: Col[] = [
        { label: c.r(L.item), width: 0.75, align: "left" },
        { label: c.r(L.description), width: 5, align: "left" },
        // Extra columns are sized against the PDF's description width of 6.
        ...b.columns.map((x) => ({ label: c.r(x.label), width: (x.width * 5) / 6, align: x.align })),
        ...(b.showQty ? [{ label: c.r(L.qty), width: 0.6, align: "right" as const }, { label: c.r(L.unitPrice), width: 1, align: "right" as const }] : []),
        { label: c.r(L.amount), width: 1.3, align: "right" },
      ];
      const pad = [...b.columns.map(() => ({ text: "" })), ...(b.showQty ? [{ text: "" }, { text: "" }] : [])];
      const sums = [...pricingColumnTotals(b).map((text) => ({ text })), ...(b.showQty ? [{ text: "" }, { text: "" }] : [])];
      const rows: { text: string; bold?: boolean }[][] = b.items.map((it, i) => [
        { text: String(i + 1) },
        { text: c.r(it.description) },
        ...b.columns.map((x) => ({ text: c.r(it.cells[x.id] ?? "") })),
        ...(b.showQty ? [{ text: `${it.qty}${it.unit ? ` ${it.unit}` : ""}` }, { text: amount(c.m, it.unitPrice) }] : []),
        { text: amount(c.m, T.lines[i]?.amount ?? 0) },
      ]);
      const line = (label: string, v: number, bold = false) => [{ text: "" }, { text: label, bold }, ...pad, { text: amount(c.m, v), bold }];
      if (b.discount || b.tax) {
        rows.push(line(c.r(L.subtotal), T.subtotal, true));
        if (b.discount && T.discount) rows.push(line(b.discount.type === "percent" ? `${b.discount.label} (${b.discount.value}%)` : b.discount.label, -T.discount));
        if (b.tax && T.tax) rows.push(line(`${b.tax.label} (${b.tax.percent}%)`, T.tax));
      }
      let total = [{ text: "" }, { text: c.r(L.total) }, ...sums, { text: amount(c.m, T.total) }];
      if (b.adjustments.length) {
        rows.push(total.map((x) => ({ ...x, bold: true })));
        for (const a of b.adjustments) rows.push(line(c.r(a.label), a.amount));
        total = [{ text: "" }, { text: c.r(b.balanceLabel) }, ...pad, { text: amount(c.m, T.balance) }];
      }
      return [...heading(c, b), grid(c, cols, rows, total)];
    }
    case "paymentTerms": {
      const total = documentTotal(c.m);
      return [
        ...heading(c, b),
        ...bullets(
          c,
          b.items.map((x) => {
            const a = termAmount(x, total);
            return [c.r(x.label), a !== null ? `(${money(c.m, a)})` : "", c.r(x.text)].filter(Boolean).join(" ");
          }),
        ),
      ];
    }
    case "bullets":
      return [...heading(c, b), ...bullets(c, b.items.filter((x) => x.trim()))];
    case "closing":
      return [...heading(c, b), new Paragraph({ alignment: ALIGN[b.align], spacing: { before: tw(16) }, children: runs(c.r(b.text), t.baseSize, { bold: b.bold }) })];
    case "signatures": {
      if (!b.slots.length) return [];
      const cellsFor = b.slots.map((slot) => {
        const sig = slot.party === "COMPANY" && slot.signatoryId ? c.a.signatories.get(slot.signatoryId) : undefined;
        const img = slot.imageAssetId ? c.a.images.get(slot.imageAssetId) : sig?.image;
        const name = slot.name || sig?.name || "";
        const title = slot.title || sig?.title || "";
        const kids: Paragraph[] = [
          new Paragraph({ children: img ? [image(img, 170, slot.imageHeight)] : [new TextRun({ text: "", size: hp(t.tableSize) })], spacing: { before: img ? 0 : tw(36) } }),
          new Paragraph({ border: { top: { style: BorderStyle.SINGLE, size: 6, color: "000000", space: 2 } }, children: slot.label ? runs(c.r(slot.label), t.tableSize, { color: hex(t.muted) }) : [] }),
        ];
        if (name) kids.push(new Paragraph({ children: runs(c.r(name), t.tableSize, { bold: true }) }));
        if (title) kids.push(new Paragraph({ children: runs(c.r(title), t.tableSize) }));
        if (slot.showDate) kids.push(new Paragraph({ children: runs(`Date: ${slot.date ? c.r(slot.date) : name || img ? longDate(c.m.date) : ""}`, t.tableSize, { color: hex(t.muted) }) }));
        return kids;
      });
      const slotW = tw(170);
      const n = b.slots.length;
      // A one-row borderless table places the slots like the PDF (one slot follows the block alignment).
      const gap = n > 1 ? Math.max(0, Math.floor((c.width - slotW * n) / (n - 1))) : c.width - slotW;
      const cells: TableCell[] = [];
      const widths: number[] = [];
      const spacer = (w: number) => {
        widths.push(w);
        cells.push(new TableCell({ width: { size: w, type: WidthType.DXA }, borders: noBorders, children: [new Paragraph("")] }));
      };
      const slotCell = (kids: Paragraph[]) => {
        widths.push(slotW);
        cells.push(new TableCell({ width: { size: slotW, type: WidthType.DXA }, borders: noBorders, children: kids }));
      };
      if (n === 1) {
        if (b.align === "right") spacer(gap);
        if (b.align === "center") spacer(Math.floor(gap / 2));
        slotCell(cellsFor[0]);
        if (b.align === "left") spacer(gap);
        if (b.align === "center") spacer(Math.ceil(gap / 2));
      } else
        cellsFor.forEach((k, i) => {
          if (i) spacer(gap);
          slotCell(k);
        });
      return [
        ...heading(c, b),
        new Paragraph({ spacing: { before: tw(20) }, children: [] }),
        new Table({ width: { size: c.width, type: WidthType.DXA }, columnWidths: widths, borders: { ...noBorders, insideHorizontal: none, insideVertical: none }, rows: [new TableRow({ cantSplit: true, children: cells })] }),
      ];
    }
    case "spacer":
      return [new Paragraph({ spacing: { before: tw(b.height) }, children: [] })];
    case "pageBreak":
      return [new Paragraph({ children: [new PageBreak()] })];
    case "image": {
      const img = b.assetId ? c.a.images.get(b.assetId) : undefined;
      return img ? [new Paragraph({ alignment: ALIGN[b.align], spacing: { before: tw(8) }, children: [image(img, b.width)] })] : [];
    }
  }
}

function header(c: Ctx): (Paragraph | Table)[] {
  const h = c.m.header;
  const logo = h.logo.show && h.logo.assetId ? c.a.images.get(h.logo.assetId) : undefined;
  const text: Paragraph[] = [];
  const align = ALIGN[h.titleAlign];
  if (h.title) text.push(new Paragraph({ alignment: align, children: [new TextRun({ text: c.r(h.title), bold: true, size: hp(h.titleSize) })] }));
  if (h.showCompanyName && h.companyName) text.push(new Paragraph({ alignment: align, children: [new TextRun({ text: c.r(h.companyName), bold: true, size: hp(10.6) })] }));
  for (const l of h.lines.filter(Boolean)) text.push(new Paragraph({ alignment: align, children: [new TextRun({ text: c.r(l), size: hp(8.9), color: hex(c.m.theme.muted) })] }));
  if (!logo || h.logo.position === "center") {
    return [...(logo ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [image(logo, h.logo.width)] })] : []), ...text];
  }
  const logoW = tw(h.logo.width + 16);
  const logoCell = new TableCell({ width: { size: logoW, type: WidthType.DXA }, borders: noBorders, children: [new Paragraph({ children: [image(logo, h.logo.width)] })] });
  const textCell = new TableCell({ width: { size: c.width - logoW, type: WidthType.DXA }, borders: noBorders, verticalAlign: VerticalAlign.CENTER, children: text.length ? text : [new Paragraph("")] });
  const cells = h.logo.position === "right" ? [textCell, logoCell] : [logoCell, textCell];
  return [
    new Table({
      width: { size: c.width, type: WidthType.DXA },
      columnWidths: h.logo.position === "right" ? [c.width - logoW, logoW] : [logoW, c.width - logoW],
      borders: { ...noBorders, insideHorizontal: none, insideVertical: none },
      rows: [new TableRow({ children: cells })],
    }),
  ];
}

function meta(c: Ctx): Paragraph[] {
  const { left, right, rules } = c.m.meta;
  const n = Math.max(left.length, right.length);
  if (!n) return [];
  const rule = { style: BorderStyle.SINGLE, size: 6, color: hex(c.m.theme.accent), space: 4 };
  const out: Paragraph[] = [];
  for (let i = 0; i < n; i++) {
    const children: ParagraphChild[] = [];
    const l = left[i];
    const r = right[i];
    if (l) children.push(...(l.label ? [new TextRun({ text: `${c.r(l.label)}: `, bold: true, size: hp(c.m.theme.baseSize) })] : []), new TextRun({ text: c.r(l.value), size: hp(c.m.theme.baseSize) }));
    if (r) children.push(new TextRun({ text: "\t" }), ...(r.label ? [new TextRun({ text: `${c.r(r.label)}: `, bold: true, size: hp(c.m.theme.baseSize) })] : []), new TextRun({ text: c.r(r.value), size: hp(c.m.theme.baseSize) }));
    out.push(
      new Paragraph({
        tabStops: [{ type: "right", position: c.width }],
        spacing: { before: i === 0 ? tw(12) : tw(2), after: tw(2) },
        border: rules ? { ...(i === 0 ? { top: rule } : {}), ...(i === n - 1 ? { bottom: rule } : {}) } : undefined,
        children,
      }),
    );
  }
  return out;
}

export async function renderDocx(m: DocumentModel, ctx: RenderContext, assets: PdfAssets): Promise<Buffer> {
  const pageW = m.page.size === "A4" ? 595.28 : 612;
  const pageH = m.page.size === "A4" ? 841.89 : 792;
  const c: Ctx = { m, r: makeResolver(m, ctx), a: assets, font: m.theme.font === "Times-Roman" ? "Times New Roman" : "Arial", width: tw(pageW - m.page.margin * 2) };
  const children: (Paragraph | Table)[] = [...header(c), ...meta(c)];
  for (const b of m.blocks) if (!b.hidden) children.push(...block(c, b));
  if (m.footer.text) children.push(new Paragraph({ spacing: { before: tw(20) }, children: runs(c.r(m.footer.text), 7.5, { color: hex(m.theme.muted) }) }));
  const doc = new Document({
    creator: `${ctx.company} BOS`,
    title: `${c.r(m.header.title)} ${ctx.number ?? "draft"}`,
    styles: { default: { document: { run: { font: c.font, size: hp(m.theme.baseSize) }, paragraph: { spacing: { line: 252 } } } } },
    sections: [
      {
        properties: {
          page: {
            size: { width: tw(pageW), height: tw(pageH) },
            margin: { top: tw(40), bottom: tw(44), left: tw(m.page.margin), right: tw(m.page.margin) },
          },
        },
        children,
      },
    ],
  });
  return Packer.toBuffer(doc);
}
