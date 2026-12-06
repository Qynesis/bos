"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Archive, Building2, FolderKanban, Lock, Megaphone, MessageCircle, Search, Users } from "lucide-react";
import { cn } from "@/platform/ui/cn";
import { Input } from "@/platform/ui/input";
import { relativeTime } from "@/platform/lib/dates";
import type { ChannelSummary } from "../queries";

export function useChannels(initial: ChannelSummary[]) {
  return useQuery<ChannelSummary[]>({
    queryKey: ["channels"],
    initialData: initial,
    queryFn: async () => {
      const r = await fetch("/api/messages", { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      return (await r.json()).channels;
    },
    refetchInterval: () => (typeof document !== "undefined" && document.visibilityState === "visible" ? 10_000 : false),
  });
}

export function ChannelIcon({ c, className }: { c: Pick<ChannelSummary, "kind" | "announce">; className?: string }) {
  const Icon = c.kind === "GENERAL" ? Building2 : c.kind === "PROJECT" ? FolderKanban : c.announce ? Megaphone : Users;
  const tone = c.kind === "GENERAL" ? "bg-accent text-white" : c.kind === "PROJECT" ? "bg-purple-soft text-purple" : "bg-success-soft text-success";
  return (
    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", tone, className)} aria-hidden>
      <Icon className="size-5" />
    </span>
  );
}

function Item({ c, active }: { c: ChannelSummary; active: boolean }) {
  return (
    <li>
      <Link
        href={`/manage/messages/${c.id}`}
        aria-current={active ? "page" : undefined}
        className={cn("flex items-center gap-3 rounded-[12px] px-3 py-2.5 transition-colors", active ? "bg-accent-soft" : "hover:bg-hover")}
      >
        <ChannelIcon c={c} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className={cn("truncate text-body", c.unread ? "font-bold" : "font-semibold")}>{c.kind === "PROJECT" && c.projectCode ? `${c.name}` : c.name}</span>
            {c.formal && <Lock className="size-3.5 shrink-0 text-fg-3" aria-label="Formal channel" />}
            {c.last && <span className="ml-auto shrink-0 pl-2 text-footnote text-fg-3">{relativeTime(c.last.at)}</span>}
          </span>
          <span className="flex items-center gap-2">
            <span className={cn("min-w-0 flex-1 truncate text-subhead", c.unread ? "text-fg" : "text-fg-2")}>
              {c.last ? (c.last.deleted ? <em>Message deleted</em> : `${c.last.author.split(" ")[0]}: ${c.last.body}`) : c.kind === "PROJECT" ? (c.projectCode ?? "Project team") : "No messages yet"}
            </span>
            {c.unread > 0 && (
              <span className="num min-w-5 rounded-full bg-accent px-1.5 text-center text-footnote font-bold leading-5 text-white" aria-label={`${c.unread} unread`}>
                {c.unread > 99 ? "99+" : c.unread}
              </span>
            )}
          </span>
        </span>
      </Link>
    </li>
  );
}

function Section({ title, items, activeId }: { title: string; items: ChannelSummary[]; activeId?: string }) {
  if (!items.length) return null;
  return (
    <section className="mt-3 first:mt-0">
      <h2 className="px-3 pb-1 text-footnote font-medium text-fg-3">{title}</h2>
      <ul className="flex flex-col gap-0.5">
        {items.map((c) => (
          <Item key={c.id} c={c} active={c.id === activeId} />
        ))}
      </ul>
    </section>
  );
}

/** Two panes on desktop (list + conversation); on phones the list and the conversation are separate screens. */
export function MessagesFrame({ initial, newChannel, children }: { initial: ChannelSummary[]; newChannel?: React.ReactNode; children: React.ReactNode }) {
  const pathname = usePathname();
  const activeId = pathname.split("/")[3];
  const { data: channels = [] } = useChannels(initial);
  const [q, setQ] = useState("");
  const [showArchived, setShowArchived] = useState(false);

  const groups = useMemo(() => {
    const match = (c: ChannelSummary) => !q || `${c.name} ${c.projectCode ?? ""}`.toLowerCase().includes(q.toLowerCase());
    const live = channels.filter((c) => !c.archived && match(c));
    return {
      company: live.filter((c) => c.kind === "GENERAL"),
      groups: live.filter((c) => c.kind === "GROUP"),
      projects: live.filter((c) => c.kind === "PROJECT"),
      archived: channels.filter((c) => c.archived && match(c)),
    };
  }, [channels, q]);

  return (
    <div className="flex h-[calc(100dvh-3rem)] md:h-dvh">
      <aside className={cn("flex w-full flex-col border-separator md:w-[340px] md:shrink-0 md:border-r xl:w-[380px]", activeId && "hidden md:flex")}>
        <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-4">
          <h1 className="text-title font-bold">Messages</h1>
          {newChannel}
        </div>
        <div className="relative px-4 pb-3">
          <Search className="pointer-events-none absolute left-7 top-1/2 size-4 -translate-y-[calc(50%+6px)] text-fg-3" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a channel" aria-label="Find a channel" className="rounded-full bg-grouped pl-9" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-6 scrollbar-thin">
          {channels.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-14 text-center text-fg-2">
              <MessageCircle className="mb-3 size-9 stroke-[1.5] text-fg-3" />
              <p className="text-body">No channels yet. You’ll see the company channel, your project teams and groups you’re added to.</p>
            </div>
          ) : (
            <>
              <Section title="Company" items={groups.company} activeId={activeId} />
              <Section title="Groups" items={groups.groups} activeId={activeId} />
              <Section title="Projects" items={groups.projects} activeId={activeId} />
              {groups.archived.length > 0 && (
                <div className="mt-3">
                  <button type="button" onClick={() => setShowArchived((v) => !v)} className="flex items-center gap-2 rounded-full px-3 py-1.5 text-footnote font-medium text-fg-3 hover:bg-press">
                    <Archive className="size-3.5" /> {showArchived ? "Hide archived" : `Archived (${groups.archived.length})`}
                  </button>
                  {showArchived && (
                    <ul className="mt-1 flex flex-col gap-0.5 opacity-75">
                      {groups.archived.map((c) => (
                        <Item key={c.id} c={c} active={c.id === activeId} />
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {q && !groups.company.length && !groups.groups.length && !groups.projects.length && !groups.archived.length && (
                <p className="px-3 py-6 text-center text-subhead text-fg-2">No channel matches “{q}”.</p>
              )}
            </>
          )}
        </div>
      </aside>
      <section className={cn("min-w-0 flex-1", !activeId && "hidden md:block")}>{children}</section>
    </div>
  );
}
