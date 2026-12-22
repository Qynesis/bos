/**
 * Placeholder resolution and display helpers shared by the studio, the PDF renderer and the Word renderer.
 * Pure functions: safe on the server and in the browser.
 */
import { currencySymbol, formatMoney, type MoneyDisplay } from "@/platform/money";
import { longDate } from "@/platform/lib/dates";
import { documentTotal, formatSum, sumColumn, type Block, type DocumentModel } from "./model";

export type RenderContext = {
  /** Issued number, or null for a draft. */
  number: string | null;
  revision: number;
  company: string;
  draft: boolean;
};

export type Resolver = (text: string, extra?: Record<string, string>) => string;

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function money(m: DocumentModel, minor: number, display?: MoneyDisplay): string {
  return formatMoney(minor, m.currency, display ?? (m.currencyDisplay === "symbol" ? "symbol" : "code"));
}

/** Amount without the currency, as in table cells ("14,000"). */
export function amount(m: DocumentModel, minor: number): string {
  return formatMoney(minor, m.currency, "none");
}

export function displayNumber(ctx: RenderContext, fallback = "Draft"): string {
  if (!ctx.number) return fallback;
  return ctx.revision > 1 ? `${ctx.number} (Rev ${ctx.revision})` : ctx.number;
}

export function makeResolver(m: DocumentModel, ctx: RenderContext): Resolver {
  const total = documentTotal(m);
  const values: Record<string, string> = {
    number: displayNumber(ctx),
    date: longDate(m.date),
    validDays: String(m.validDays),
    validUntil: longDate(addDays(m.date, m.validDays)),
    dueDate: m.dueDate ? longDate(m.dueDate) : "On receipt",
    client: m.clientName,
    project: m.projectName,
    total: money(m, total),
    currency: m.currencyDisplay === "symbol" ? currencySymbol(m.currency) : m.currency,
    company: ctx.company,
  };
  return (text, extra) => text.replace(/\{(\w+)\}/g, (all, key: string) => extra?.[key] ?? values[key] ?? all);
}

/** Extra placeholders a block's own title may use, e.g. "Timeline ({sum} days)". */
export function blockExtras(b: Block): Record<string, string> | undefined {
  if (b.type === "table" && b.total.sumColumn) {
    const s = sumColumn(b, b.total.sumColumn);
    return { sum: Number.isInteger(s) ? String(s) : s.toFixed(1) };
  }
  // A pricing table's first added-up column, e.g. "Timeline ({sum} days)".
  const col = b.type === "pricing" ? b.columns.find((c) => c.sum) : undefined;
  if (b.type === "pricing" && col) return { sum: formatSum(sumColumn({ rows: b.items }, col.id)) };
  return undefined;
}

/** Splits "**bold** text" into runs. */
export function boldRuns(line: string): { text: string; bold: boolean }[] {
  const out: { text: string; bold: boolean }[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  for (const m of line.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ text: line.slice(last, i), bold: false });
    out.push({ text: m[1], bold: true });
    last = i + m[0].length;
  }
  if (last < line.length) out.push({ text: line.slice(last), bold: false });
  return out.length ? out : [{ text: "", bold: false }];
}

/** Rich text → paragraphs and bullet lists. Blank lines separate paragraphs; "- " or "• " starts a bullet. */
export type RichPart = { kind: "p"; text: string } | { kind: "ul"; items: string[] };
export function richParts(text: string): RichPart[] {
  const parts: RichPart[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) parts.push({ kind: "p", text: para.join(" ") });
    para = [];
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const bullet = /^[-•*]\s+(.*)$/.exec(line);
    if (bullet) {
      flush();
      const last = parts[parts.length - 1];
      if (last?.kind === "ul") last.items.push(bullet[1]);
      else parts.push({ kind: "ul", items: [bullet[1]] });
    } else if (!line) flush();
    else para.push(line);
  }
  flush();
  return parts;
}

export function fileName(kind: string, ctx: RenderContext, m: DocumentModel, ext: "pdf" | "docx"): string {
  const label = kind === "INVOICE" ? "Invoice" : kind === "RECEIPT" ? "Receipt" : "Quotation";
  const who = (m.clientName || m.projectName || "").replace(/[^\p{L}\p{N}]+/gu, "") || "Draft";
  const num = ctx.number ? `${ctx.number}${ctx.revision > 1 ? `-R${ctx.revision}` : ""}` : "DRAFT";
  return `${ctx.company.replace(/\s+/g, "")}_${label}_${who}_${num}.${ext}`;
}
