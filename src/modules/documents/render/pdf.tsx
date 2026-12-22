/* eslint-disable jsx-a11y/alt-text -- react-pdf <Image> renders into a PDF, not HTML; it has no alt attribute. */
import "server-only";
import path from "node:path";
import { Document, Font, Image, Page, Text, View, renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import { longDate } from "@/platform/lib/dates";
import { pricingColumnTotals, pricingTotals, sumColumn, termAmount, documentTotal, type Block, type DocumentModel } from "../model";
import { amount, blockExtras, boldRuns, makeResolver, money, richParts, type RenderContext, type Resolver } from "../resolve";

export type PdfImage = { data: Buffer; format: "png" | "jpg"; width?: number | null; height?: number | null };
export type PdfSignatory = { name: string; title: string; image: PdfImage | null };
export type PdfAssets = { images: Map<string, PdfImage>; signatories: Map<string, PdfSignatory> };

type Style = Exclude<NonNullable<React.ComponentProps<typeof View>["style"]>, readonly unknown[]>;

/** react-pdf resolves a unitless lineHeight against its own default size, so always give both in points. */
const lh = (size: number, factor = 1.12): Style => ({ fontSize: size, lineHeight: `${(size * factor).toFixed(2)}pt` });

let fontsReady = false;
export function registerFonts() {
  if (fontsReady) return;
  const dir = path.join(process.cwd(), "public", "fonts");
  Font.register({
    family: "Arimo",
    fonts: [
      { src: path.join(dir, "Arimo-400.ttf") },
      { src: path.join(dir, "Arimo-400i.ttf"), fontStyle: "italic" },
      { src: path.join(dir, "Arimo-700.ttf"), fontWeight: 700 },
      { src: path.join(dir, "Arimo-700i.ttf"), fontWeight: 700, fontStyle: "italic" },
    ],
  });
  Font.register({
    family: "NotoSansBengali",
    // Bengali has no italic; the upright letters stand in so italic text can fall back to this family.
    fonts: (["normal", "italic"] as const).flatMap((fontStyle) => [
      { src: path.join(dir, "NotoSansBengali-400.ttf"), fontStyle },
      { src: path.join(dir, "NotoSansBengali-700.ttf"), fontStyle, fontWeight: 700 },
    ]),
  });
  // Documents are business text: never hyphenate words across lines.
  Font.registerHyphenationCallback((word) => [word]);
  fontsReady = true;
}

type S = { m: DocumentModel; ctx: RenderContext; r: Resolver; a: PdfAssets; family: string | string[] };

function Runs({ text, style }: { text: string; style?: Style }) {
  return (
    <Text style={style}>
      {boldRuns(text).map((run, i) => (
        <Text key={i} style={run.bold ? { fontWeight: 700 } : undefined}>
          {run.text}
        </Text>
      ))}
    </Text>
  );
}

function Heading({ s, b }: { s: S; b: Block }) {
  if (!b.title.trim()) return null;
  const text = s.r(b.title, blockExtras(b));
  return (
    <Text minPresenceAhead={40} style={{ ...lh(s.m.theme.headingSize, 1.15), fontWeight: 700, marginTop: 13, marginBottom: 5, textTransform: s.m.theme.headingUppercase ? "uppercase" : "none" }}>
      {text}
    </Text>
  );
}

function BulletList({ s, items }: { s: S; items: string[] }) {
  return (
    <View>
      {items.map((it, i) => (
        <View key={i} wrap={false} style={{ flexDirection: "row", marginBottom: 1 }}>
          <Text style={{ ...lh(s.m.theme.tableSize, 1.18), width: 18, paddingLeft: 7 }}>•</Text>
          <Runs text={s.r(it)} style={{ ...lh(s.m.theme.tableSize, 1.18), flex: 1 }} />
        </View>
      ))}
    </View>
  );
}

// ───────── tables ─────────

type Col = { label: string; width: number; align: "left" | "center" | "right"; fixed?: number };
type Cell = { text: string; bold?: boolean };

function Grid({ s, cols, rows, total }: { s: S; cols: Col[]; rows: Cell[][]; total?: Cell[] | null }) {
  const t = s.m.theme;
  const border = { borderColor: t.border, borderStyle: "solid" as const };
  const cellBox = (c: Col, last: boolean): Style => ({
    ...(c.fixed ? { width: c.fixed } : { flexGrow: c.width, flexBasis: 0 }),
    paddingHorizontal: 5,
    paddingVertical: 4,
    justifyContent: "center",
    textAlign: c.align,
    ...(last ? {} : { borderRightWidth: 0.35, ...border }),
  });
  return (
    <View style={{ borderLeftWidth: 0.35, borderRightWidth: 0.35, borderBottomWidth: 0.35, borderLeftColor: t.border, borderRightColor: t.border, borderBottomColor: t.border, borderStyle: "solid" }}>
      <View fixed={false} wrap={false} style={{ flexDirection: "row", backgroundColor: t.accent, color: t.accentText, fontWeight: 700 }}>
        {cols.map((c, i) => (
          <View key={i} style={{ ...cellBox(c, true), paddingVertical: 4.5 }}>
            <Text style={lh(t.tableSize, 1.15)}>{c.label}</Text>
          </View>
        ))}
      </View>
      {rows.map((row, ri) => (
        <View key={ri} wrap={false} style={{ flexDirection: "row", borderTopWidth: ri === 0 ? 0 : 0.35, ...border, minHeight: 19 }}>
          {cols.map((c, ci) => (
            <View key={ci} style={cellBox(c, ci === cols.length - 1)}>
              <Runs text={row[ci]?.text ?? ""} style={{ ...lh(t.tableSize, 1.15), ...(row[ci]?.bold ? { fontWeight: 700 } : {}) }} />
            </View>
          ))}
        </View>
      ))}
      {total && (
        <View wrap={false} style={{ flexDirection: "row", borderTopWidth: 0.35, ...border, backgroundColor: t.totalFill, fontWeight: 700, minHeight: 19 }}>
          {cols.map((c, ci) => (
            <View key={ci} style={cellBox(c, ci === cols.length - 1)}>
              <Text style={lh(t.tableSize, 1.15)}>{total[ci]?.text ?? ""}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function TableBlockView({ s, b }: { s: S; b: Extract<Block, { type: "table" }> }) {
  const cols: Col[] = b.columns.map((c) => ({ label: s.r(c.label), width: c.width, align: c.align }));
  const rows: Cell[][] = b.rows.map((row, i) => b.columns.map((c, ci) => ({ text: b.numbered && ci === 0 ? String(i + 1) : s.r(row.cells[c.id] ?? "") })));
  let total: Cell[] | null = null;
  if (b.total.show) {
    const sum = b.total.sumColumn ? sumColumn(b, b.total.sumColumn) : null;
    total = b.columns.map((c) => ({
      text: c.id === b.total.sumColumn && sum !== null ? `${Number.isInteger(sum) ? sum : sum.toFixed(1)}${b.total.suffix}` : s.r(b.total.cells[c.id] ?? ""),
    }));
  }
  return <Grid s={s} cols={cols} rows={rows} total={total} />;
}

function PricingView({ s, b }: { s: S; b: Extract<Block, { type: "pricing" }> }) {
  const t = pricingTotals(b);
  const L = b.labels;
  if (!b.showAmount) {
    // No money in this table (a timeline): item, scope and the extra columns; a Total row only for added-up columns.
    const sums = pricingColumnTotals(b);
    const plainCols: Col[] = [{ label: s.r(L.item), width: 1, align: "left", fixed: 48 }, { label: s.r(L.description), width: 6, align: "left" }, ...b.columns.map((c) => ({ label: s.r(c.label), width: c.width, align: c.align }))];
    const plainRows: Cell[][] = b.items.map((it, i) => [{ text: String(i + 1) }, { text: s.r(it.description) }, ...b.columns.map((c) => ({ text: s.r(it.cells[c.id] ?? "") }))]);
    const plainTotal = sums.some(Boolean) ? [{ text: "" }, { text: s.r(L.total) }, ...sums.map((text) => ({ text }))] : null;
    return <Grid s={s} cols={plainCols} rows={plainRows} total={plainTotal} />;
  }
  const cols: Col[] = [
    { label: s.r(L.item), width: 1, align: "left", fixed: 48 },
    { label: s.r(L.description), width: 6, align: "left" },
    ...b.columns.map((c) => ({ label: s.r(c.label), width: c.width, align: c.align })),
    ...(b.showQty ? [{ label: s.r(L.qty), width: 1, align: "right" as const, fixed: 46 }, { label: s.r(L.unitPrice), width: 1, align: "right" as const, fixed: 72 }] : []),
    { label: s.r(L.amount), width: 1, align: "right", fixed: b.showQty ? 92 : 116 },
  ];
  const rows: Cell[][] = b.items.map((it, i) => [
    { text: String(i + 1) },
    { text: s.r(it.description) },
    ...b.columns.map((c) => ({ text: s.r(it.cells[c.id] ?? "") })),
    ...(b.showQty ? [{ text: `${it.qty}${it.unit ? ` ${it.unit}` : ""}` }, { text: amount(s.m, it.unitPrice) }] : []),
    { text: amount(s.m, t.lines[i]?.amount ?? 0) },
  ]);
  const pad = [...b.columns.map(() => ({ text: "" })), ...(b.showQty ? [{ text: "" }, { text: "" }] : [])];
  const line = (label: string, minor: number, bold = false): Cell[] => [{ text: "" }, { text: label, bold }, ...pad, { text: amount(s.m, minor), bold }];
  // The Total row also carries the added-up columns ("60 days").
  const sums = [...pricingColumnTotals(b).map((text) => ({ text })), ...(b.showQty ? [{ text: "" }, { text: "" }] : [])];
  if (b.discount || b.tax) {
    rows.push(line(s.r(L.subtotal), t.subtotal, true));
    if (b.discount && t.discount) rows.push(line(b.discount.type === "percent" ? `${b.discount.label} (${b.discount.value}%)` : b.discount.label, -t.discount));
    if (b.tax && t.tax) rows.push(line(`${b.tax.label} (${b.tax.percent}%)`, t.tax));
  }
  const hasAdj = b.adjustments.length > 0;
  const total: Cell[] = [{ text: "" }, { text: s.r(L.total) }, ...sums, { text: amount(s.m, t.total) }];
  if (!hasAdj) return <Grid s={s} cols={cols} rows={rows} total={total} />;
  rows.push(total.map((c) => ({ ...c, bold: true })));
  for (const adj of b.adjustments) rows.push(line(s.r(adj.label), adj.amount));
  return <Grid s={s} cols={cols} rows={rows} total={[{ text: "" }, { text: s.r(b.balanceLabel) }, ...pad, { text: amount(s.m, t.balance) }]} />;
}

/** Fits a signature image into `height` pt (never wider than the 170 pt slot), keeping its proportions. */
function signatureBox(img: PdfImage, height: number) {
  const ratio = img.width && img.height ? img.width / img.height : 3;
  const w = Math.min(170, height * ratio);
  return { width: w, height: w / ratio, marginBottom: 1 };
}

function SignaturesView({ s, b }: { s: S; b: Extract<Block, { type: "signatures" }> }) {
  const slots = b.slots;
  if (!slots.length) return null;
  const flexAlign = ({ left: "flex-start", center: "center", right: "flex-end" } as const)[b.align];
  const justify = b.layout === "row" ? (slots.length === 1 ? flexAlign : "space-between") : undefined;
  return (
    <View wrap={false} style={{ marginTop: 26, flexDirection: b.layout === "row" ? "row" : "column", justifyContent: justify, alignItems: b.layout === "stack" ? flexAlign : undefined, gap: 18 }}>
      {slots.map((slot) => {
        const sig = slot.party === "COMPANY" && slot.signatoryId ? s.a.signatories.get(slot.signatoryId) : undefined;
        const img = slot.imageAssetId ? s.a.images.get(slot.imageAssetId) : sig?.image;
        const name = slot.name || sig?.name || "";
        const title = slot.title || sig?.title || "";
        return (
          <View key={slot.id} style={{ width: 170, ...lh(s.m.theme.tableSize, 1.2) }}>
            {/* The image sits on the line: bottom-aligned in a box as tall as the chosen size (blank line when none). */}
            <View style={{ height: Math.max(46, slot.imageHeight + 2), justifyContent: "flex-end", alignItems: "flex-start" }}>
              {img && <Image src={{ data: img.data, format: img.format }} style={signatureBox(img, slot.imageHeight)} />}
            </View>
            <View style={{ borderTopWidth: 0.6, borderColor: "#000000", borderStyle: "solid", paddingTop: 3 }}>
              {slot.label && <Text style={{ color: s.m.theme.muted }}>{s.r(slot.label)}</Text>}
              {name && <Text style={{ fontWeight: 700, marginTop: 1 }}>{s.r(name)}</Text>}
              {title && <Text>{s.r(title)}</Text>}
              {slot.showDate && <Text style={{ color: s.m.theme.muted, marginTop: 1 }}>Date: {slot.date ? s.r(slot.date) : name || img ? longDate(s.m.date) : ""}</Text>}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function BlockView({ s, b }: { s: S; b: Block }) {
  switch (b.type) {
    case "richText":
      return (
        <View>
          <Heading s={s} b={b} />
          {richParts(s.r(b.text)).map((p, i) =>
            p.kind === "p" ? <Runs key={i} text={p.text} style={{ ...lh(s.m.theme.baseSize, 1.1), marginBottom: 4 }} /> : <BulletList key={i} s={s} items={p.items} />,
          )}
        </View>
      );
    case "table":
      return (
        <View>
          <Heading s={s} b={b} />
          <TableBlockView s={s} b={b} />
        </View>
      );
    case "pricing":
      return (
        <View>
          <Heading s={s} b={b} />
          <PricingView s={s} b={b} />
        </View>
      );
    case "paymentTerms": {
      const total = documentTotal(s.m);
      const items = b.items.map((t) => {
        const amt = termAmount(t, total);
        return [s.r(t.label), amt !== null ? `(${money(s.m, amt)})` : "", s.r(t.text)].filter(Boolean).join(" ");
      });
      return (
        <View>
          <Heading s={s} b={b} />
          <BulletList s={s} items={items} />
        </View>
      );
    }
    case "bullets":
      return (
        <View>
          <Heading s={s} b={b} />
          <BulletList s={s} items={b.items.filter((x) => x.trim())} />
        </View>
      );
    case "closing":
      return (
        <View wrap={false} style={{ marginTop: 16 }}>
          <Heading s={s} b={b} />
          <Runs text={s.r(b.text)} style={{ ...lh(s.m.theme.baseSize), textAlign: b.align, fontWeight: b.bold ? 700 : 400 }} />
        </View>
      );
    case "signatures":
      return (
        <View>
          <Heading s={s} b={b} />
          <SignaturesView s={s} b={b} />
        </View>
      );
    case "spacer":
      return <View style={{ height: b.height }} />;
    case "pageBreak":
      return <View break />;
    case "image": {
      const img = b.assetId ? s.a.images.get(b.assetId) : undefined;
      if (!img) return null;
      return (
        <View style={{ alignItems: ({ left: "flex-start", center: "center", right: "flex-end" } as const)[b.align], marginTop: 8 }}>
          <Image src={{ data: img.data, format: img.format }} style={{ width: b.width }} />
        </View>
      );
    }
  }
}

function Header({ s }: { s: S }) {
  const h = s.m.header;
  const logo = h.logo.show && h.logo.assetId ? s.a.images.get(h.logo.assetId) : undefined;
  const logoEl = logo && <Image src={{ data: logo.data, format: logo.format }} style={{ width: h.logo.width }} />;
  const textAlign = h.titleAlign;
  const titleBlock = (
    <View style={{ flex: 1, textAlign, paddingTop: logo && h.logo.position !== "center" ? 14 : 0 }}>
      {h.title && <Text style={{ ...lh(h.titleSize, 1.15), fontWeight: 700 }}>{s.r(h.title)}</Text>}
      {h.showCompanyName && h.companyName && <Text style={{ ...lh(10.6, 1.2), fontWeight: 700 }}>{s.r(h.companyName)}</Text>}
      {h.lines.filter(Boolean).map((l, i) => (
        <Text key={i} style={{ ...lh(8.9, 1.2), color: s.m.theme.muted }}>
          {s.r(l)}
        </Text>
      ))}
    </View>
  );
  if (h.logo.position === "center") {
    return (
      <View style={{ alignItems: "center" }}>
        {logoEl}
        <View style={{ marginTop: 8, width: "100%" }}>{titleBlock}</View>
      </View>
    );
  }
  return (
    <View style={{ flexDirection: h.logo.position === "right" ? "row-reverse" : "row", alignItems: "flex-start", gap: 16 }}>
      {logoEl}
      {titleBlock}
    </View>
  );
}

function Meta({ s }: { s: S }) {
  const { left, right, rules } = s.m.meta;
  const n = Math.max(left.length, right.length);
  if (!n) return null;
  const rule = { borderColor: s.m.theme.accent, borderStyle: "solid" as const, borderTopWidth: 0.7 };
  const field = (f: { label: string; value: string } | undefined, align: "left" | "right") =>
    f ? (
      <Text style={{ ...lh(s.m.theme.baseSize, 1.15), textAlign: align, flex: 1 }}>
        {f.label && <Text style={{ fontWeight: 700 }}>{s.r(f.label)}: </Text>}
        {s.r(f.value)}
      </Text>
    ) : (
      <Text style={{ flex: 1 }} />
    );
  return (
    <View style={{ marginTop: 12, paddingVertical: 4, ...(rules ? rule : {}), ...(rules ? { borderBottomWidth: 0.7, borderBottomColor: s.m.theme.accent } : {}) }}>
      {Array.from({ length: n }, (_, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 16, paddingVertical: 2.6 }}>
          {field(left[i], "left")}
          {field(right[i], "right")}
        </View>
      ))}
    </View>
  );
}

/** Points, as react-pdf counts them. */
const PAGE_HEIGHT: Record<DocumentModel["page"]["size"], number> = { A4: 841.89, LETTER: 792 };

export function PdfDocument({ model, ctx, assets }: { model: DocumentModel; ctx: RenderContext; assets: PdfAssets }) {
  registerFonts();
  const m = model;
  const family: string | string[] = m.theme.font === "Arimo" ? ["Arimo", "NotoSansBengali"] : m.theme.font;
  const s: S = { m, ctx, r: makeResolver(m, ctx), a: assets, family };
  const props: DocumentProps = {
    title: `${s.r(m.header.title)} ${ctx.number ?? "draft"}`.trim(),
    author: ctx.company,
    creator: `${ctx.company} BOS`,
    producer: `${ctx.company} BOS`,
  };
  const margin = m.page.margin;
  return (
    <Document {...props}>
      <Page size={m.page.size} style={{ fontFamily: family as string, ...lh(m.theme.baseSize, 1.1), paddingTop: 40, paddingBottom: m.footer.text || m.footer.pageNumbers ? 54 : 44, paddingHorizontal: margin, color: "#000000" }}>
        {ctx.draft && (
          <Text fixed style={{ position: "absolute", top: 360, left: 0, right: 0, textAlign: "center", ...lh(110, 1), fontWeight: 700, color: "#000000", opacity: 0.05, transform: "rotate(-30deg)" }}>
            DRAFT
          </Text>
        )}
        <Header s={s} />
        <Meta s={s} />
        <View style={{ marginTop: 3 }}>
          {m.blocks
            .filter((b) => !b.hidden)
            .map((b) => (
              <BlockView key={b.id} s={s} b={b} />
            ))}
        </View>
        {(m.footer.text || m.footer.pageNumbers) && (
          // Placed from the top: "bottom" is measured against the unsplit content, so on longer documents it lands off the page.
          <View fixed style={{ position: "absolute", top: PAGE_HEIGHT[m.page.size] - 34, left: margin, right: margin, flexDirection: "row", ...lh(7.5), color: m.theme.muted }}>
            <Text style={{ flex: 1 }}>{s.r(m.footer.text)}</Text>
            {m.footer.pageNumbers && <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />}
          </View>
        )}
      </Page>
    </Document>
  );
}

export async function renderPdf(model: DocumentModel, ctx: RenderContext, assets: PdfAssets): Promise<Buffer> {
  return renderToBuffer(<PdfDocument model={model} ctx={ctx} assets={assets} />);
}
