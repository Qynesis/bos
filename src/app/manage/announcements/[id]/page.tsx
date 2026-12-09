import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CheckCircle2, Pin, PinOff, Undo2 } from "lucide-react";
import { requireActor } from "@/platform/auth/actor";
import { Page } from "@/platform/ui/page";
import { Group } from "@/platform/ui/group";
import { Badge } from "@/platform/ui/badge";
import { Button } from "@/platform/ui/button";
import { Avatar } from "@/platform/ui/avatar";
import { ActionButton, ConfirmAction } from "@/platform/ui/form";
import { dateTime, relativeTime, shortDate } from "@/platform/lib/dates";
import { getAnnouncement } from "@/modules/announcements/queries";
import { audienceLabel } from "@/modules/announcements/schema";
import { AckButton, MarkSeen } from "@/modules/announcements/components/announcement-forms";
import { acknowledgeAction, markSeenAction, unpinAnnouncementAction, withdrawAnnouncementAction } from "../actions";

export const metadata: Metadata = { title: "Announcement" };

export default async function AnnouncementPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const { id } = await params;
  const a = await getAnnouncement(actor, id);
  if (!a) notFound();
  const waiting = a.requireAck && !a.acked && !a.mineAuthor && !a.withdrawn && a.inAudience;
  const receipts = a.receipts;
  const confirmed = receipts?.filter((r) => (a.requireAck ? r.ackAt : r.seenAt)) ?? [];
  const pending = receipts?.filter((r) => !(a.requireAck ? r.ackAt : r.seenAt)) ?? [];
  return (
    <Page
      title={a.title}
      back={{ href: "/manage/announcements", label: "Announcements" }}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          {a.pinned && (
            <Badge tone="accent">
              <Pin className="size-3.5" aria-hidden /> Pinned until {shortDate(a.pinnedUntil)}
            </Badge>
          )}
          {a.withdrawn && <Badge>Withdrawn</Badge>}
          <span>
            {a.author} to {audienceLabel(a)} · <time title={dateTime(a.at)}>{relativeTime(a.at)}</time>
          </span>
        </span>
      }
      actions={
        a.manage && !a.withdrawn ? (
          <>
            {a.pinned && (
              <ActionButton size="sm" variant="secondary" action={unpinAnnouncementAction.bind(null, a.id)}>
                <PinOff /> Unpin
              </ActionButton>
            )}
            <ConfirmAction
              trigger={
                <Button size="sm" variant="secondary">
                  <Undo2 /> Withdraw
                </Button>
              }
              title="Withdraw this announcement?"
              description="It disappears from everyone's list and home screen. Notifications, emails and channel posts already sent stay as they are, so post a correction if it was wrong."
              confirmLabel="Withdraw"
              danger
              reason={{ label: "Reason", placeholder: "Optional, kept in the audit trail" }}
              action={withdrawAnnouncementAction.bind(null, a.id)}
            />
          </>
        ) : null
      }
    >
      {a.inAudience && !a.withdrawn && <MarkSeen action={markSeenAction.bind(null, a.id)} />}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-6">
          {a.withdrawn && (
            <p className="rounded-group border border-separator bg-press px-4 py-3 text-body text-fg-2">
              Withdrawn {a.withdrawnAt ? relativeTime(a.withdrawnAt) : ""}
              {a.withdrawnBy ? ` by ${a.withdrawnBy}` : ""}. Only the people who manage announcements still see it.
            </p>
          )}
          <article className="rounded-group border border-separator bg-surface px-5 py-5">
            <p className="whitespace-pre-wrap text-body leading-relaxed text-fg">{a.body}</p>
          </article>
          {waiting && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-group border border-warning/40 bg-warning-soft px-4 py-3">
              <p className="text-body text-fg">{a.author.split(" ")[0]} asked everyone to confirm they&apos;ve read this.</p>
              <AckButton action={acknowledgeAction.bind(null, a.id)} />
            </div>
          )}
          {a.requireAck && a.acked && !a.mineAuthor && (
            <p className="flex items-center gap-2 px-4 text-subhead text-fg-2">
              <CheckCircle2 className="size-4 text-success" aria-hidden /> You confirmed you&apos;ve read this.
            </p>
          )}
        </div>
        {receipts && (
          <div className="min-w-0 space-y-8">
            <Group
              title={a.requireAck ? "Confirmed" : "Read"}
              description={`${confirmed.length} of ${receipts.length} ${a.requireAck ? "confirmed" : "opened it"}`}
              inset={56}
            >
              {receipts.length > 0 && (
                <div className="px-4 py-3">
                  <span className="block h-2 overflow-hidden rounded-full bg-press" role="progressbar" aria-valuenow={confirmed.length} aria-valuemin={0} aria-valuemax={receipts.length} aria-label="Read so far">
                    <span className="block h-full rounded-full bg-success" style={{ width: `${receipts.length ? Math.round((confirmed.length / receipts.length) * 100) : 0}%` }} />
                  </span>
                </div>
              )}
              {pending.length > 0 && <p className="bg-grouped px-4 py-1.5 text-footnote font-semibold text-fg-2">Not yet ({pending.length})</p>}
              {pending.map((r) => (
                <div key={r.id} className="flex items-center gap-3 px-4 py-2">
                  <Avatar name={r.name} size={28} />
                  <span className="min-w-0 flex-1 truncate text-body">{r.name}</span>
                  <span className="shrink-0 text-subhead text-fg-3">{a.requireAck && r.seenAt ? "Opened, not confirmed" : "Not opened"}</span>
                </div>
              ))}
              {confirmed.length > 0 && <p className="bg-grouped px-4 py-1.5 text-footnote font-semibold text-fg-2">{a.requireAck ? "Confirmed" : "Opened"} ({confirmed.length})</p>}
              {confirmed.map((r) => (
                <div key={r.id} className="flex items-center gap-3 px-4 py-2">
                  <Avatar name={r.name} size={28} />
                  <span className="min-w-0 flex-1 truncate text-body">{r.name}</span>
                  <span className="shrink-0 text-subhead text-fg-2">{relativeTime((a.requireAck ? r.ackAt : r.seenAt)!)}</span>
                </div>
              ))}
            </Group>
          </div>
        )}
      </div>
    </Page>
  );
}
