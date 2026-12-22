/**
 * Document model (docs/06-document-studio.md). One JSON shape drives the studio editor, the PDF renderer
 * (react-pdf), the Word renderer (docx) and the issued snapshot. Bump MODEL_VERSION and add a migration in
 * `migrate()` when the shape changes incompatibly.
 *
 * Money values are integer minor units in the document currency.
 * Text fields may contain placeholders: {number} {date} {validDays} {validUntil} {dueDate} {client} {project}
 * {total} {currency} {company}.
 */
import { z } from "zod";

export const MODEL_VERSION = 1;

const id = z.string().min(1).max(40);
const align = z.enum(["left", "center", "right"]);
export type Align = z.infer<typeof align>;

export const metaField = z.object({ id, label: z.string().max(60), value: z.string().max(300) });

const blockBase = { id, title: z.string().max(120).default(""), hidden: z.boolean().default(false) };

export const richTextBlock = z.object({ ...blockBase, type: z.literal("richText"), text: z.string().max(20000).default("") });

export const tableColumn = z.object({
  id,
  label: z.string().max(60),
  /** Relative width (flex grow). */
  width: z.number().min(0.2).max(20).default(1),
  align: align.default("left"),
});
export const tableBlock = z.object({
  ...blockBase,
  type: z.literal("table"),
  columns: z.array(tableColumn).min(1).max(8),
  rows: z.array(z.object({ id, cells: z.record(z.string(), z.string().max(2000)) })).max(200),
  /** Auto-numbers the first column (#). */
  numbered: z.boolean().default(false),
  total: z
    .object({
      show: z.boolean().default(false),
      cells: z.record(z.string(), z.string().max(500)).default({}),
      /** Column whose numeric values are summed into the total row; `suffix` follows the sum (" days"). */
      sumColumn: z.string().optional(),
      suffix: z.string().max(30).default(""),
    })
    .default({ show: false, cells: {}, suffix: "" }),
});

export const pricingItem = z.object({
  id,
  description: z.string().max(2000),
  qty: z.number().min(0).max(1e9).default(1),
  unit: z.string().max(20).default(""),
  unitPrice: z.number().int().min(-1e15).max(1e15).default(0),
  /** Text for the block's extra columns, keyed by column id. */
  cells: z.record(z.string(), z.string().max(500)).default({}),
});
/** A column of the pricing table between the description and the amount, e.g. "Days" or "Key work". */
export const pricingColumn = z.object({
  id,
  label: z.string().max(40),
  /** Relative width; the description column is 6. */
  width: z.number().min(0.5).max(10).default(1.5),
  align: align.default("left"),
  /** Adds up the column's numbers in the Total row ("3", "2 days" → 5); `suffix` follows the sum (" days"). */
  sum: z.boolean().default(false),
  suffix: z.string().max(20).default(""),
});
export const pricingBlock = z.object({
  ...blockBase,
  type: z.literal("pricing"),
  labels: z
    .object({
      item: z.string().max(40).default("Item"),
      description: z.string().max(40).default("Scope"),
      qty: z.string().max(40).default("Qty"),
      unitPrice: z.string().max(40).default("Rate"),
      amount: z.string().max(40).default("Amount ({currency})"),
      subtotal: z.string().max(40).default("Subtotal"),
      total: z.string().max(40).default("Total"),
    })
    .default({ item: "Item", description: "Scope", qty: "Qty", unitPrice: "Rate", amount: "Amount ({currency})", subtotal: "Subtotal", total: "Total" }),
  showQty: z.boolean().default(false),
  /** Off for a table without money, e.g. a timeline of phases and days: no amount, rate or money totals. */
  showAmount: z.boolean().default(true),
  columns: z.array(pricingColumn).max(4).default([]),
  items: z.array(pricingItem).max(200),
  discount: z.object({ type: z.enum(["percent", "fixed"]), value: z.number().min(0), label: z.string().max(60).default("Discount") }).nullable().default(null),
  tax: z.object({ percent: z.number().min(0).max(100), label: z.string().max(60).default("VAT") }).nullable().default(null),
  /** Lines after the total, e.g. "Advance received" (negative) → balance. */
  adjustments: z.array(z.object({ id, label: z.string().max(80), amount: z.number().int() })).max(20).default([]),
  balanceLabel: z.string().max(60).default("Balance due"),
});

export const paymentTermsBlock = z.object({
  ...blockBase,
  type: z.literal("paymentTerms"),
  items: z
    .array(
      z.object({
        id,
        /** e.g. "50% advance" */
        label: z.string().max(120),
        percent: z.number().min(0).max(100).nullable().default(null),
        fixed: z.number().int().nullable().default(null),
        /** e.g. "on confirmation" */
        text: z.string().max(300).default(""),
      }),
    )
    .max(20),
});

export const bulletsBlock = z.object({ ...blockBase, type: z.literal("bullets"), items: z.array(z.string().max(1000)).max(50) });

export const closingBlock = z.object({ ...blockBase, type: z.literal("closing"), text: z.string().max(1000), align: align.default("center"), bold: z.boolean().default(true) });

export const signatureSlot = z.object({
  id,
  party: z.enum(["COMPANY", "CLIENT"]),
  /** Company side: which signatory's stored signature to place. */
  signatoryId: z.string().nullable().default(null),
  /** Client side (or override): an uploaded signature image. */
  imageAssetId: z.string().nullable().default(null),
  /** Height of the signature image above the line, in points (keeps its proportions, max 170 pt wide). */
  imageHeight: z.number().min(20).max(80).default(40),
  label: z.string().max(60).default("Authorized by"),
  name: z.string().max(120).default(""),
  title: z.string().max(120).default(""),
  showDate: z.boolean().default(true),
  date: z.string().max(40).default(""),
});
export const signaturesBlock = z.object({
  ...blockBase,
  type: z.literal("signatures"),
  /** row: slots side by side (left / center / right by count); stack: one under another, aligned by `align`. */
  layout: z.enum(["row", "stack"]).default("row"),
  align: align.default("right"),
  slots: z.array(signatureSlot).max(3),
});

export const spacerBlock = z.object({ ...blockBase, type: z.literal("spacer"), height: z.number().min(2).max(400).default(16) });
export const pageBreakBlock = z.object({ ...blockBase, type: z.literal("pageBreak") });
export const imageBlock = z.object({
  ...blockBase,
  type: z.literal("image"),
  assetId: z.string().nullable(),
  width: z.number().min(20).max(500).default(120),
  align: align.default("left"),
});

export const block = z.discriminatedUnion("type", [
  richTextBlock,
  tableBlock,
  pricingBlock,
  paymentTermsBlock,
  bulletsBlock,
  closingBlock,
  signaturesBlock,
  spacerBlock,
  pageBreakBlock,
  imageBlock,
]);
export type Block = z.infer<typeof block>;
export type BlockType = Block["type"];

export const documentModel = z.object({
  version: z.literal(MODEL_VERSION).default(MODEL_VERSION),
  page: z.object({ size: z.enum(["A4", "LETTER"]).default("A4"), margin: z.number().min(18).max(108).default(57) }).default({ size: "A4", margin: 57 }),
  theme: z
    .object({
      font: z.enum(["Arimo", "Helvetica", "Times-Roman"]).default("Arimo"),
      baseSize: z.number().min(7).max(14).default(9.6),
      tableSize: z.number().min(6).max(14).default(8.9),
      headingSize: z.number().min(8).max(20).default(11),
      headingUppercase: z.boolean().default(true),
      /** Table header background and rule colour. */
      accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#000000"),
      accentText: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#FFFFFF"),
      border: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#BBBBBB"),
      totalFill: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#EEEEEE"),
      muted: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#555555"),
    })
    .default({ font: "Arimo", baseSize: 9.6, tableSize: 8.9, headingSize: 11, headingUppercase: true, accent: "#000000", accentText: "#FFFFFF", border: "#BBBBBB", totalFill: "#EEEEEE", muted: "#555555" }),
  currency: z.string().length(3).default("BDT"),
  currencyDisplay: z.enum(["code", "symbol"]).default("symbol"),
  /** Document date (YYYY-MM-DD). Set to the issue date when issued unless fixed. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  validDays: z.number().int().min(0).max(3650).default(30),
  dueDate: z.string().nullable().default(null),
  clientName: z.string().max(200).default(""),
  projectName: z.string().max(200).default(""),
  header: z.object({
    logo: z.object({
      assetId: z.string().nullable(),
      show: z.boolean().default(true),
      position: align.default("left"),
      width: z.number().min(20).max(260).default(112),
    }),
    title: z.string().max(60),
    /** Where the title + company block sits. Defaults to the side opposite the logo. */
    titleAlign: align.default("right"),
    titleSize: z.number().min(10).max(40).default(20),
    companyName: z.string().max(120),
    showCompanyName: z.boolean().default(true),
    lines: z.array(z.string().max(300)).max(6).default([]),
  }),
  meta: z.object({ left: z.array(metaField).max(6), right: z.array(metaField).max(6), rules: z.boolean().default(true) }),
  blocks: z.array(block).max(60),
  footer: z.object({ text: z.string().max(300).default(""), pageNumbers: z.boolean().default(false) }).default({ text: "", pageNumbers: false }),
});
export type DocumentModel = z.infer<typeof documentModel>;
export type DocumentModelInput = z.input<typeof documentModel>;

export function parseModel(raw: unknown): DocumentModel {
  return documentModel.parse(migrate(raw));
}

/** Upgrades stored models from older versions. */
export function migrate(raw: unknown): unknown {
  return raw;
}

export function newId(prefix = "b"): string {
  return `${prefix}${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;
}

// ───────── Calculations (shared by renderer, editor and server) ─────────

export type PricingTotals = {
  lines: { id: string; amount: number }[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  adjustments: number;
  balance: number;
};

export function lineAmount(item: z.infer<typeof pricingItem>, showQty: boolean): number {
  return Math.round((showQty ? item.qty : 1) * item.unitPrice);
}

export function pricingTotals(b: z.infer<typeof pricingBlock>): PricingTotals {
  const lines = b.items.map((i) => ({ id: i.id, amount: lineAmount(i, b.showQty) }));
  const subtotal = lines.reduce((a, l) => a + l.amount, 0);
  const discount = b.discount ? Math.round(b.discount.type === "percent" ? (subtotal * b.discount.value) / 100 : b.discount.value) : 0;
  const taxable = subtotal - discount;
  const tax = b.tax ? Math.round((taxable * b.tax.percent) / 100) : 0;
  const total = taxable + tax;
  const adjustments = b.adjustments.reduce((a, x) => a + x.amount, 0);
  return { lines, subtotal, discount, tax, total, adjustments, balance: total + adjustments };
}

/** The pricing block that carries the money: the first visible one with its Amount column on. */
export function moneyBlock(m: DocumentModel): z.infer<typeof pricingBlock> | undefined {
  return m.blocks.find((b): b is z.infer<typeof pricingBlock> => b.type === "pricing" && !b.hidden && b.showAmount);
}

/** The document's headline amount: the money block's total. */
export function documentTotal(m: DocumentModel): number {
  const p = moneyBlock(m);
  return p ? pricingTotals(p).total : 0;
}

export function termAmount(term: { percent: number | null; fixed: number | null }, total: number): number | null {
  if (term.fixed !== null) return term.fixed;
  if (term.percent !== null) return Math.round((total * term.percent) / 100);
  return null;
}

/** Sum of a table column's numeric cells ("3", "2 days" → 5). */
export function sumColumn(b: { rows: { cells: Record<string, string> }[] }, columnId: string): number {
  return b.rows.reduce((a, r) => {
    const n = parseFloat((r.cells[columnId] ?? "").replace(/,/g, ""));
    return a + (Number.isFinite(n) ? n : 0);
  }, 0);
}

/** "60", "1.5": how a column sum is written. */
export const formatSum = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** What the pricing table's Total row shows under each extra column: the sum and its suffix, or nothing. */
export function pricingColumnTotals(b: z.infer<typeof pricingBlock>): string[] {
  return b.columns.map((c) => (c.sum ? `${formatSum(sumColumn({ rows: b.items }, c.id))}${c.suffix}` : ""));
}

export const BLOCK_LABELS: Record<BlockType, string> = {
  richText: "Text",
  table: "Table",
  pricing: "Pricing",
  paymentTerms: "Payment terms",
  bullets: "Bullet list",
  closing: "Closing line",
  signatures: "Signatures",
  spacer: "Space",
  pageBreak: "Page break",
  image: "Image",
};
