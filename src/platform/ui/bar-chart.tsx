"use client";
import Link from "next/link";
import { useState } from "react";
import { formatMoney, toMajor } from "@/platform/money";
import { cn } from "./cn";

/**
 * Categorical slots 1 and 2 of the validated dataviz palette (light / dark steps). Series take them in this fixed
 * order and never cycle; the finance charts use the same pair.
 */
const SLOTS = ["bg-[#257de0] dark:bg-[#338ced]", "bg-[#f47230] dark:bg-[#e76624]"] as const;

export type ChartFormat = { kind: "count"; one: string; many: string } | { kind: "hours" } | { kind: "money"; currency: string };

export type ChartPoint = {
  key: string;
  /** Short axis label ("Mar", "12"). */
  tick: string;
  /** Full label for the tooltip and table ("Week of 3 March"). */
  title: string;
  values: number[];
  /** Extra line in the tooltip and table. */
  note?: string;
  /** Drawn quieter (e.g. a weekend day). */
  muted?: boolean;
};

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

function full(v: number, f: ChartFormat) {
  if (f.kind === "money") return formatMoney(v, f.currency);
  if (f.kind === "hours") return `${new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(v)} h`;
  return `${v} ${v === 1 ? f.one : f.many}`;
}

function axis(v: number, f: ChartFormat) {
  const n = f.kind === "money" ? toMajor(v, f.currency) : v;
  const s = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
  if (f.kind === "money") return f.currency === "BDT" ? `৳${s}` : `${f.currency} ${s}`;
  return f.kind === "hours" ? `${s}h` : s;
}

/**
 * Vertical bars on one axis, one or two series side by side. Hover or focus a column for exact figures;
 * "Show as table" gives the same numbers as text. A legend appears only for two series.
 */
export function BarChart({
  series,
  points,
  format,
  label,
  height = "h-48",
}: {
  series: string[];
  points: ChartPoint[];
  format: ChartFormat;
  /** Heading of the first table column ("Week", "Day", "Month"). */
  label: string;
  height?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = niceMax(Math.max(0, ...points.flatMap((p) => p.values)));
  // Integer counts never get a fractional mid tick.
  const ticks = (format.kind === "count" && max < 2 ? [0, 1] : [0, 0.5, 1]).map((t) => t * max);
  const dense = points.length > 8;
  const summary = (p: ChartPoint) => `${p.title}: ${series.map((s, i) => `${s} ${full(p.values[i] ?? 0, format)}`).join(", ")}${p.note ? `. ${p.note}` : ""}`;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {series.length > 1 ? (
          <div className="flex flex-wrap items-center gap-4 text-subhead text-fg-2">
            {series.map((s, i) => (
              <span key={s} className="flex items-center gap-1.5">
                <span className={cn("size-2.5 rounded-[3px]", SLOTS[i])} aria-hidden />
                {s}
              </span>
            ))}
          </div>
        ) : (
          <span />
        )}
        <button type="button" onClick={() => setTable((t) => !t)} className="text-subhead text-accent hover:underline">
          {table ? "Show chart" : "Show as table"}
        </button>
      </div>
      {table ? (
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-subhead">
            <thead className="sticky top-0 bg-surface text-left text-fg-2">
              <tr className="border-b border-separator">
                <th className="py-2 font-medium">{label}</th>
                {series.map((s) => (
                  <th key={s} className="py-2 text-right font-medium">
                    {s}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="num">
              {points.map((p) => (
                <tr key={p.key} className="border-b border-separator last:border-0">
                  <td className="py-1.5">
                    {p.title}
                    {p.note && <span className="block text-footnote text-fg-2">{p.note}</span>}
                  </td>
                  {series.map((s, i) => (
                    <td key={s} className="py-1.5 text-right">
                      {full(p.values[i] ?? 0, format)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative pl-12 pt-2">
          {/* Recessive grid and the one y-axis. */}
          <div className="pointer-events-none absolute bottom-6 left-0 right-0 top-2">
            {ticks.map((t) => (
              <div key={t} className="absolute left-0 right-0 flex translate-y-1/2 items-center" style={{ bottom: `${(t / max) * 100}%` }}>
                <span className="num w-10 shrink-0 pr-2 text-right text-footnote text-fg-3">{axis(t, format)}</span>
                <span className="h-px flex-1 bg-separator" />
              </div>
            ))}
          </div>
          <div className={cn("relative flex items-stretch", height)} onMouseLeave={() => setHover(null)}>
            {points.map((p, i) => (
              <div
                key={p.key}
                className={cn("relative flex min-w-0 flex-1 flex-col items-center rounded-[6px] outline-none focus-visible:ring-2 focus-visible:ring-accent", hover === i && "bg-hover/60")}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                tabIndex={0}
                aria-label={summary(p)}
              >
                <div className={cn("flex w-full flex-1 items-end justify-center gap-[2px]", series.length > 1 ? "px-[14%]" : "px-[22%]")}>
                  {series.map((s, si) => (
                    <div
                      key={s}
                      className={cn("w-full max-w-5 rounded-t-[4px]", SLOTS[si], p.muted && "opacity-40")}
                      style={{ height: `${Math.max(0, ((p.values[si] ?? 0) / max) * 100)}%` }}
                    />
                  ))}
                </div>
                <span className={cn("h-6 truncate pt-1 text-footnote", p.muted ? "text-fg-3" : "text-fg-2", dense && i % 2 === 1 && "max-sm:invisible")}>{p.tick}</span>
                {hover === i && (
                  <div
                    className={cn(
                      "pointer-events-none absolute bottom-full z-10 mb-1 w-52 rounded-[10px] bg-raised p-2.5 text-footnote shadow-float",
                      i > points.length / 2 ? "right-0" : "left-0",
                    )}
                  >
                    <p className="mb-1 font-semibold text-fg">{p.title}</p>
                    {series.map((s, si) => (
                      <p key={s} className="flex items-center justify-between gap-2 text-fg-2">
                        <span className="flex items-center gap-1.5">
                          <span className={cn("size-2 rounded-[2px]", SLOTS[si])} />
                          {s}
                        </span>
                        <span className="num text-fg">{full(p.values[si] ?? 0, format)}</span>
                      </p>
                    ))}
                    {p.note && <p className="mt-1 border-t border-separator pt-1 text-fg-2">{p.note}</p>}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Horizontal bars for a breakdown of one measure (one series, so no legend; values in text ink at the row end). */
export function BreakdownBars({ rows, format }: { rows: { key: string; label: string; value: number; href?: string }[]; format: ChartFormat }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  const total = rows.reduce((s, r) => s + r.value, 0);
  return (
    <ul className="space-y-3">
      {rows.map((r) => {
        const pct = total ? Math.round((r.value / total) * 100) : 0;
        const body = (
          <>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-subhead">
              <span className="truncate text-fg">{r.label}</span>
              <span className="num shrink-0 text-fg-2">
                {full(r.value, format)} <span className="text-fg-3">· {pct}%</span>
              </span>
            </div>
            <div className="h-2 rounded-full bg-press">
              <div className={cn("h-2 rounded-full", SLOTS[0])} style={{ width: `${(r.value / max) * 100}%` }} />
            </div>
          </>
        );
        return (
          <li key={r.key} title={`${r.label}: ${full(r.value, format)} (${pct}%)`}>
            {r.href ? (
              <Link href={r.href} className="-mx-2 block rounded-[8px] px-2 py-1 hover:bg-hover">
                {body}
              </Link>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ul>
  );
}
