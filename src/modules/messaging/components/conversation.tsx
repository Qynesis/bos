"use client";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ChevronLeft, Loader2, Lock, RotateCcw } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Badge } from "@/platform/ui/badge";
import { Dialog } from "@/platform/ui/sheet";
import { cn } from "@/platform/ui/cn";
import type { ActionResult } from "@/platform/action";
import type { ChannelDetail, MessageDTO } from "../queries";
import { pollingTransport, type Transport } from "../transport";
import { ChannelIcon } from "./inbox";
import { MessageBody, mentionMatcher } from "./message-body";
import { MessageRow, ReplyQuote, dayKey } from "./message-row";
import { Composer } from "./composer";

type Pending = { tempId: string; body: string; replyTo: MessageDTO | null; status: "sending" | "failed"; error?: string };

const TZ = "Asia/Dhaka";
const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
const dayYearFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" });

function dayLabel(iso: string, todayKey: string | null) {
  const d = new Date(iso);
  const k = dayKey.format(d);
  if (todayKey) {
    if (k === todayKey) return "Today";
    const y = new Date(new Date(`${todayKey}T00:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);
    if (k === y) return "Yesterday";
    if (k.slice(0, 4) === todayKey.slice(0, 4)) return dayFmt.format(d);
  }
  return dayYearFmt.format(d);
}

const noopSubscribe = () => () => {};

function sortMerge(list: MessageDTO[], incoming: MessageDTO[]) {
  if (!incoming.length) return list;
  const map = new Map(list.map((m) => [m.id, m]));
  for (const m of incoming) map.set(m.id, m);
  return [...map.values()].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1));
}

function ChannelIntro({ channel }: { channel: ChannelDetail }) {
  return (
    <div className="px-4 pb-4 pt-10 md:px-6">
      <ChannelIcon c={{ kind: channel.kind, announce: channel.postPolicy === "ADMINS" }} className="size-14 [&_svg]:size-7" />
      <h2 className="mt-3 text-title font-bold">{channel.name}</h2>
      <p className="mt-1 max-w-2xl text-body text-fg-2">
        {channel.description ??
          (channel.kind === "GENERAL"
            ? "Company-wide channel. Everyone at the company reads it."
            : channel.kind === "PROJECT"
              ? "Official channel of the project team. People join and leave it with the project."
              : "A group channel.")}
      </p>
      {channel.formal && (
        <p className="mt-3 flex max-w-2xl items-start gap-2 rounded-group bg-purple-soft px-4 py-3 text-subhead text-fg">
          <Lock className="mt-0.5 size-4 shrink-0 text-purple" aria-hidden />
          <span>
            <strong className="font-semibold">Formal channel.</strong> Messages here are the official record of the work: they can’t be edited or deleted, and
            the transcript can be exported. Keep it professional.
          </span>
        </p>
      )}
    </div>
  );
}

export function Conversation({
  channel,
  me,
  initial,
  initialHasMore,
  initialCursor,
  info,
  postAction,
  editAction,
  deleteAction,
  markReadAction,
}: {
  channel: ChannelDetail;
  me: { id: string; name: string };
  initial: MessageDTO[];
  initialHasMore: boolean;
  initialCursor: string;
  info: React.ReactNode;
  postAction: (channelId: string, body: string, replyToId?: string) => Promise<ActionResult<{ id: string; createdAt: string }>>;
  editAction: (messageId: string, body: string) => Promise<ActionResult<void>>;
  deleteAction: (messageId: string) => Promise<ActionResult<void>>;
  markReadAction: (channelId: string) => Promise<ActionResult<void>>;
}) {
  const qc = useQueryClient();
  const [messages, setMessages] = useState(initial);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [access, setAccess] = useState(channel.access);
  const [pending, setPending] = useState<Pending[]>([]);
  const [replyTo, setReplyTo] = useState<MessageDTO | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<MessageDTO | null>(null);
  const [newBelow, setNewBelow] = useState(0);
  const [lost, setLost] = useState<string | null>(null);
  const [unreadFrom] = useState(channel.lastReadAt);
  const [highlight, setHighlight] = useState<string | null>(null);

  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const stickNext = useRef(true);
  const preserve = useRef<number | null>(null);
  const lastMarked = useRef<string | null>(null);
  const transport = useRef<Transport | null>(null);

  const matcher = useMemo(() => mentionMatcher(channel.members.map((m) => m.name)), [channel.members]);

  // "Today"/"Yesterday" need the browser's clock; the server renders full dates.
  const todayKey = useSyncExternalStore(
    noopSubscribe,
    () => dayKey.format(new Date()),
    () => null,
  );
  const tempSeq = useRef(0);

  // Live updates (polling today; the transport can become a socket later).
  useEffect(() => {
    const t = pollingTransport();
    transport.current = t;
    const stop = t.subscribe(
      channel.id,
      initialCursor,
      (u) => {
        setAccess(u.access);
        if (!u.messages.length) return;
        setMessages((list) => {
          const fresh = u.messages.filter((m) => m.authorId !== me.id && !list.some((x) => x.id === m.id));
          if (atBottom.current) stickNext.current = true;
          else if (fresh.length) setNewBelow((n) => n + fresh.length);
          return sortMerge(list, u.messages);
        });
      },
      (status) => {
        if (status === 404) setLost("You no longer have access to this channel.");
        else if (status === 401) setLost("Your session ended. Sign in again to keep chatting.");
      },
    );
    return () => {
      stop();
      transport.current = null;
    };
  }, [channel.id, initialCursor, me.id]);

  // Stay pinned to the newest message when already at the bottom; keep position when older messages load.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (preserve.current !== null) {
      el.scrollTop = el.scrollHeight - preserve.current;
      preserve.current = null;
      return;
    }
    if (stickNext.current) {
      el.scrollTop = el.scrollHeight;
      stickNext.current = false;
    }
  }, [messages, pending]);

  const jumpTo = useCallback((id: string) => {
    const el = document.getElementById(`m-${id}`);
    if (!el) return false;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    setHighlight(id);
    setTimeout(() => setHighlight((h) => (h === id ? null : h)), 2200);
    return true;
  }, []);

  // A link to one message (#m-<id>), e.g. from a mention notification.
  useEffect(() => {
    const h = window.location.hash;
    if (!h.startsWith("#m-")) return;
    stickNext.current = false;
    const raf = requestAnimationFrame(() => jumpTo(h.slice(3)));
    return () => cancelAnimationFrame(raf);
  }, [jumpTo]);

  // Mark as read once the newest message from someone else is on screen.
  const markReadIfNeeded = useCallback(() => {
    let latest: MessageDTO | undefined;
    for (let i = messages.length - 1; i >= 0; i--)
      if (messages[i].authorId !== me.id) {
        latest = messages[i];
        break;
      }
    if (!latest || latest.at === lastMarked.current) return;
    if (document.visibilityState !== "visible" || !atBottom.current) return;
    lastMarked.current = latest.at;
    markReadAction(channel.id).then(() => {
      qc.invalidateQueries({ queryKey: ["channels"] });
      qc.invalidateQueries({ queryKey: ["shell-counts"] });
    });
  }, [messages, me.id, markReadAction, channel.id, qc]);

  useEffect(() => {
    markReadIfNeeded();
    document.addEventListener("visibilitychange", markReadIfNeeded);
    return () => document.removeEventListener("visibilitychange", markReadIfNeeded);
  }, [markReadIfNeeded]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    atBottom.current = bottom;
    if (bottom) {
      setNewBelow(0);
      markReadIfNeeded();
    }
  };

  const scrollToBottom = () => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
    setNewBelow(0);
  };

  async function loadOlder() {
    if (loadingOlder || !messages.length) return;
    setLoadingOlder(true);
    try {
      const r = await fetch(`/api/messages/${channel.id}?before=${encodeURIComponent(messages[0].at)}`, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const data = (await r.json()) as { messages: MessageDTO[]; hasMore: boolean };
      const el = scroller.current;
      if (el) preserve.current = el.scrollHeight - el.scrollTop;
      setMessages((list) => sortMerge(list, data.messages));
      setHasMore(data.hasMore);
    } catch {
      toast.error("Couldn't load earlier messages. Check your connection and try again.");
    } finally {
      setLoadingOlder(false);
    }
  }

  async function send(body: string, reply: MessageDTO | null, retryId?: string) {
    const tempId = retryId ?? `tmp-${++tempSeq.current}`;
    stickNext.current = true;
    setPending((p) =>
      retryId ? p.map((x) => (x.tempId === retryId ? { ...x, status: "sending" as const, error: undefined } : x)) : [...p, { tempId, body, replyTo: reply, status: "sending" as const }],
    );
    let res: ActionResult<{ id: string; createdAt: string }>;
    try {
      res = await postAction(channel.id, body, reply?.id);
    } catch {
      res = { ok: false, error: "No connection. Check your network." };
    }
    if (res.ok) {
      const real: MessageDTO = {
        id: res.data.id,
        authorId: me.id,
        author: me.name,
        body,
        at: res.data.createdAt,
        editedAt: null,
        notice: null,
        deleted: false,
        replyTo: reply ? { id: reply.id, author: reply.author, body: reply.body.slice(0, 200), deleted: reply.deleted } : null,
      };
      stickNext.current = true;
      setMessages((list) => sortMerge(list, [real]));
      setPending((p) => p.filter((x) => x.tempId !== tempId));
      qc.invalidateQueries({ queryKey: ["channels"] });
      transport.current?.poke(channel.id);
      return true;
    }
    setPending((p) => p.map((x) => (x.tempId === tempId ? { ...x, status: "failed" as const, error: res.ok ? undefined : res.error } : x)));
    return false;
  }

  async function saveEdit(m: MessageDTO, body: string) {
    const trimmed = body.trim();
    if (!trimmed || trimmed === m.body) return setEditing(null);
    const res = await editAction(m.id, trimmed);
    if (res.ok) {
      setMessages((list) => sortMerge(list, [{ ...m, body: trimmed, editedAt: new Date().toISOString() }]));
      setEditing(null);
    } else toast.error(res.error);
  }

  async function doDelete(m: MessageDTO) {
    const res = await deleteAction(m.id);
    setConfirmDelete(null);
    if (res.ok) {
      setMessages((list) => sortMerge(list, [{ ...m, body: "", deleted: true }]));
      toast.success("Message deleted");
      qc.invalidateQueries({ queryKey: ["channels"] });
    } else toast.error(res.error);
  }

  const firstUnreadId = useMemo(() => {
    if (!unreadFrom) return null;
    return messages.find((m) => m.at > unreadFrom && m.authorId !== me.id)?.id ?? null;
  }, [messages, unreadFrom, me.id]);

  // Rows: day separators, the "New" divider, consecutive messages grouped under one name.
  const rows: React.ReactNode[] = [];
  let prev: MessageDTO | null = null;
  for (const m of messages) {
    const newDay = !prev || dayKey.format(new Date(prev.at)) !== dayKey.format(new Date(m.at));
    if (newDay)
      rows.push(
        <div key={`d-${m.id}`} className="sticky top-0 z-10 flex justify-center py-2" role="separator">
          <span className="material rounded-full px-3 py-1 text-footnote font-semibold text-fg-2 shadow-[0_0_0_1px_var(--separator)]">{dayLabel(m.at, todayKey)}</span>
        </div>,
      );
    if (m.id === firstUnreadId)
      rows.push(
        <div key={`u-${m.id}`} className="my-2 flex items-center gap-3 px-4 md:px-6" role="separator" aria-label="New messages">
          <span className="h-px flex-1 bg-danger/40" />
          <span className="text-footnote font-semibold text-danger">New</span>
          <span className="h-px flex-1 bg-danger/40" />
        </div>,
      );
    const grouped =
      !!prev && !newDay && !prev.notice && !m.notice && prev.authorId === m.authorId && !m.replyTo && m.id !== firstUnreadId && new Date(m.at).getTime() - new Date(prev.at).getTime() < 5 * 60_000;
    rows.push(
      <MessageRow
        key={m.id}
        m={m}
        grouped={grouped}
        mine={m.authorId === me.id}
        me={me.name}
        matcher={matcher}
        formal={channel.formal}
        canPost={access.post}
        admin={access.admin}
        highlighted={highlight === m.id}
        editing={editing === m.id}
        onReply={() => setReplyTo(m)}
        onEdit={() => setEditing(m.id)}
        onCancelEdit={() => setEditing(null)}
        onSaveEdit={(b) => saveEdit(m, b)}
        onDelete={() => setConfirmDelete(m)}
        onJump={(id) => {
          if (!jumpTo(id)) toast("That message is further back. Use Show earlier messages to find it.");
        }}
      />,
    );
    prev = m;
  }

  return (
    <div className="flex h-full flex-col">
      <header className="material flex h-16 shrink-0 items-center gap-3 border-b border-separator px-3 md:px-5">
        <Link href="/manage/messages" className="-ml-1 rounded-full p-1.5 text-accent hover:bg-accent-soft md:hidden" aria-label="All channels">
          <ChevronLeft className="size-6" />
        </Link>
        <ChannelIcon c={{ kind: channel.kind, announce: channel.postPolicy === "ADMINS" }} className="size-9" />
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 text-headline font-semibold">
            <span className="truncate">{channel.name}</span>
            {channel.formal && (
              <Badge tone="purple" className="shrink-0">
                <Lock className="mr-1 size-3" aria-hidden /> Formal
              </Badge>
            )}
            {channel.archived && <Badge className="shrink-0">Archived</Badge>}
          </h1>
          <p className="truncate text-subhead text-fg-2">
            {channel.project && (
              <>
                <Link href={`/manage/projects/${channel.project.id}`} className="text-accent hover:underline">
                  {channel.project.code}
                </Link>
                {" · "}
              </>
            )}
            {channel.audience}
          </p>
        </div>
        {info}
      </header>

      <div className="relative min-h-0 flex-1">
        <div ref={scroller} onScroll={onScroll} className="h-full overflow-y-auto overscroll-contain scrollbar-thin" role="log" aria-label={`Messages in ${channel.name}`}>
          <div className="flex min-h-full flex-col justify-end pb-3">
            {hasMore ? (
              <div className="flex justify-center py-3">
                <Button size="sm" variant="secondary" onClick={loadOlder} pending={loadingOlder}>
                  Show earlier messages
                </Button>
              </div>
            ) : (
              <ChannelIntro channel={channel} />
            )}
            {rows}
            {pending.map((p) => (
              <div key={p.tempId} className="flex gap-3 px-4 py-1 md:px-6">
                <span className="w-10 shrink-0" />
                <div className="min-w-0 flex-1">
                  {p.replyTo && <ReplyQuote r={{ id: p.replyTo.id, author: p.replyTo.author, body: p.replyTo.body, deleted: p.replyTo.deleted }} />}
                  <div className={cn(p.status === "sending" && "opacity-60")}>
                    <MessageBody text={p.body} matcher={matcher} me={me.name} />
                  </div>
                  {p.status === "sending" ? (
                    <p className="mt-0.5 flex items-center gap-1 text-footnote text-fg-3">
                      <Loader2 className="size-3 animate-spin" /> Sending
                    </p>
                  ) : (
                    <p className="mt-0.5 flex flex-wrap items-center gap-3 text-footnote text-danger">
                      <span>{p.error ?? "Not sent."}</span>
                      <button type="button" className="inline-flex items-center gap-1 font-semibold hover:underline" onClick={() => send(p.body, p.replyTo, p.tempId)}>
                        <RotateCcw className="size-3" /> Try again
                      </button>
                      <button type="button" className="font-semibold text-fg-2 hover:underline" onClick={() => setPending((x) => x.filter((y) => y.tempId !== p.tempId))}>
                        Discard
                      </button>
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
        {newBelow > 0 && (
          <button
            type="button"
            onClick={scrollToBottom}
            className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-subhead font-semibold text-on-accent shadow-float"
          >
            <ArrowDown className="size-4" /> {newBelow === 1 ? "1 new message" : `${newBelow} new messages`}
          </button>
        )}
      </div>

      <div className="shrink-0 border-t border-separator px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 md:px-5">
        {lost ? (
          <p className="rounded-group bg-warning-soft px-4 py-3 text-subhead">{lost}</p>
        ) : access.post ? (
          <Composer
            channelId={channel.id}
            members={channel.members.filter((m) => m.userId !== me.id)}
            channelName={channel.name}
            formal={channel.formal}
            replyTo={replyTo}
            onCancelReply={() => setReplyTo(null)}
            onSend={(body) => {
              const r = replyTo;
              setReplyTo(null);
              return send(body, r);
            }}
          />
        ) : (
          <p className="rounded-group bg-grouped px-4 py-3 text-center text-subhead text-fg-2">{access.reason ?? "You can read this channel but not post in it."}</p>
        )}
      </div>

      <Dialog
        open={!!confirmDelete}
        onOpenChange={(o) => !o && setConfirmDelete(null)}
        title="Delete this message?"
        description="Everyone in the channel will see “Message deleted” in its place."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => confirmDelete && doDelete(confirmDelete)}>
              Delete message
            </Button>
          </>
        }
      />
    </div>
  );
}
