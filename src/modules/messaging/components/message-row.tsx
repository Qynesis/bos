import { useState } from "react";
import { toast } from "sonner";
import Link from "next/link";
import { ChevronRight, Copy, CornerUpLeft, Flag, Megaphone, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { Avatar } from "@/platform/ui/avatar";
import { Button } from "@/platform/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/platform/ui/controls";
import { cn } from "@/platform/ui/cn";
import type { MessageDTO } from "../queries";
import { MessageBody } from "./message-body";

const TZ = "Asia/Dhaka";
export const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
export const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
export const fullFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

export function ReplyQuote({ r, onJump }: { r: NonNullable<MessageDTO["replyTo"]>; onJump?: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onJump?.(r.id)}
      className="mb-1 flex max-w-xl items-start gap-2 rounded-[8px] border-l-[3px] border-accent bg-grouped px-2.5 py-1.5 text-left text-subhead hover:bg-press"
    >
      <span className="min-w-0">
        <span className="block font-semibold text-fg">{r.author}</span>
        <span className="line-clamp-2 text-fg-2">{r.deleted ? <em>Message deleted</em> : r.body}</span>
      </span>
    </button>
  );
}

const noticeTone = {
  neutral: "text-fg-2",
  accent: "text-accent",
  success: "text-success",
  warning: "text-[#b26f00] dark:text-warning",
  danger: "text-danger",
} as const;

/** An automatic post (milestone update, announcement): a quiet card with a link, no reply/edit menu. */
function NoticeRow({ m, highlighted }: { m: MessageDTO; highlighted: boolean }) {
  const n = m.notice!;
  const Icon = n.type === "announcement" ? Megaphone : Flag;
  const time = new Date(m.at);
  return (
    <div id={`m-${m.id}`} className={cn("px-4 py-1.5 transition-colors duration-700 md:px-6", highlighted && "bg-warning-soft")}>
      <Link
        href={n.url}
        className="group/n ml-[52px] flex max-w-2xl items-start gap-3 rounded-[12px] border border-separator bg-surface px-3.5 py-2.5 hover:bg-hover"
      >
        <Icon className={cn("mt-0.5 size-4 shrink-0", noticeTone[n.tone ?? "neutral"])} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-body font-semibold text-fg">{n.title}</span>
          {n.text && <span className="mt-0.5 block whitespace-pre-wrap text-subhead text-fg-2">{n.text}</span>}
          <span className="mt-1 block text-footnote text-fg-3">
            {n.auto ? "BOS" : m.author} ·{" "}
            <time dateTime={m.at} title={fullFmt.format(time)}>
              {timeFmt.format(time)}
            </time>
          </span>
        </span>
        <ChevronRight className="mt-0.5 size-4 shrink-0 text-fg-3 group-hover/n:text-fg-2" aria-hidden />
      </Link>
    </div>
  );
}

export function MessageRow({
  m,
  grouped,
  mine,
  me,
  matcher,
  formal,
  canPost,
  admin,
  highlighted,
  editing,
  onReply,
  onEdit,
  onCancelEdit,
  onSaveEdit,
  onDelete,
  onJump,
}: {
  m: MessageDTO;
  grouped: boolean;
  mine: boolean;
  me: string;
  matcher: RegExp | null;
  formal: boolean;
  canPost: boolean;
  admin: boolean;
  highlighted: boolean;
  editing: boolean;
  onReply: () => void;
  onEdit: () => void;
  onCancelEdit: () => void;
  onSaveEdit: (body: string) => void;
  onDelete: () => void;
  onJump: (id: string) => void;
}) {
  const [draft, setDraft] = useState(m.body);
  if (m.notice && !m.deleted) return <NoticeRow m={m} highlighted={highlighted} />;
  const time = new Date(m.at);
  const canEdit = mine && !formal && !m.deleted;
  const canDelete = (mine || admin) && !formal && !m.deleted;
  return (
    <div
      id={`m-${m.id}`}
      className={cn(
        "group relative flex gap-3 px-4 transition-colors duration-700 hover:bg-hover md:px-6",
        grouped ? "py-0.5" : "mt-2 pb-0.5 pt-1.5",
        highlighted && "bg-warning-soft hover:bg-warning-soft",
      )}
    >
      {grouped ? (
        <span className="w-10 shrink-0 pt-1 text-right text-[11px] text-fg-3 opacity-0 group-hover:opacity-100" title={fullFmt.format(time)}>
          {timeFmt.format(time)}
        </span>
      ) : (
        <Avatar name={m.author} size={40} className="mt-0.5" />
      )}
      <div className="min-w-0 flex-1">
        {!grouped && (
          <p className="flex items-baseline gap-2">
            <span className="text-body font-bold">{m.author}</span>
            <time dateTime={m.at} title={fullFmt.format(time)} className="text-footnote text-fg-3">
              {timeFmt.format(time)}
            </time>
          </p>
        )}
        {m.replyTo && <ReplyQuote r={m.replyTo} onJump={onJump} />}
        {m.deleted ? (
          <p className="text-body italic text-fg-3">Message deleted</p>
        ) : editing ? (
          <div className="mt-1">
            <textarea
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") onCancelEdit();
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  onSaveEdit(draft);
                }
              }}
              rows={Math.min(8, Math.max(2, draft.split("\n").length))}
              className="w-full resize-none rounded-control border border-accent bg-surface px-3 py-2 text-body focus:outline-none focus:ring-3 focus:ring-accent-soft"
              aria-label="Edit message"
            />
            <div className="mt-1.5 flex items-center gap-2 text-footnote text-fg-2">
              <Button size="sm" onClick={() => onSaveEdit(draft)}>
                Save
              </Button>
              <Button size="sm" variant="ghost" onClick={onCancelEdit}>
                Cancel
              </Button>
              <span className="hidden sm:inline">Enter to save · Esc to cancel</span>
            </div>
          </div>
        ) : (
          <div>
            <MessageBody text={m.body} matcher={matcher} me={me} />
            {m.editedAt && <span className="text-footnote text-fg-3">(edited)</span>}
          </div>
        )}
      </div>
      {!m.deleted && !editing && (
        <div className="absolute -top-3 right-4 hidden items-center rounded-full border border-separator bg-raised p-0.5 shadow-float group-focus-within:flex group-hover:flex md:right-6">
          {canPost && (
            <button type="button" onClick={onReply} className="rounded-full p-1.5 text-fg-2 hover:bg-press hover:text-fg" aria-label="Reply" title="Reply">
              <CornerUpLeft className="size-4" />
            </button>
          )}
          <Menu>
            <MenuTrigger className="rounded-full p-1.5 text-fg-2 hover:bg-press hover:text-fg" aria-label="More actions">
              <MoreHorizontal className="size-4" />
            </MenuTrigger>
            <MenuContent>
              {canPost && (
                <MenuItem onSelect={onReply}>
                  <CornerUpLeft /> Reply
                </MenuItem>
              )}
              <MenuItem
                onSelect={() =>
                  navigator.clipboard.writeText(m.body).then(
                    () => toast.success("Text copied"),
                    () => toast.error("Couldn't copy. Select the text and copy it instead."),
                  )
                }
              >
                <Copy /> Copy text
              </MenuItem>
              {canEdit && (
                <MenuItem
                  onSelect={() => {
                    setDraft(m.body);
                    onEdit();
                  }}
                >
                  <Pencil /> Edit
                </MenuItem>
              )}
              {canDelete && (
                <MenuItem destructive onSelect={onDelete}>
                  <Trash2 /> Delete
                </MenuItem>
              )}
            </MenuContent>
          </Menu>
        </div>
      )}
    </div>
  );
}
