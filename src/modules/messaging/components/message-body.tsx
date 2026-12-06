import { Fragment } from "react";
import { cn } from "@/platform/ui/cn";

const URL_RE = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g;

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Builds a matcher for "@Full Name" mentions of the channel's people (longest names first). */
export function mentionMatcher(names: string[]) {
  const sorted = [...new Set(names)].filter(Boolean).sort((a, b) => b.length - a.length);
  if (!sorted.length) return null;
  return new RegExp(`@(${sorted.map(escapeRe).join("|")})(?![\\p{L}\\p{N}])`, "giu");
}

function withMentions(text: string, matcher: RegExp | null, me: string, keyBase: string) {
  if (!matcher) return [text];
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(matcher)) {
    const i = m.index ?? 0;
    if (i > last) out.push(text.slice(last, i));
    const self = m[1].toLowerCase() === me.toLowerCase();
    out.push(
      <span key={`${keyBase}-${i}`} className={cn("rounded px-0.5 font-semibold", self ? "bg-warning-soft text-fg" : "text-accent")}>
        {m[0]}
      </span>,
    );
    last = i + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Message text: keeps line breaks, links URLs, highlights mentions (yours stand out). */
export function MessageBody({ text, matcher, me }: { text: string; matcher: RegExp | null; me: string }) {
  const parts = text.split(URL_RE);
  return (
    <p className="whitespace-pre-wrap break-words text-body leading-[1.45]">
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow" className="text-accent underline-offset-2 hover:underline">
            {part}
          </a>
        ) : (
          <Fragment key={i}>{withMentions(part, matcher, me, String(i))}</Fragment>
        ),
      )}
    </p>
  );
}
