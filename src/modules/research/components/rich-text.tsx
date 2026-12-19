import { cn } from "@/platform/ui/cn";
import { formulaLines, mathRuns } from "../maths";
import { textBlocks, textRuns } from "../text";

function Line({ text }: { text: string }) {
  return textRuns(text).map((r, i) =>
    r.href ? (
      <a key={i} href={r.href} target="_blank" rel="noopener noreferrer" className="break-all text-accent hover:underline">
        {r.text}
      </a>
    ) : r.bold ? (
      <strong key={i} className="font-semibold">
        {r.text}
      </strong>
    ) : (
      <span key={i}>{r.text}</span>
    ),
  );
}

/** Plain text as people typed it: line breaks, "- " bullets, **bold** and clickable addresses. */
export function RichText({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn("break-words text-body leading-relaxed", className)}>
      {textBlocks(text).map((b, i) =>
        b.kind === "li" ? (
          <p key={i} className={cn("flex gap-2 pl-1", b.gap && "mt-2")}>
            <span aria-hidden>•</span>
            <span className="min-w-0">
              <Line text={b.text} />
            </span>
          </p>
        ) : (
          <p key={i} className={cn(b.gap && "mt-2")}>
            <Line text={b.text} />
          </p>
        ),
      )}
    </div>
  );
}

export function Formulas({ text, className }: { text: string; className?: string }) {
  const lines = formulaLines(text);
  if (!lines.length) return null;
  return (
    <div className={cn("overflow-x-auto rounded-control border-l-[3px] border-accent bg-grouped px-4 py-3 font-[Cambria_Math,Cambria,Georgia,serif] text-[1.0625rem] italic leading-8 dark:bg-press scrollbar-thin", className)}>
      {lines.map((l, i) => (
        <p key={i} className="whitespace-nowrap">
          {mathRuns(l).map((r, j) =>
            r.level === "sup" ? <sup key={j}>{r.text}</sup> : r.level === "sub" ? <sub key={j}>{r.text}</sub> : <span key={j} className="whitespace-pre">{r.text}</span>,
          )}
        </p>
      ))}
    </div>
  );
}
