"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { cn } from "./cn";

/**
 * Page with an Apple-style large title that collapses into the translucent toolbar as you scroll —
 * the one signature motion in BOS. Actions stay in the toolbar.
 */
export function Page({
  title,
  subtitle,
  actions,
  back,
  width = "default",
  children,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
  width?: "default" | "wide" | "full" | "narrow";
  children: React.ReactNode;
  className?: string;
}) {
  const sentinel = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setCollapsed(!e.isIntersecting), { rootMargin: "-56px 0px 0px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Full screen width everywhere (user preference); "narrow" only caps very long single-column reading text.
  const max = { narrow: "max-w-none", default: "max-w-none", wide: "max-w-none", full: "max-w-none" }[width];

  return (
    <div className="min-h-dvh">
      <header
        className={cn(
          "material sticky top-0 z-30 flex h-14 items-center gap-2 px-4 transition-[box-shadow] duration-200 md:px-6",
          collapsed && "shadow-[inset_0_-1px_0_var(--separator)]",
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1">
          {back && (
            <Link
              href={back.href}
              className="-ml-2 flex shrink-0 items-center rounded-full py-1.5 pl-1 pr-2.5 text-body text-accent hover:bg-accent-soft"
            >
              <ChevronLeft className="size-5" aria-hidden />
              <span className="max-w-[7rem] truncate sm:max-w-[12rem]">{back.label}</span>
            </Link>
          )}
          <span
            aria-hidden={!collapsed}
            className={cn(
              "truncate text-headline font-semibold transition-all duration-200 ease-out-soft",
              collapsed ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0",
            )}
          >
            {title}
          </span>
        </div>
        {/* On narrow screens the actions scroll sideways rather than covering the back link. */}
        {actions && <div className={cn("-mr-4 flex min-w-0 shrink items-center gap-2 overflow-x-auto pr-4 scrollbar-none md:mr-0 md:max-w-none md:shrink-0 md:overflow-visible md:pr-0", back && "max-w-[65%]")}>{actions}</div>}
      </header>
      <div className={cn("w-full px-4 pb-24 md:px-8 2xl:px-12", max, className)}>
        <div className="pb-6 pt-2">
          <h1 className="text-large-title font-bold text-fg">{title}</h1>
          {subtitle && <div className="mt-1 text-body text-fg-2">{subtitle}</div>}
          <div ref={sentinel} aria-hidden className="h-px" />
        </div>
        {children}
      </div>
    </div>
  );
}
