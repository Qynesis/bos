"use client";
import { useId, useState } from "react";
import { relativeTime } from "@/platform/lib/dates";
import { Avatar } from "@/platform/ui/avatar";
import { Button } from "@/platform/ui/button";
import { ActionForm, ConfirmAction, F, type FormAction } from "@/platform/ui/form";
import { Textarea } from "@/platform/ui/input";

type Said = { id: string; body: string; createdAt: Date; author: { id: string; name: string } };
export type DiscussionThread = Said & { deletedAt: Date | null; replies: Said[] };

function Comment({ c, authorId, small, actions }: { c: Said; authorId: string; small?: boolean; actions?: React.ReactNode }) {
  return (
    <div className="flex gap-2.5">
      <Avatar name={c.author.name} size={small ? 24 : 28} />
      <div className="min-w-0 flex-1">
        <p className="text-subhead">
          <span className="font-semibold text-fg">{c.author.name}</span>
          {c.author.id === authorId && <span className="ml-1.5 rounded-full bg-accent-soft px-1.5 py-0.5 text-footnote font-semibold text-accent">Posted this</span>}
          <span className="text-fg-3" suppressHydrationWarning>
            {" "}
            · {relativeTime(c.createdAt)}
          </span>
        </p>
        <p className="mt-0.5 whitespace-pre-wrap break-words text-body leading-relaxed">{c.body}</p>
        {actions && <div className="mt-0.5 flex gap-3 text-subhead font-medium">{actions}</div>}
      </div>
    </div>
  );
}

function Write({ action, parentId, placeholder, label, onDone, autoFocus }: { action: FormAction<void>; parentId?: string; placeholder: string; label: string; onDone?: () => void; autoFocus?: boolean }) {
  const id = useId();
  return (
    <ActionForm action={action} reset onSuccess={onDone} className="flex items-end gap-2">
      {parentId && <input type="hidden" name="parentId" value={parentId} />}
      <F name="body" htmlFor={id} className="flex-1">
        <Textarea id={id} name="body" rows={1} required autoFocus={autoFocus} maxLength={4000} placeholder={placeholder} aria-label={placeholder} className="block field-sizing-content max-h-60 min-h-9" />
      </F>
      <Button type="submit" size="sm" variant="secondary">
        {label}
      </Button>
    </ActionForm>
  );
}

/** Comments on a post. Anyone on the project can comment or reply; the person who posted is marked. */
export function Discussion({
  threads,
  authorId,
  me,
  canWrite,
  canModerate,
  addAction,
  removeAction,
}: {
  threads: DiscussionThread[];
  authorId: string;
  me: string;
  canWrite: boolean;
  canModerate: boolean;
  addAction: FormAction<void>;
  removeAction: (id: string, form: FormData) => ReturnType<FormAction<void>>;
}) {
  const [replyTo, setReplyTo] = useState<string | null>(null);
  if (!threads.length && !canWrite) return null;
  const remove = (c: Said) =>
    canWrite && (c.author.id === me || canModerate) ? (
      <ConfirmAction trigger={<button type="button" className="text-fg-2 hover:text-danger">Remove</button>} title="Remove this comment?" confirmLabel="Remove" danger action={removeAction.bind(null, c.id)} />
    ) : null;
  return (
    <div className="space-y-4 border-t border-separator px-4 py-4">
      {threads.map((t) => (
        <div key={t.id} className="space-y-3">
          {t.deletedAt ? (
            <p className="text-subhead text-fg-3">Comment removed</p>
          ) : (
            <Comment
              c={t}
              authorId={authorId}
              actions={
                canWrite ? (
                  <>
                    <button type="button" className="text-accent" aria-expanded={replyTo === t.id} onClick={() => setReplyTo(replyTo === t.id ? null : t.id)}>
                      Reply
                    </button>
                    {remove(t)}
                  </>
                ) : undefined
              }
            />
          )}
          {(t.replies.length > 0 || replyTo === t.id) && (
            <div className="ml-3.5 space-y-3 border-l-2 border-separator pl-5">
              {t.replies.map((r) => (
                <Comment key={r.id} c={r} authorId={authorId} small actions={remove(r)} />
              ))}
              {replyTo === t.id && <Write action={addAction} parentId={t.id} placeholder={`Reply to ${t.author.name}`} label="Reply" autoFocus onDone={() => setReplyTo(null)} />}
            </div>
          )}
        </div>
      ))}
      {canWrite && <Write action={addAction} placeholder="Write a comment" label="Comment" />}
    </div>
  );
}
