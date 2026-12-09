import { CheckCircle2, CircleAlert, TriangleAlert } from "lucide-react";
import { cn } from "@/platform/ui/cn";

export type Health = "ok" | "warning" | "error" | "off";

const ICON = {
  ok: <CheckCircle2 className="text-success" aria-hidden />,
  warning: <TriangleAlert className="text-[#b26f00] dark:text-warning" aria-hidden />,
  error: <CircleAlert className="text-danger" aria-hidden />,
  off: <CircleAlert className="text-fg-3" aria-hidden />,
};
const WORD = { ok: "Working", warning: "Needs a look", error: "Not working", off: "Not set up" };

/** One service on Settings → System: icon + word (never colour alone), a headline and a few facts. */
export function StatusCard({ title, health, headline, children, action }: { title: string; health: Health; headline: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col rounded-group border border-separator bg-surface p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-headline font-semibold">{title}</h2>
        <span className="flex items-center gap-1.5 text-footnote font-semibold text-fg-2 [&_svg]:size-4">
          {ICON[health]}
          {WORD[health]}
        </span>
      </div>
      <p className={cn("mt-2 text-body", health === "error" ? "text-danger" : "text-fg")}>{headline}</p>
      {children && <div className="mt-3 space-y-1 text-subhead text-fg-2">{children}</div>}
      {action && <div className="mt-auto pt-4">{action}</div>}
    </section>
  );
}
