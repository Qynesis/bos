import { useState } from "react";
import { currencyDigits, formatMoney, parseMoney } from "@/platform/money";
import { cn } from "@/platform/ui/cn";

const base =
  "w-full rounded-control border border-line bg-surface px-3 text-body text-fg placeholder:text-fg-3 transition-colors focus:border-accent focus:outline-none focus:ring-3 focus:ring-accent-soft disabled:opacity-60";

export function TextIn({ value, onChange, className, ...props }: Omit<React.ComponentProps<"input">, "value" | "onChange"> & { value: string; onChange: (v: string) => void }) {
  return <input value={value} onChange={(e) => onChange(e.target.value)} className={cn(base, "h-9", className)} {...props} />;
}

/** Textarea that grows with its content. */
export function AreaIn({ value, onChange, className, minRows = 2, ...props }: Omit<React.ComponentProps<"textarea">, "value" | "onChange"> & { value: string; onChange: (v: string) => void; minRows?: number }) {
  const rows = Math.min(16, Math.max(minRows, value.split("\n").length + Math.floor(value.length / 70)));
  return <textarea value={value} rows={rows} onChange={(e) => onChange(e.target.value)} className={cn(base, "resize-y py-2 leading-[1.45]", className)} {...props} />;
}

/** Number field that keeps what the person types and reports valid numbers only. */
export function NumIn({ value, onChange, min, max, step, className, ...props }: Omit<React.ComponentProps<"input">, "value" | "onChange" | "type"> & { value: number | null; onChange: (v: number | null) => void; min?: number; max?: number }) {
  const [text, setText] = useState(value === null ? "" : String(value));
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    if (Number(text) !== value) setText(value === null ? "" : String(value));
  }
  return (
    <input
      inputMode="decimal"
      value={text}
      onChange={(e) => {
        const t = e.target.value;
        setText(t);
        if (t.trim() === "") return onChange(null);
        const n = Number(t);
        if (Number.isFinite(n) && (min === undefined || n >= min) && (max === undefined || n <= max)) onChange(n);
      }}
      step={step}
      className={cn(base, "num h-9 text-right", className)}
      {...props}
    />
  );
}

/** Money in major units ("14,000"), stored as integer minor units. */
export function MoneyIn({ value, currency, onChange, className, allowNegative, ...props }: Omit<React.ComponentProps<"input">, "value" | "onChange"> & { value: number; currency: string; onChange: (minor: number) => void; allowNegative?: boolean }) {
  const show = (v: number) => (v === 0 ? "" : formatMoney(v, currency, "none"));
  const [text, setText] = useState(show(value));
  const [seen, setSeen] = useState(value);
  const [focused, setFocused] = useState(false);
  if (seen !== value) {
    setSeen(value);
    if (!focused) setText(show(value));
  }
  return (
    <input
      inputMode="decimal"
      value={text}
      placeholder={currencyDigits(currency) ? "0.00" : "0"}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        setText(show(value));
      }}
      onChange={(e) => {
        const t = e.target.value;
        setText(t);
        const minor = t.trim() === "" ? 0 : parseMoney(t, currency);
        if (minor !== null && (allowNegative || minor >= 0)) onChange(minor);
      }}
      className={cn(base, "num h-9 text-right", className)}
      {...props}
    />
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 py-1 text-body">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
      <span>
        {label}
        {hint && <span className="block text-footnote text-fg-2">{hint}</span>}
      </span>
    </label>
  );
}

/** Field caption. Use as="span" inside a wrapping <label>. */
export function Label({ children, htmlFor, className, as = "label" }: { children: React.ReactNode; htmlFor?: string; className?: string; as?: "label" | "span" }) {
  const cls = cn("mb-1 block text-footnote font-medium text-fg-2", className);
  return as === "span" ? <span className={cls}>{children}</span> : <label htmlFor={htmlFor} className={cls}>{children}</label>;
}

export function SelectIn({ value, onChange, className, children, ...props }: Omit<React.ComponentProps<"select">, "value" | "onChange"> & { value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={cn(base, "h-9 pr-8", className)} {...props}>
      {children}
    </select>
  );
}
