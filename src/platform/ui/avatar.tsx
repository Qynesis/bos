import { cn } from "./cn";

const palette = ["#1D9BF0", "#7856FF", "#00BA7C", "#F91880", "#FF7A00", "#14B8A6", "#6366F1"];

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")).toUpperCase() || "?";
}

export function Avatar({ name, src, size = 32, className }: { name: string; src?: string | null; size?: number; className?: string }) {
  const color = palette[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % palette.length];
  return src ? (
    <img src={src} alt="" width={size} height={size} className={cn("rounded-full object-cover shrink-0", className)} style={{ width: size, height: size }} />
  ) : (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white", className)}
      style={{ width: size, height: size, background: color, fontSize: Math.max(10, size * 0.38) }}
    >
      {initials(name)}
    </span>
  );
}

export function AvatarStack({ names, max = 4, size = 24 }: { names: string[]; max?: number; size?: number }) {
  const shown = names.slice(0, max);
  return (
    <span className="inline-flex items-center">
      {shown.map((n, i) => (
        <span key={n + i} className="-ml-1.5 first:ml-0 rounded-full ring-2 ring-surface" title={n}>
          <Avatar name={n} size={size} />
        </span>
      ))}
      {names.length > max && <span className="ml-1.5 text-footnote text-fg-2">+{names.length - max}</span>}
    </span>
  );
}
