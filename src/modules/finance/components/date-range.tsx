"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/platform/ui/cn";

/** From/to date filters kept in the URL (?from=&to=). */
export function DateRangeParams({ className, max }: { className?: string; max: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    next.delete("period");
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
  };
  const input = "h-9 rounded-full bg-press px-3 text-subhead text-fg outline-none focus:ring-2 focus:ring-accent";
  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <input type="date" aria-label="From date" max={max} value={params.get("from") ?? ""} onChange={(e) => set("from", e.target.value)} className={input} />
      <span className="text-fg-3">–</span>
      <input type="date" aria-label="To date" max={max} value={params.get("to") ?? ""} onChange={(e) => set("to", e.target.value)} className={input} />
    </div>
  );
}
