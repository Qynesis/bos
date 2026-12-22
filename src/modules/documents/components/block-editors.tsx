import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { formatMoney } from "@/platform/money";
import { InternalBadge } from "@/platform/ui/badge";
import { cn } from "@/platform/ui/cn";
import type { FormAction } from "@/platform/ui/form";
import { SignatureSlotTools } from "./signature-tools";
import { documentTotal, newId, pricingColumnTotals, pricingTotals, sumColumn, termAmount, type Block, type DocumentModel } from "../model";
import { AreaIn, Label, MoneyIn, NumIn, SelectIn, TextIn, Toggle } from "./fields";

type B<T extends Block["type"]> = Extract<Block, { type: T }>;
export type Internal = { costs: Record<string, number>; notes: string };
export type StudioOpts = {
  signatories: { id: string; name: string; title: string; hasImage: boolean }[];
  assets: { id: string; kind: string; name: string }[];
  /** Signature uploads from the studio. Absent where uploads aren't offered (client mode). */
  signing?: SigningTools;
};

export type SigningTools = {
  /** The viewer's own signatory entry, if they have one. */
  own: { id: string; hasImage: boolean; active: boolean } | null;
  /** May store their own signature (documents.signature.use_own and an employee record). */
  canAddOwn: boolean;
  /** Settings → Signatures, for people who manage everyone's signatures. */
  manageHref: string | null;
  ownAction: FormAction<{ signatoryId: string }>;
  clientAction: FormAction<{ assetId: string }>;
};

const iconBtn = "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-fg-2 hover:bg-press hover:text-fg disabled:opacity-30";

function move<T>(arr: T[], i: number, d: -1 | 1): T[] {
  const j = i + d;
  if (j < 0 || j >= arr.length) return arr;
  const next = [...arr];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

function RowTools({ i, n, onMove, onRemove, label }: { i: number; n: number; onMove: (d: -1 | 1) => void; onRemove: () => void; label: string }) {
  return (
    <div className="flex shrink-0 items-center">
      <button type="button" className={iconBtn} onClick={() => onMove(-1)} disabled={i === 0} aria-label={`Move ${label} up`}>
        <ArrowUp className="size-3.5" />
      </button>
      <button type="button" className={iconBtn} onClick={() => onMove(1)} disabled={i === n - 1} aria-label={`Move ${label} down`}>
        <ArrowDown className="size-3.5" />
      </button>
      <button type="button" className={cn(iconBtn, "hover:text-danger")} onClick={onRemove} aria-label={`Remove ${label}`}>
        <Trash2 className="size-3.5" />
      </button>
    </div>
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-subhead font-semibold text-accent hover:bg-accent-soft">
      <Plus className="size-4" /> {children}
    </button>
  );
}

// ───────── text ─────────

export function RichTextEditor({ b, set }: { b: B<"richText">; set: (b: B<"richText">) => void }) {
  return (
    <div>
      <AreaIn value={b.text} onChange={(text) => set({ ...b, text })} minRows={4} aria-label="Text" placeholder="Describe the work…" />
      <p className="mt-1.5 text-footnote text-fg-3">**bold** for emphasis · start a line with - for a bullet · blank line for a new paragraph</p>
    </div>
  );
}

export function ClosingEditor({ b, set }: { b: B<"closing">; set: (b: B<"closing">) => void }) {
  return (
    <div className="space-y-2">
      <TextIn value={b.text} onChange={(text) => set({ ...b, text })} aria-label="Closing line" />
      <div className="flex flex-wrap items-center gap-4">
        <SelectIn value={b.align} onChange={(v) => set({ ...b, align: v as B<"closing">["align"] })} className="w-36" aria-label="Alignment">
          <option value="left">Left</option>
          <option value="center">Centred</option>
          <option value="right">Right</option>
        </SelectIn>
        <Toggle checked={b.bold} onChange={(bold) => set({ ...b, bold })} label="Bold" />
      </div>
    </div>
  );
}

export function BulletsEditor({ b, set }: { b: B<"bullets">; set: (b: B<"bullets">) => void }) {
  return (
    <div className="space-y-1.5">
      {b.items.map((it, i) => (
        <div key={i} className="flex items-start gap-1.5">
          <span className="pt-2 text-fg-3" aria-hidden>
            •
          </span>
          <AreaIn value={it} minRows={1} onChange={(v) => set({ ...b, items: b.items.map((x, j) => (j === i ? v : x)) })} aria-label={`Point ${i + 1}`} />
          <RowTools i={i} n={b.items.length} label={`point ${i + 1}`} onMove={(d) => set({ ...b, items: move(b.items, i, d) })} onRemove={() => set({ ...b, items: b.items.filter((_, j) => j !== i) })} />
        </div>
      ))}
      <AddButton onClick={() => set({ ...b, items: [...b.items, ""] })}>Add point</AddButton>
    </div>
  );
}

// ───────── table ─────────

export function TableEditor({ b, set }: { b: B<"table">; set: (b: B<"table">) => void }) {
  const cols = b.columns;
  const editable = cols.filter((_, ci) => !(b.numbered && ci === 0));
  const sum = b.total.sumColumn ? sumColumn(b, b.total.sumColumn) : null;
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        {b.rows.map((r, ri) => (
          <div key={r.id} className="rounded-[10px] border border-separator p-2.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-footnote font-semibold text-fg-2">Row {ri + 1}</span>
              <RowTools i={ri} n={b.rows.length} label={`row ${ri + 1}`} onMove={(d) => set({ ...b, rows: move(b.rows, ri, d) })} onRemove={() => set({ ...b, rows: b.rows.filter((x) => x.id !== r.id) })} />
            </div>
            <div className="grid gap-2 sm:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))]">
              {editable.map((c) => (
                <label key={c.id} className={cn("block", c.width >= 3 && "sm:col-span-2")}>
                  <Label as="span">{c.label || "Column"}</Label>
                  {c.width >= 3 ? (
                    <AreaIn value={r.cells[c.id] ?? ""} minRows={1} onChange={(v) => set({ ...b, rows: b.rows.map((x) => (x.id === r.id ? { ...x, cells: { ...x.cells, [c.id]: v } } : x)) })} />
                  ) : (
                    <TextIn value={r.cells[c.id] ?? ""} onChange={(v) => set({ ...b, rows: b.rows.map((x) => (x.id === r.id ? { ...x, cells: { ...x.cells, [c.id]: v } } : x)) })} />
                  )}
                </label>
              ))}
            </div>
          </div>
        ))}
        <AddButton onClick={() => set({ ...b, rows: [...b.rows, { id: newId("r"), cells: {} }] })}>Add row</AddButton>
      </div>

      <details className="rounded-[10px] bg-grouped px-3 py-2">
        <summary className="cursor-pointer text-subhead font-semibold text-fg-2">Columns and total row</summary>
        <div className="mt-2 space-y-2">
          {cols.map((c, ci) => (
            <div key={c.id} className="flex items-end gap-2">
              <label className="block flex-1">
                <span className="mb-1 block text-footnote font-medium text-fg-2">Heading</span>
                <TextIn value={c.label} onChange={(label) => set({ ...b, columns: cols.map((x) => (x.id === c.id ? { ...x, label } : x)) })} />
              </label>
              <label className="block w-20">
                <span className="mb-1 block text-footnote font-medium text-fg-2">Width</span>
                <NumIn value={c.width} min={0.2} max={20} onChange={(w) => w && set({ ...b, columns: cols.map((x) => (x.id === c.id ? { ...x, width: w } : x)) })} />
              </label>
              <SelectIn value={c.align} onChange={(v) => set({ ...b, columns: cols.map((x) => (x.id === c.id ? { ...x, align: v as typeof c.align } : x)) })} className="w-24" aria-label="Alignment">
                <option value="left">Left</option>
                <option value="center">Centre</option>
                <option value="right">Right</option>
              </SelectIn>
              <RowTools i={ci} n={cols.length} label={`column ${c.label}`} onMove={(d) => set({ ...b, columns: move(cols, ci, d) })} onRemove={() => cols.length > 1 && set({ ...b, columns: cols.filter((x) => x.id !== c.id) })} />
            </div>
          ))}
          {cols.length < 8 && <AddButton onClick={() => set({ ...b, columns: [...cols, { id: newId("c"), label: "Column", width: 1, align: "left" }] })}>Add column</AddButton>}
          <Toggle checked={b.numbered} onChange={(numbered) => set({ ...b, numbered })} label="Number the rows in the first column" />
          <Toggle checked={b.total.show} onChange={(show) => set({ ...b, total: { ...b.total, show } })} label="Total row" />
          {b.total.show && (
            <div className="space-y-2 pl-6">
              {editable.map((c) => (
                <div key={c.id} className="flex items-center gap-2">
                  <span className="w-28 truncate text-subhead text-fg-2">{c.label}</span>
                  {b.total.sumColumn === c.id ? (
                    <span className="num flex-1 text-subhead">
                      Sum: {sum}
                      {b.total.suffix}
                    </span>
                  ) : (
                    <TextIn value={b.total.cells[c.id] ?? ""} onChange={(v) => set({ ...b, total: { ...b.total, cells: { ...b.total.cells, [c.id]: v } } })} />
                  )}
                </div>
              ))}
              <div className="flex items-center gap-2">
                <span className="w-28 text-subhead text-fg-2">Add up</span>
                <SelectIn value={b.total.sumColumn ?? ""} onChange={(v) => set({ ...b, total: { ...b.total, sumColumn: v || undefined } })} className="flex-1" aria-label="Column to add up">
                  <option value="">Nothing</option>
                  {editable.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </SelectIn>
                <TextIn value={b.total.suffix} onChange={(suffix) => set({ ...b, total: { ...b.total, suffix } })} className="w-24" placeholder=" days" aria-label="After the sum" />
              </div>
              <p className="text-footnote text-fg-3">Use {"{sum}"} in the section title to show the total there, e.g. “Timeline ({"{sum}"} days)”.</p>
            </div>
          )}
        </div>
      </details>
    </div>
  );
}

// ───────── pricing ─────────

export function PricingEditor({ b, set, m, internal, setInternal }: { b: B<"pricing">; set: (b: B<"pricing">) => void; m: DocumentModel; internal: Internal | null; setInternal: (i: Internal) => void }) {
  const t = pricingTotals(b);
  const cur = m.currency;
  const updateItem = (id: string, patch: Partial<B<"pricing">["items"][number]>) => set({ ...b, items: b.items.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  type Column = B<"pricing">["columns"][number];
  const setColumn = (id: string, patch: Partial<Column>) => set({ ...b, columns: b.columns.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const addColumn = (c: Omit<Column, "id">) => set({ ...b, columns: [...b.columns, { id: newId("c"), ...c }] });
  const removeColumn = (id: string) =>
    set({
      ...b,
      columns: b.columns.filter((c) => c.id !== id),
      items: b.items.map((it) => {
        const cells = { ...it.cells };
        delete cells[id];
        return { ...it, cells };
      }),
    });
  const sums = pricingColumnTotals(b);
  const cost = internal ? b.items.reduce((a, i) => a + (internal.costs[i.id] ?? 0), 0) : 0;
  const margin = t.total - cost;
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        {b.items.map((it, i) => (
          <div key={it.id} className="rounded-[10px] border border-separator p-2.5">
            <div className="flex items-start gap-2">
              <span className="num w-5 pt-2 text-subhead text-fg-3">{i + 1}</span>
              <AreaIn value={it.description} minRows={1} onChange={(description) => updateItem(it.id, { description })} placeholder="What the client gets" aria-label={`Item ${i + 1} description`} />
              <RowTools
                i={i}
                n={b.items.length}
                label={`item ${i + 1}`}
                onMove={(d) => set({ ...b, items: move(b.items, i, d) })}
                onRemove={() => {
                  set({ ...b, items: b.items.filter((x) => x.id !== it.id) });
                  if (internal && internal.costs[it.id] !== undefined) {
                    const costs = { ...internal.costs };
                    delete costs[it.id];
                    setInternal({ ...internal, costs });
                  }
                }}
              />
            </div>
            {b.columns.length > 0 && (
              <div className="mt-2 grid gap-2 pl-7 sm:grid-cols-2">
                {b.columns.map((c) => (
                  <label key={c.id} className={cn("block", c.width >= 3 && "sm:col-span-2")}>
                    <Label as="span">{c.label || "Column"}</Label>
                    {c.width >= 3 ? (
                      <AreaIn value={it.cells[c.id] ?? ""} minRows={1} onChange={(v) => updateItem(it.id, { cells: { ...it.cells, [c.id]: v } })} />
                    ) : (
                      <TextIn value={it.cells[c.id] ?? ""} onChange={(v) => updateItem(it.id, { cells: { ...it.cells, [c.id]: v } })} placeholder={c.sum ? "e.g. 5" : undefined} />
                    )}
                  </label>
                ))}
              </div>
            )}
            {b.showAmount && (
            <div className="mt-2 flex flex-wrap items-end gap-2 pl-7">
              {b.showQty && (
                <>
                  <label className="block w-20">
                    <span className="mb-1 block text-footnote font-medium text-fg-2">Qty</span>
                    <NumIn value={it.qty} min={0} onChange={(q) => updateItem(it.id, { qty: q ?? 0 })} />
                  </label>
                  <label className="block w-20">
                    <span className="mb-1 block text-footnote font-medium text-fg-2">Unit</span>
                    <TextIn value={it.unit} onChange={(unit) => updateItem(it.id, { unit })} placeholder="pcs" />
                  </label>
                </>
              )}
              <label className="block w-36">
                <span className="mb-1 block text-footnote font-medium text-fg-2">{b.showQty ? "Rate" : "Amount"}</span>
                <MoneyIn value={it.unitPrice} currency={cur} onChange={(unitPrice) => updateItem(it.id, { unitPrice })} allowNegative />
              </label>
              {b.showQty && <span className="num pb-2 text-subhead text-fg-2">= {formatMoney(t.lines[i]?.amount ?? 0, cur)}</span>}
              {internal && (
                <label className="block w-36">
                  <span className="mb-1 block text-footnote font-medium text-fg-2 !flex items-center gap-1">
                    Our cost <InternalBadge />
                  </span>
                  <MoneyIn value={internal.costs[it.id] ?? 0} currency={cur} onChange={(c) => setInternal({ ...internal, costs: { ...internal.costs, [it.id]: c } })} />
                </label>
              )}
            </div>
            )}
          </div>
        ))}
        <AddButton onClick={() => set({ ...b, items: [...b.items, { id: newId("i"), description: "", qty: 1, unit: "", unitPrice: 0, cells: {} }] })}>Add item</AddButton>
      </div>

      <div className="rounded-[10px] border border-dashed border-separator px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <div className="min-w-0">
            <p className="text-subhead font-semibold">Columns</p>
            <p className="text-footnote text-fg-2">
              {b.showAmount ? `Add columns between “${b.labels.description}” and the amount, like Days or Key work.` : `Add columns after “${b.labels.description}”, like Days or Key work.`}
            </p>
          </div>
          <div className="flex flex-wrap">
            {b.columns.length < 4 && !b.columns.some((c) => c.sum) && <AddButton onClick={() => addColumn({ label: "Days", width: 1.2, align: "center", sum: true, suffix: " days" })}>Days</AddButton>}
            {b.columns.length < 4 && <AddButton onClick={() => addColumn({ label: "Column", width: 3, align: "left", sum: false, suffix: "" })}>Column</AddButton>}
            {!b.showAmount && <AddButton onClick={() => set({ ...b, showAmount: true })}>Amount</AddButton>}
          </div>
        </div>
        {b.columns.map((c, ci) => (
          <div key={c.id} className="mt-2.5 flex flex-wrap items-end gap-2 border-t border-separator pt-2.5">
            <label className="block min-w-32 flex-1">
              <span className="mb-1 block text-footnote font-medium text-fg-2">Heading</span>
              <TextIn value={c.label} onChange={(label) => setColumn(c.id, { label })} />
            </label>
            <label className="block w-20">
              <span className="mb-1 block text-footnote font-medium text-fg-2">Width</span>
              <NumIn value={c.width} min={0.5} max={10} onChange={(w) => w && setColumn(c.id, { width: w })} />
            </label>
            <SelectIn value={c.align} onChange={(v) => setColumn(c.id, { align: v as Column["align"] })} className="w-28" aria-label={`${c.label} alignment`}>
              <option value="left">Left</option>
              <option value="center">Centre</option>
              <option value="right">Right</option>
            </SelectIn>
            <RowTools i={ci} n={b.columns.length} label={`column ${c.label}`} onMove={(d) => set({ ...b, columns: move(b.columns, ci, d) })} onRemove={() => removeColumn(c.id)} />
            <div className="flex w-full flex-wrap items-center gap-2">
              <Toggle checked={c.sum} onChange={(sum) => setColumn(c.id, { sum })} label="Add up in the Total row" />
              {c.sum && (
                <>
                  <TextIn value={c.suffix} onChange={(suffix) => setColumn(c.id, { suffix })} className="w-24" placeholder=" days" aria-label="After the sum" />
                  <span className="num text-subhead text-fg-2">= {sums[ci]}</span>
                </>
              )}
            </div>
          </div>
        ))}
        {b.showAmount && (
          <div className="mt-2.5 flex items-center gap-2 border-t border-separator pt-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-body font-medium">Amount</p>
              <p className="text-footnote text-fg-2">Money for each line and the total. Remove it for a table without money, like a timeline.</p>
            </div>
            <button type="button" className={cn(iconBtn, "hover:text-danger")} onClick={() => set({ ...b, showAmount: false })} aria-label="Remove the Amount column">
              <Trash2 className="size-3.5" />
            </button>
          </div>
        )}
        {b.columns.some((c) => c.sum) && <p className="mt-2 text-footnote text-fg-3">Put {"{sum}"} in the section heading to show it there too, e.g. “Timeline ({"{sum}"} days)”.</p>}
      </div>

      {b.showAmount && (
      <div className="rounded-[10px] bg-grouped px-3 py-2.5 text-subhead">
        {(b.discount || b.tax) && (
          <p className="flex justify-between">
            <span className="text-fg-2">Subtotal</span>
            <span className="num">{formatMoney(t.subtotal, cur)}</span>
          </p>
        )}
        {b.discount && (
          <p className="flex justify-between">
            <span className="text-fg-2">{b.discount.label}</span>
            <span className="num">−{formatMoney(t.discount, cur)}</span>
          </p>
        )}
        {b.tax && (
          <p className="flex justify-between">
            <span className="text-fg-2">
              {b.tax.label} {b.tax.percent}%
            </span>
            <span className="num">{formatMoney(t.tax, cur)}</span>
          </p>
        )}
        <p className="flex justify-between text-body font-semibold">
          <span>Total</span>
          <span className="num">{formatMoney(t.total, cur)}</span>
        </p>
        {b.adjustments.length > 0 && (
          <p className="flex justify-between font-semibold">
            <span>{b.balanceLabel}</span>
            <span className="num">{formatMoney(t.balance, cur)}</span>
          </p>
        )}
        {internal && (
          <div className="mt-2 border-t border-separator pt-2">
            <p className="mb-1 flex items-center gap-1.5 font-semibold">
              Margin <InternalBadge />
            </p>
            <p className="flex justify-between">
              <span className="text-fg-2">Our cost</span>
              <span className="num">{formatMoney(cost, cur)}</span>
            </p>
            <p className={cn("flex justify-between font-semibold", margin < 0 ? "text-danger" : "text-success")}>
              <span>Margin{t.total > 0 ? ` (${Math.round((margin / t.total) * 100)}%)` : ""}</span>
              <span className="num">{formatMoney(margin, cur)}</span>
            </p>
          </div>
        )}
      </div>
      )}

      <details className="rounded-[10px] bg-grouped px-3 py-2">
        <summary className="cursor-pointer text-subhead font-semibold text-fg-2">{b.showAmount ? "Quantities, discount, VAT, adjustments" : "Column names"}</summary>
        <div className="mt-2 space-y-2">
          {b.showAmount && (
          <>
          <Toggle checked={b.showQty} onChange={(showQty) => set({ ...b, showQty })} label="Show quantity and rate columns" />
          <Toggle checked={Boolean(b.discount)} onChange={(on) => set({ ...b, discount: on ? { type: "percent", value: 10, label: "Discount" } : null })} label="Discount" />
          {b.discount && (
            <div className="flex flex-wrap items-end gap-2 pl-6">
              <TextIn value={b.discount.label} onChange={(label) => set({ ...b, discount: { ...b.discount!, label } })} className="w-36" aria-label="Discount label" />
              <SelectIn value={b.discount.type} onChange={(v) => set({ ...b, discount: { ...b.discount!, type: v as "percent" | "fixed", value: 0 } })} className="w-32" aria-label="Discount type">
                <option value="percent">Percent</option>
                <option value="fixed">Fixed amount</option>
              </SelectIn>
              {b.discount.type === "percent" ? (
                <NumIn value={b.discount.value} min={0} max={100} onChange={(v) => set({ ...b, discount: { ...b.discount!, value: v ?? 0 } })} className="w-24" aria-label="Discount percent" />
              ) : (
                <MoneyIn value={b.discount.value} currency={cur} onChange={(v) => set({ ...b, discount: { ...b.discount!, value: v } })} className="w-32" aria-label="Discount amount" />
              )}
            </div>
          )}
          <Toggle checked={Boolean(b.tax)} onChange={(on) => set({ ...b, tax: on ? { percent: 15, label: "VAT" } : null })} label="VAT or tax" />
          {b.tax && (
            <div className="flex items-end gap-2 pl-6">
              <TextIn value={b.tax.label} onChange={(label) => set({ ...b, tax: { ...b.tax!, label } })} className="w-36" aria-label="Tax label" />
              <NumIn value={b.tax.percent} min={0} max={100} onChange={(v) => set({ ...b, tax: { ...b.tax!, percent: v ?? 0 } })} className="w-24" aria-label="Tax percent" />
              <span className="pb-2 text-subhead text-fg-2">%</span>
            </div>
          )}
          <div>
            <p className="pt-1 text-body">Lines after the total</p>
            <p className="text-footnote text-fg-2">For example “Advance received” as a negative amount; the balance is shown under it.</p>
            {b.adjustments.map((a) => (
              <div key={a.id} className="mt-2 flex items-center gap-2">
                <TextIn value={a.label} onChange={(label) => set({ ...b, adjustments: b.adjustments.map((x) => (x.id === a.id ? { ...x, label } : x)) })} aria-label="Line label" />
                <MoneyIn value={a.amount} currency={cur} allowNegative onChange={(amount) => set({ ...b, adjustments: b.adjustments.map((x) => (x.id === a.id ? { ...x, amount } : x)) })} className="w-32" aria-label="Amount" />
                <button type="button" className={iconBtn} onClick={() => set({ ...b, adjustments: b.adjustments.filter((x) => x.id !== a.id) })} aria-label="Remove line">
                  <X className="size-4" />
                </button>
              </div>
            ))}
            <AddButton onClick={() => set({ ...b, adjustments: [...b.adjustments, { id: newId("a"), label: "Advance received", amount: 0 }] })}>Add line</AddButton>
            {b.adjustments.length > 0 && (
              <label className="block mt-1 w-56">
                <span className="mb-1 block text-footnote font-medium text-fg-2">Balance label</span>
                <TextIn value={b.balanceLabel} onChange={(balanceLabel) => set({ ...b, balanceLabel })} />
              </label>
            )}
          </div>
          </>
          )}
          <div className="grid grid-cols-2 gap-2">
            {(b.showAmount ? (["item", "description", "amount", "total"] as const) : (["item", "description", "total"] as const)).map((k) => (
              <label key={k} className="block">
                <Label as="span">{{ item: "First column", description: "Description column", amount: "Amount column", total: "Total row" }[k]}</Label>
                <TextIn value={b.labels[k]} onChange={(v) => set({ ...b, labels: { ...b.labels, [k]: v } })} />
              </label>
            ))}
          </div>
        </div>
      </details>
    </div>
  );
}

// ───────── payment terms ─────────

export function TermsEditor({ b, set, m }: { b: B<"paymentTerms">; set: (b: B<"paymentTerms">) => void; m: DocumentModel }) {
  const total = documentTotal(m);
  const pct = b.items.reduce((a, t) => a + (t.percent ?? 0), 0);
  const upd = (id: string, patch: Partial<B<"paymentTerms">["items"][number]>) => set({ ...b, items: b.items.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  return (
    <div className="space-y-2">
      {b.items.map((t, i) => {
        const amt = termAmount(t, total);
        return (
          <div key={t.id} className="rounded-[10px] border border-separator p-2.5">
            <div className="flex items-start gap-2">
              <div className="grid flex-1 gap-2 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-footnote font-medium text-fg-2">Label</span>
                  <TextIn value={t.label} onChange={(label) => upd(t.id, { label })} placeholder="50% advance" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-footnote font-medium text-fg-2">When</span>
                  <TextIn value={t.text} onChange={(text) => upd(t.id, { text })} placeholder="on confirmation" />
                </label>
              </div>
              <RowTools i={i} n={b.items.length} label={`term ${i + 1}`} onMove={(d) => set({ ...b, items: move(b.items, i, d) })} onRemove={() => set({ ...b, items: b.items.filter((x) => x.id !== t.id) })} />
            </div>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <SelectIn value={t.fixed !== null ? "fixed" : t.percent !== null ? "percent" : "none"} onChange={(v) => upd(t.id, v === "fixed" ? { fixed: amt ?? 0, percent: null } : v === "percent" ? { percent: 50, fixed: null } : { percent: null, fixed: null })} className="w-40" aria-label="Amount type">
                <option value="percent">Percent of total</option>
                <option value="fixed">Fixed amount</option>
                <option value="none">No amount</option>
              </SelectIn>
              {t.percent !== null && t.fixed === null && (
                <div className="flex items-center gap-1">
                  <NumIn value={t.percent} min={0} max={100} onChange={(v) => upd(t.id, { percent: v ?? 0 })} className="w-20" aria-label="Percent" />
                  <span className="text-subhead text-fg-2">%</span>
                </div>
              )}
              {t.fixed !== null && <MoneyIn value={t.fixed} currency={m.currency} onChange={(v) => upd(t.id, { fixed: v })} className="w-32" aria-label="Amount" />}
              {amt !== null && <span className="num pb-2 text-subhead text-fg-2">{formatMoney(amt, m.currency)}</span>}
            </div>
          </div>
        );
      })}
      <div className="flex items-center justify-between">
        <AddButton onClick={() => set({ ...b, items: [...b.items, { id: newId("t"), label: "", percent: Math.max(0, 100 - pct), fixed: null, text: "" }] })}>Add term</AddButton>
        {b.items.some((t) => t.percent !== null) && pct !== 100 && <span className="text-footnote text-warning">Percentages add up to {pct}%</span>}
      </div>
    </div>
  );
}

// ───────── signatures ─────────

export function SignaturesEditor({ b, set, opts }: { b: B<"signatures">; set: (b: B<"signatures">) => void; opts: StudioOpts }) {
  // Placing a signature in a hidden section shows the section: otherwise nothing would print.
  const upd = (id: string, patch: Partial<B<"signatures">["slots"][number]>) =>
    set({ ...b, hidden: patch.signatoryId || patch.imageAssetId ? false : b.hidden, slots: b.slots.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  return (
    <div className="space-y-2">
      {b.hidden && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-warning-soft px-3 py-2 text-subhead">
          <span>This section is hidden, so no signatures print.</span>
          <button type="button" onClick={() => set({ ...b, hidden: false })} className="font-semibold text-accent hover:underline">
            Show it
          </button>
        </div>
      )}
      {b.slots.map((s, i) => (
        <div key={s.id} className="space-y-2 rounded-[10px] border border-separator p-2.5">
          <div className="flex items-center gap-2">
            <SelectIn value={s.party} onChange={(v) => upd(s.id, { party: v as "COMPANY" | "CLIENT", signatoryId: null, imageAssetId: null, label: v === "CLIENT" ? "Accepted by" : "Authorized by", name: v === "CLIENT" ? "{client}" : "" })} className="flex-1" aria-label="Who signs">
              <option value="COMPANY">Signed by us</option>
              <option value="CLIENT">Signed by the client</option>
            </SelectIn>
            <RowTools i={i} n={b.slots.length} label={`signature ${i + 1}`} onMove={(d) => set({ ...b, slots: move(b.slots, i, d) })} onRemove={() => set({ ...b, slots: b.slots.filter((x) => x.id !== s.id) })} />
          </div>
          {s.party === "COMPANY" && (
            <label className="block">
              <span className="mb-1 block text-footnote font-medium text-fg-2">Signature</span>
              <SelectIn value={s.signatoryId ?? ""} onChange={(v) => upd(s.id, { signatoryId: v || null, imageAssetId: null })}>
                <option value="">Blank line (sign by hand)</option>
                {s.signatoryId && !opts.signatories.some((x) => x.id === s.signatoryId) && <option value={s.signatoryId}>Placed by someone else</option>}
                {opts.signatories.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} · {x.title}
                    {x.hasImage ? "" : " (no image yet)"}
                  </option>
                ))}
              </SelectIn>
            </label>
          )}
          <SignatureSlotTools slot={s} opts={opts} onChange={(patch) => upd(s.id, patch)} />
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-footnote font-medium text-fg-2">Caption</span>
              <TextIn value={s.label} onChange={(label) => upd(s.id, { label })} />
            </label>
            <label className="block">
              <span className="mb-1 block text-footnote font-medium text-fg-2">Name</span>
              <TextIn value={s.name} onChange={(name) => upd(s.id, { name })} placeholder={s.signatoryId ? "From signature" : s.party === "CLIENT" ? "{client}" : ""} />
            </label>
            <label className="block">
              <span className="mb-1 block text-footnote font-medium text-fg-2">Title</span>
              <TextIn value={s.title} onChange={(title) => upd(s.id, { title })} />
            </label>
          </div>
          <Toggle checked={s.showDate} onChange={(showDate) => upd(s.id, { showDate })} label="Show date" />
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        {b.slots.length < 3 && (
          <AddButton onClick={() => set({ ...b, slots: [...b.slots, { id: newId("s"), party: b.slots.some((x) => x.party === "COMPANY") ? "CLIENT" : "COMPANY", signatoryId: null, imageAssetId: null, imageHeight: 40, label: b.slots.some((x) => x.party === "COMPANY") ? "Accepted by" : "Authorized by", name: b.slots.some((x) => x.party === "COMPANY") ? "{client}" : "", title: "", showDate: true, date: "" }] })}>
            Add signature
          </AddButton>
        )}
        <SelectIn value={b.align} onChange={(v) => set({ ...b, align: v as B<"signatures">["align"] })} className="w-36" aria-label="Position">
          <option value="left">Left</option>
          <option value="center">Centre</option>
          <option value="right">Right</option>
        </SelectIn>
        {b.slots.length > 1 && (
          <SelectIn value={b.layout} onChange={(v) => set({ ...b, layout: v as "row" | "stack" })} className="w-40" aria-label="Layout">
            <option value="row">Side by side</option>
            <option value="stack">One under another</option>
          </SelectIn>
        )}
      </div>
    </div>
  );
}

export function ImageEditor({ b, set, opts }: { b: B<"image">; set: (b: B<"image">) => void; opts: StudioOpts }) {
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="block min-w-48 flex-1">
        <span className="mb-1 block text-footnote font-medium text-fg-2">Image</span>
        <SelectIn value={b.assetId ?? ""} onChange={(v) => set({ ...b, assetId: v || null })}>
          <option value="">Choose…</option>
          {opts.assets.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </SelectIn>
      </label>
      <label className="block w-24">
        <span className="mb-1 block text-footnote font-medium text-fg-2">Width (pt)</span>
        <NumIn value={b.width} min={20} max={500} onChange={(w) => w && set({ ...b, width: w })} />
      </label>
      <SelectIn value={b.align} onChange={(v) => set({ ...b, align: v as B<"image">["align"] })} className="w-28" aria-label="Alignment">
        <option value="left">Left</option>
        <option value="center">Centre</option>
        <option value="right">Right</option>
      </SelectIn>
    </div>
  );
}

export function SpacerEditor({ b, set }: { b: B<"spacer">; set: (b: B<"spacer">) => void }) {
  return (
    <div className="flex items-center gap-2">
      <NumIn value={b.height} min={2} max={400} onChange={(h) => h && set({ ...b, height: h })} className="w-24" aria-label="Height" />
      <span className="text-subhead text-fg-2">points of empty space</span>
    </div>
  );
}

/** Fresh blocks for "Add section". */
export function newBlock(type: Block["type"]): Block {
  const id = newId("b");
  switch (type) {
    case "richText":
      return { id, type, title: "New section", hidden: false, text: "" };
    case "table":
      return {
        id,
        type,
        title: "Table",
        hidden: false,
        numbered: true,
        columns: [
          { id: "n", label: "#", width: 0.55, align: "left" },
          { id: newId("c"), label: "Item", width: 3, align: "left" },
          { id: newId("c"), label: "Detail", width: 4, align: "left" },
        ],
        rows: [{ id: newId("r"), cells: {} }],
        total: { show: false, cells: {}, suffix: "" },
      };
    case "pricing":
      return {
        id,
        type,
        title: "Pricing",
        hidden: false,
        showAmount: true,
        showQty: false,
        columns: [],
        items: [{ id: newId("i"), description: "", qty: 1, unit: "", unitPrice: 0, cells: {} }],
        labels: { item: "Item", description: "Scope", qty: "Qty", unitPrice: "Rate", amount: "Amount ({currency})", subtotal: "Subtotal", total: "Total" },
        discount: null,
        tax: null,
        adjustments: [],
        balanceLabel: "Balance due",
      };
    case "paymentTerms":
      return { id, type, title: "Payment terms", hidden: false, items: [{ id: newId("t"), label: "100% payment", percent: 100, fixed: null, text: "on confirmation" }] };
    case "bullets":
      return { id, type, title: "Notes", hidden: false, items: [""] };
    case "closing":
      return { id, type, title: "", hidden: false, text: "Thank you for considering {company}.", align: "center", bold: true };
    case "signatures":
      return { id, type, title: "", hidden: false, layout: "row", align: "right", slots: [{ id: newId("s"), party: "COMPANY", signatoryId: null, imageAssetId: null, imageHeight: 40, label: "Authorized by", name: "", title: "", showDate: true, date: "" }] };
    case "spacer":
      return { id, type, title: "", hidden: false, height: 16 };
    case "pageBreak":
      return { id, type, title: "", hidden: false };
    case "image":
      return { id, type, title: "", hidden: false, assetId: null, width: 120, align: "left" };
  }
}
