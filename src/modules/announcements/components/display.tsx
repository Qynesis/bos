import Link from "next/link";
import { Megaphone, Pin } from "lucide-react";
import { Badge } from "@/platform/ui/badge";
import { cn } from "@/platform/ui/cn";
import { relativeTime } from "@/platform/lib/dates";
import { audienceLabel } from "../schema";
import type { AnnouncementItem } from "../queries";

/** One announcement in a list: who, to whom, when, and what is expected of the reader. */
export function AnnouncementRow({ a, action, compact }: { a: AnnouncementItem; action?: React.ReactNode; compact?: boolean }) {
  const waiting = a.requireAck && !a.acked && !a.mineAuthor && !a.withdrawn;
  const unseen = !a.seen && !a.mineAuthor && !a.withdrawn;
  return (
    <div className={cn("relative flex items-start gap-3 px-4 hover:bg-hover", compact ? "py-3" : "py-3.5", a.withdrawn && "opacity-60")}>
      <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[9px] [&_svg]:size-4", a.pinned ? "bg-accent text-white" : "bg-press text-fg-2")}>
        {a.pinned ? <Pin aria-label="Pinned" /> : <Megaphone aria-hidden />}
      </span>
      <Link href={`/manage/announcements/${a.id}`} className="min-w-0 flex-1 after:absolute after:inset-0">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={cn("text-body text-fg", unseen ? "font-semibold" : "font-medium", a.withdrawn && "line-through decoration-fg-3")}>{a.title}</span>
          {unseen && <span className="size-2 rounded-full bg-accent" aria-label="New" />}
          {waiting && <Badge tone="warning">Please confirm</Badge>}
          {a.withdrawn && <Badge>Withdrawn</Badge>}
        </span>
        {!compact && <span className="mt-0.5 line-clamp-2 block whitespace-pre-line text-subhead text-fg-2">{a.excerpt}</span>}
        <span className="mt-1 block text-footnote text-fg-3">
          {a.author} · {audienceLabel(a)} · {relativeTime(a.at)}
          {a.requireAck && !waiting && !a.withdrawn && (a.mineAuthor ? " · asks for confirmation" : " · confirmed")}
        </span>
      </Link>
      {action && <span className="relative z-10 shrink-0">{action}</span>}
    </div>
  );
}
