"use client";
import Link from "next/link";
import { cn } from "./cn";

type Opt<T extends string> = { value: T; label: React.ReactNode; count?: number };

const track = "inline-flex rounded-[9px] bg-press p-0.5 text-subhead font-medium";
const seg = "relative flex h-7 items-center justify-center gap-1.5 rounded-[7px] px-3 transition-all duration-150 whitespace-nowrap";
const on = "bg-surface text-fg shadow-[0_1px_3px_rgba(0,0,0,0.12),0_0_0_0.5px_rgba(0,0,0,0.04)] dark:bg-[#3a3d42]";
const off = "text-fg-2 hover:text-fg";

/** iOS segmented control for switching views of the same content. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
  "aria-label": ariaLabel,
}: {
  options: Opt<T>[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn(track, className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(seg, o.value === value ? on : off)}
        >
          {o.label}
          {o.count !== undefined && <span className="num text-fg-3">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Same look, navigating via links (filters kept in the URL). */
export function SegmentedLinks({ options, value, className }: { options: { value: string; label: React.ReactNode; href: string; count?: number }[]; value: string; className?: string }) {
  return (
    <nav className={cn(track, "max-w-full overflow-x-auto scrollbar-thin", className)}>
      {options.map((o) => (
        <Link key={o.value} href={o.href} aria-current={o.value === value ? "page" : undefined} className={cn(seg, o.value === value ? on : off)} scroll={false}>
          {o.label}
          {o.count !== undefined && <span className="num text-fg-3">{o.count}</span>}
        </Link>
      ))}
    </nav>
  );
}
