import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { CornerUpLeft, Send, X } from "lucide-react";
import { Avatar } from "@/platform/ui/avatar";
import { Button } from "@/platform/ui/button";
import { cn } from "@/platform/ui/cn";
import type { MessageDTO } from "../queries";

type Member = { userId: string; name: string; detail: string | null };

/** Message box: Enter sends, Shift+Enter breaks the line, "@" suggests people, drafts survive navigation. */
export function Composer({
  channelId,
  members,
  channelName,
  formal,
  replyTo,
  onCancelReply,
  onSend,
}: {
  channelId: string;
  members: Member[];
  channelName: string;
  formal: boolean;
  replyTo: MessageDTO | null;
  onCancelReply: () => void;
  onSend: (body: string) => Promise<boolean>;
}) {
  const storageKey = `bos:draft:${channelId}`;
  const [text, setText] = useState("");
  const [mention, setMention] = useState<{ q: string; start: number } | null>(null);
  const [sel, setSel] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);

  // Restore an unsent draft after hydration (sessionStorage only exists in the browser).
  useEffect(() => {
    const saved = sessionStorage.getItem(storageKey);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from browser storage
    if (saved) setText(saved);
  }, [storageKey]);
  useEffect(() => {
    if (text) sessionStorage.setItem(storageKey, text);
    else sessionStorage.removeItem(storageKey);
  }, [text, storageKey]);

  useEffect(() => {
    if (replyTo) ref.current?.focus();
  }, [replyTo]);

  // Auto-grow up to ~8 lines.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);

  const options = useMemo(() => {
    if (!mention) return [];
    const q = mention.q.toLowerCase();
    return members.filter((m) => !q || m.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q))).slice(0, 6);
  }, [mention, members]);

  function detectMention(value: string, caret: number) {
    const m = /(^|\s)@([^\s@]{0,30})$/u.exec(value.slice(0, caret));
    if (m) {
      setMention({ q: m[2], start: caret - m[2].length - 1 });
      setSel(0);
    } else setMention(null);
  }

  function pick(name: string) {
    if (!mention) return;
    const el = ref.current;
    const caret = el?.selectionStart ?? text.length;
    const start = mention.start;
    setText(`${text.slice(0, start)}@${name} ${text.slice(caret)}`);
    setMention(null);
    requestAnimationFrame(() => {
      const pos = start + name.length + 2;
      el?.focus();
      el?.setSelectionRange(pos, pos);
    });
  }

  async function submit() {
    const body = text.trim();
    if (!body) return;
    setText("");
    setMention(null);
    const ok = await onSend(body);
    if (!ok) toast.error("Your message wasn't sent. Use Try again under it.");
  }

  return (
    <div className="relative">
      {mention && options.length > 0 && (
        <ul role="listbox" aria-label="Mention someone" className="absolute bottom-full left-0 z-20 mb-2 w-72 overflow-hidden rounded-[12px] border border-separator bg-raised py-1 shadow-float">
          {options.map((o, i) => (
            <li key={o.userId} role="option" aria-selected={i === sel}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(o.name);
                }}
                className={cn("flex w-full items-center gap-2.5 px-3 py-2 text-left", i === sel ? "bg-accent-soft" : "hover:bg-hover")}
              >
                <Avatar name={o.name} size={28} />
                <span className="min-w-0">
                  <span className="block truncate text-body font-medium">{o.name}</span>
                  {o.detail && <span className="block truncate text-footnote text-fg-2">{o.detail}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {replyTo && (
        <div className="mb-2 flex items-start gap-2 rounded-[10px] bg-grouped px-3 py-2">
          <CornerUpLeft className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
          <div className="min-w-0 flex-1 text-subhead">
            <span className="font-semibold">Replying to {replyTo.author}</span>
            <span className="block truncate text-fg-2">{replyTo.body}</span>
          </div>
          <button type="button" onClick={onCancelReply} className="rounded-full p-1 text-fg-2 hover:bg-press" aria-label="Cancel reply">
            <X className="size-4" />
          </button>
        </div>
      )}
      <div className="flex items-end gap-2 rounded-[22px] border border-line bg-surface py-1.5 pl-4 pr-1.5 focus-within:border-accent focus-within:ring-3 focus-within:ring-accent-soft">
        <textarea
          ref={ref}
          value={text}
          rows={1}
          maxLength={8000}
          onChange={(e) => {
            setText(e.target.value);
            detectMention(e.target.value, e.target.selectionStart);
          }}
          onClick={(e) => detectMention(e.currentTarget.value, e.currentTarget.selectionStart)}
          onKeyDown={(e) => {
            if (mention && options.length) {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const d = e.key === "ArrowDown" ? 1 : -1;
                setSel((s) => (s + d + options.length) % options.length);
                return;
              }
              if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                pick(options[sel].name);
                return;
              }
              if (e.key === "Escape") {
                setMention(null);
                return;
              }
            }
            if (e.key === "Escape" && replyTo) onCancelReply();
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={formal ? `Message ${channelName} (on the record)` : `Message ${channelName}`}
          aria-label={`Message ${channelName}`}
          className="max-h-[200px] min-h-[36px] flex-1 resize-none bg-transparent py-1.5 text-body leading-[1.45] placeholder:text-fg-3 focus:outline-none"
        />
        <Button size="icon" onClick={submit} disabled={!text.trim()} aria-label="Send message" className="shrink-0">
          <Send className="size-[18px]" />
        </Button>
      </div>
      <p className="mt-1.5 hidden px-2 text-footnote text-fg-3 md:block">Enter to send · Shift+Enter for a new line · @ to mention someone</p>
    </div>
  );
}
