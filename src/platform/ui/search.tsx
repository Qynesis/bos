"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { cn } from "./cn";

/** Search box that keeps the query in the URL (?q=), debounced, so lists stay shareable and server-filtered. */
export function SearchField({ placeholder = "Search", className, param = "q" }: { placeholder?: string; className?: string; param?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [value, setValue] = useState(params.get(param) ?? "");
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => {
      const next = new URLSearchParams(params.toString());
      if (value.trim()) next.set(param, value.trim());
      else next.delete(param);
      next.delete("page");
      router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-3" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-9 w-full rounded-full bg-press pl-9 pr-8 text-body text-fg placeholder:text-fg-2 outline-none focus:bg-surface focus:ring-2 focus:ring-accent [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button type="button" onClick={() => setValue("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-fg-2 hover:text-fg" aria-label="Clear search">
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

/** A compact select whose value lives in the URL (?param=), for list filters. An empty value removes the param. */
export function ParamSelect({
  param,
  label,
  className,
  children,
}: {
  param: string;
  /** Accessible name; the first option usually reads as the "any" choice. */
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <select
      aria-label={label}
      title={label}
      value={params.get(param) ?? ""}
      onChange={(e) => {
        const next = new URLSearchParams(params.toString());
        if (e.target.value) next.set(param, e.target.value);
        else next.delete(param);
        next.delete("page");
        router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
      }}
      className={cn(
        "select-chevron h-9 max-w-full appearance-none truncate rounded-full bg-press pl-4 pr-9 text-subhead font-medium text-fg outline-none focus:ring-2 focus:ring-accent",
        params.get(param) && "bg-accent-soft text-accent",
        className,
      )}
    >
      {children}
    </select>
  );
}
