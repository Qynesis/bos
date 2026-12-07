"use client";
import { useState } from "react";
import { formatMoney, toMajor } from "@/platform/money";
import { cn } from "@/platform/ui/cn";

// Categorical slots 1 and 2 (validated pair, light/dark steps), per the dataviz reference palette.
const SERIES = {
  income: "bg-[#257de0] dark:bg-[#338ced]",
  expense: "bg-[#f47230] dark:bg-[#e76624]",
};

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

function compact(minor: number, currency: string) {
  const major = toMajor(minor, currency);
  const s = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(major);
  return `${currency === "BDT" ? "৳" : `${currency} `}${s}`;
}

const MONTH = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });
const MONTH_YEAR = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" });

function Legend() {
  return (
    <div className="flex items-center gap-4 text-subhead text-fg-2">
      <span className="flex items-center gap-1.5">
        <span className={cn("size-2.5 rounded-[3px]", SERIES.income)} aria-hidden />
        Income
      </span>
      <span className="flex items-center gap-1.5">
        <span className={cn("size-2.5 rounded-[3px]", SERIES.expense)} aria-hidden />
        Expenses
      </span>
    </div>
  );
}

/** Income vs expenses per month: paired bars on one axis, hover a month for exact figures. */
export function MonthlyChart({ months, currency }: { months: { month: string; income: number; expense: number }[]; currency: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = niceMax(Math.max(...months.flatMap((m) => [m.income, m.expense]), 0));
  const ticks = [0, 0.5, 1].map((t) => t * max);
  const h = (v: number) => `${Math.max(0, (v / max) * 100)}%`;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Legend />
        <button type="button" onClick={() => setTable((t) => !t)} className="text-subhead text-accent hover:underline">
          {table ? "Show chart" : "Show as table"}
        </button>
      </div>
      {table ? (
        <div className="overflow-x-auto">
          <table className="w-full text-subhead">
            <thead className="text-left text-fg-2">
              <tr className="border-b border-separator">
                <th className="py-2 font-medium">Month</th>
                <th className="py-2 text-right font-medium">Income</th>
                <th className="py-2 text-right font-medium">Expenses</th>
                <th className="py-2 text-right font-medium">Net</th>
              </tr>
            </thead>
            <tbody className="num">
              {months.map((m) => (
                <tr key={m.month} className="border-b border-separator last:border-0">
                  <td className="py-1.5">{MONTH_YEAR.format(new Date(`${m.month}-01T00:00:00Z`))}</td>
                  <td className="py-1.5 text-right">{formatMoney(m.income, currency)}</td>
                  <td className="py-1.5 text-right">{formatMoney(m.expense, currency)}</td>
                  <td className="py-1.5 text-right font-medium">{formatMoney(m.income - m.expense, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative pl-14 pt-2">
          {/* Recessive grid and one y-axis. */}
          <div className="pointer-events-none absolute left-0 right-0 top-2 bottom-6">
            {ticks.map((t) => (
              <div key={t} className="absolute left-0 right-0 flex translate-y-1/2 items-center" style={{ bottom: `${(t / max) * 100}%` }}>
                <span className="num w-12 shrink-0 pr-2 text-right text-footnote text-fg-3">{compact(t, currency)}</span>
                <span className="h-px flex-1 bg-separator" />
              </div>
            ))}
          </div>
          <div className="relative flex h-56 items-stretch" onMouseLeave={() => setHover(null)}>
            {months.map((m, i) => (
              <div
                key={m.month}
                className={cn("relative flex flex-1 flex-col items-center", hover === i && "bg-hover/60 rounded-[6px]")}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                tabIndex={0}
                aria-label={`${MONTH_YEAR.format(new Date(`${m.month}-01T00:00:00Z`))}: income ${formatMoney(m.income, currency)}, expenses ${formatMoney(m.expense, currency)}`}
              >
                <div className="flex w-full flex-1 items-end justify-center gap-[2px] px-[18%]">
                  <div className={cn("w-full max-w-4 rounded-t-[4px]", SERIES.income)} style={{ height: h(m.income) }} />
                  <div className={cn("w-full max-w-4 rounded-t-[4px]", SERIES.expense)} style={{ height: h(m.expense) }} />
                </div>
                <span className="h-6 pt-1 text-footnote text-fg-2">{MONTH.format(new Date(`${m.month}-01T00:00:00Z`))}</span>
                {hover === i && (
                  <div className={cn("pointer-events-none absolute bottom-full z-10 mb-1 w-48 rounded-[10px] bg-raised p-2.5 text-footnote shadow-float", i > months.length / 2 ? "right-0" : "left-0")}>
                    <p className="mb-1 font-semibold text-fg">{MONTH_YEAR.format(new Date(`${m.month}-01T00:00:00Z`))}</p>
                    <p className="flex items-center justify-between gap-2 text-fg-2">
                      <span className="flex items-center gap-1.5">
                        <span className={cn("size-2 rounded-[2px]", SERIES.income)} />
                        Income
                      </span>
                      <span className="num text-fg">{formatMoney(m.income, currency)}</span>
                    </p>
                    <p className="flex items-center justify-between gap-2 text-fg-2">
                      <span className="flex items-center gap-1.5">
                        <span className={cn("size-2 rounded-[2px]", SERIES.expense)} />
                        Expenses
                      </span>
                      <span className="num text-fg">{formatMoney(m.expense, currency)}</span>
                    </p>
                    <p className="mt-1 flex justify-between border-t border-separator pt-1 text-fg-2">
                      Net <span className="num font-semibold text-fg">{formatMoney(m.income - m.expense, currency)}</span>
                    </p>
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

/** Spending per category: one series, so no legend; values are printed at the bar ends in text ink. */
export function CategoryBars({ rows, currency }: { rows: { id: string; name: string; amount: number }[]; currency: string }) {
  const max = Math.max(...rows.map((r) => r.amount), 1);
  const total = rows.reduce((s, r) => s + r.amount, 0);
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.id} title={`${r.name}: ${formatMoney(r.amount, currency)} (${total ? Math.round((r.amount / total) * 100) : 0}%)`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-subhead">
            <span className="truncate text-fg">{r.name}</span>
            <span className="num shrink-0 text-fg-2">
              {formatMoney(r.amount, currency)} <span className="text-fg-3">· {total ? Math.round((r.amount / total) * 100) : 0}%</span>
            </span>
          </div>
          <div className="h-2 rounded-full bg-press">
            <div className="h-2 rounded-full bg-[#257de0] dark:bg-[#338ced]" style={{ width: `${Math.max(0, (r.amount / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
