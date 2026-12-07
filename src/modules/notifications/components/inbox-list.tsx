"use client";
import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bell, Check, CircleDot, FileText, FolderKanban, MessageSquare, Ticket, Wallet } from "lucide-react";
import type { ActionResult } from "@/platform/action";
import { Tip } from "@/platform/ui/controls";
import { cn } from "@/platform/ui/cn";

type Row = { id: string; type: string; title: string; body: string | null; url: string | null; readAt: Date | null; createdAt: Date; when: string; group: string };

function TypeIcon({ type }: { type: string }) {
  const cls = "size-[18px]";
  if (type.startsWith("ticket.")) return <Ticket className={cls} />;
  if (type.startsWith("project.") || type.startsWith("intake.")) return <FolderKanban className={cls} />;
  if (type.startsWith("message.")) return <MessageSquare className={cls} />;
  if (type.startsWith("document.")) return <FileText className={cls} />;
  if (type.startsWith("ledger.")) return <Wallet className={cls} />;
  return <Bell className={cls} />;
}

/** Notifications grouped by day. Opening one marks it read; the dot toggles read without opening. */
export function InboxList({ rows, readAction }: { rows: Row[]; readAction: (id: string, read: boolean) => Promise<ActionResult<void>> }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [list, setRead] = useOptimistic(rows, (cur, { id, read }: { id: string; read: boolean }) => cur.map((r) => (r.id === id ? { ...r, readAt: read ? new Date() : null } : r)));
  const groups: { label: string; items: Row[] }[] = [];
  for (const r of list) {
    const g = groups.at(-1);
    if (g && g.label === r.group) g.items.push(r);
    else groups.push({ label: r.group, items: [r] });
  }
  const toggle = (r: Row) =>
    start(async () => {
      setRead({ id: r.id, read: !r.readAt });
      const res = await readAction(r.id, !r.readAt);
      if (!res.ok) toast.error(res.error);
      router.refresh();
    });

  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <section key={g.label}>
          <h2 className="px-4 pb-2 text-subhead font-semibold text-fg-2">{g.label}</h2>
          <ul className="divide-y divide-separator overflow-hidden rounded-group border border-separator bg-surface">
            {g.items.map((r) => (
              <li key={r.id} className={cn("group flex items-start gap-3 px-4 py-3", !r.readAt && "bg-accent-soft/40")}>
                <span className={cn("mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full", r.readAt ? "bg-press text-fg-2" : "bg-accent text-on-accent")}>
                  <TypeIcon type={r.type} />
                </span>
                {/* A plain link (no prefetch): following it marks the notification read. */}
                <a href={`/manage/notifications/${r.id}`} className="min-w-0 flex-1 rounded-sm focus-visible:outline-2 focus-visible:outline-accent">
                  <span className={cn("block text-body", r.readAt ? "text-fg" : "font-semibold")}>{r.title}</span>
                  {r.body && <span className="mt-0.5 line-clamp-2 block text-subhead text-fg-2">{r.body}</span>}
                  <span className="mt-1 block text-footnote text-fg-3">{r.when}</span>
                </a>
                <Tip label={r.readAt ? "Mark as unread" : "Mark as read"}>
                  <button
                    type="button"
                    onClick={() => toggle(r)}
                    aria-label={r.readAt ? `Mark “${r.title}” as unread` : `Mark “${r.title}” as read`}
                    className="flex size-9 shrink-0 items-center justify-center rounded-full text-fg-2 hover:bg-press hover:text-fg"
                  >
                    {r.readAt ? <CircleDot className="size-[18px] opacity-60 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100" /> : <Check className="size-[18px]" />}
                  </button>
                </Tip>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
