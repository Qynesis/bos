import { cn } from "./cn";

export type Tone = "neutral" | "accent" | "success" | "danger" | "warning" | "purple";

const tones: Record<Tone, string> = {
  neutral: "bg-press text-fg-2",
  accent: "bg-accent-soft text-accent",
  success: "bg-success-soft text-success",
  danger: "bg-danger-soft text-danger",
  warning: "bg-warning-soft text-[#b26f00] dark:text-warning",
  purple: "bg-purple-soft text-purple",
};

export function Badge({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-footnote font-semibold whitespace-nowrap", tones[tone], className)}>
      {children}
    </span>
  );
}

/** A small colored dot + text, for statuses inside dense rows. */
export function StatusDot({ tone = "neutral", children }: { tone?: Tone; children: React.ReactNode }) {
  const dot: Record<Tone, string> = {
    neutral: "bg-fg-3",
    accent: "bg-accent",
    success: "bg-success",
    danger: "bg-danger",
    warning: "bg-warning",
    purple: "bg-purple",
  };
  return (
    <span className="inline-flex items-center gap-1.5 text-subhead text-fg-2">
      <span className={cn("size-2 rounded-full", dot[tone])} aria-hidden />
      {children}
    </span>
  );
}

/** Marks staff-only information. Never rendered on client-facing screens. */
export function InternalBadge({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex h-5 items-center gap-1 rounded-full bg-purple-soft px-2 text-footnote font-semibold text-purple", className)} title="Internal: never shown to clients">
      <svg viewBox="0 0 24 24" className="size-3" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
        <rect x="4" y="11" width="16" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </svg>
      Internal
    </span>
  );
}
