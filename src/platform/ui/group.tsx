import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "./cn";

/**
 * Grouped inset list (iOS Settings style): an optional header, a rounded surface of rows separated by hairlines
 * inset from the leading edge, and an optional footer note. The primary content container in BOS.
 */
export function Group({
  title,
  description,
  footer,
  action,
  className,
  bodyClassName,
  inset = 16,
  children,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  footer?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  /** Leading inset (px) of the separator lines; 56 aligns them with text after an icon. */
  inset?: number;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("min-w-0", className)}>
      {(title || action) && (
        <div className="flex items-end justify-between gap-3 px-4 pb-2">
          <div className="min-w-0">
            {title && <h2 className="text-headline font-semibold text-fg">{title}</h2>}
            {description && <p className="text-subhead text-fg-2 mt-0.5">{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div
        style={{ ["--inset" as string]: `${inset}px` }}
        className={cn(
          "inset-rows inset-lead overflow-hidden rounded-group bg-surface border border-separator dark:border-separator",
          bodyClassName,
        )}
      >
        {children}
      </div>
      {footer && <p className="px-4 pt-2 text-footnote text-fg-2">{footer}</p>}
    </section>
  );
}

type RowProps = {
  icon?: React.ReactNode;
  /** Tinted square behind the icon (Settings-app style). */
  iconTone?: "accent" | "success" | "danger" | "warning" | "purple" | "neutral";
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  value?: React.ReactNode;
  href?: string;
  onClick?: () => void;
  chevron?: boolean;
  /** Full page load instead of client-side navigation (e.g. entering client mode). */
  document?: boolean;
  className?: string;
  children?: React.ReactNode;
};

const tones = {
  accent: "bg-accent text-white",
  success: "bg-success text-white",
  danger: "bg-danger text-white",
  warning: "bg-warning text-white",
  purple: "bg-purple text-white",
  neutral: "bg-press text-fg-2",
};

export function Row({ icon, iconTone, title, subtitle, value, href, onClick, chevron, document: fullLoad, className, children }: RowProps) {
  const interactive = Boolean(href || onClick);
  const inner = (
    <>
      {icon && (
        <span
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-[7px] [&_svg]:size-4",
            iconTone ? tones[iconTone] : "text-fg-2",
          )}
        >
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body text-fg">{title}</span>
        {subtitle && <span className="block truncate text-subhead text-fg-2 mt-0.5">{subtitle}</span>}
      </span>
      {value !== undefined && <span className="shrink-0 text-body text-fg-2 num text-right">{value}</span>}
      {children}
      {(chevron ?? Boolean(href)) && <ChevronRight className="size-4 shrink-0 text-fg-3" aria-hidden />}
    </>
  );
  const cls = cn(
    "flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left",
    interactive && "transition-colors hover:bg-hover active:bg-press",
    className,
  );
  if (href && fullLoad)
    return (
      <a href={href} className={cls}>
        {inner}
      </a>
    );
  if (href)
    return (
      <Link href={href} className={cls}>
        {inner}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={cls}>
        {inner}
      </button>
    );
  return <div className={cls}>{inner}</div>;
}

/** Label/value pair for detail views. */
export function KV({ label, children, className }: { label: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-h-11 items-start justify-between gap-6 px-4 py-2.5", className)}>
      <span className="shrink-0 text-body text-fg-2">{label}</span>
      <span className="min-w-0 text-right text-body text-fg break-words">{children ?? <span className="text-fg-3">—</span>}</span>
    </div>
  );
}

/** Plain grouped surface for forms and free content (no row separators). */
export function Panel({ title, description, action, className, children }: { title?: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("min-w-0", className)}>
      {(title || action) && (
        <div className="flex items-end justify-between gap-3 px-4 pb-2">
          <div className="min-w-0">
            {title && <h2 className="text-headline font-semibold text-fg">{title}</h2>}
            {description && <p className="mt-0.5 text-subhead text-fg-2">{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div className="space-y-4 rounded-group border border-separator bg-surface p-5">{children}</div>
    </section>
  );
}
