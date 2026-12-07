import type { Metadata } from "next";
import Link from "next/link";
import { Bell, CheckCheck, Settings, Trash2 } from "lucide-react";
import { requireActor } from "@/platform/auth/actor";
import { INBOX_LIMIT, listNotifications } from "@/modules/notifications/inbox";
import { InboxList } from "@/modules/notifications/components/inbox-list";
import { Page } from "@/platform/ui/page";
import { Button } from "@/platform/ui/button";
import { ActionButton, ConfirmAction } from "@/platform/ui/form";
import { Empty } from "@/platform/ui/empty";
import { SegmentedLinks } from "@/platform/ui/segmented";
import { dateTime, dhakaISO, longDate, relativeTime, todayISO } from "@/platform/lib/dates";
import { clearReadAction, markAllReadAction, setNotificationReadAction } from "./actions";

export const metadata: Metadata = { title: "Notifications" };

/** Today and yesterday in Dhaka, for grouping. Outside the component: it reads the clock. */
function recentDays() {
  return { today: todayISO(), yesterday: dhakaISO(new Date(Date.now() - 86_400_000)) };
}

function dayLabel(d: Date, today: string, yesterday: string) {
  const iso = dhakaISO(d);
  if (iso === today) return "Today";
  if (iso === yesterday) return "Yesterday";
  return longDate(d);
}

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const actor = await requireActor();
  const sp = await searchParams;
  const show = sp.show === "all" ? "all" : "unread";
  const { rows, unread, total } = await listNotifications(actor, show);
  const { today, yesterday } = recentDays();
  const items = rows.map((r) => ({ ...r, when: `${relativeTime(r.createdAt)} · ${dateTime(r.createdAt)}`, group: dayLabel(r.createdAt, today, yesterday) }));
  const readCount = total - unread;

  return (
    <Page
      title="Notifications"
      width="full"
      subtitle="Approvals, assignments, mentions and document updates meant for you. Choose which ones also come by email in Account."
      actions={
        <>
          {unread > 0 && (
            <ActionButton size="sm" variant="tinted" action={markAllReadAction}>
              <CheckCheck /> Mark all as read
            </ActionButton>
          )}
          {readCount > 0 && (
            <ConfirmAction
              title="Clear read notifications?"
              description={`${readCount} read ${readCount === 1 ? "notification is" : "notifications are"} deleted. Unread ones stay. The tickets, messages and documents they point to aren't affected.`}
              confirmLabel="Clear read"
              danger
              action={clearReadAction}
              trigger={
                <Button size="sm" variant="ghost">
                  <Trash2 /> <span className="hidden sm:inline">Clear read</span>
                </Button>
              }
            />
          )}
          <Button asChild size="sm" variant="ghost">
            <Link href="/manage/account#email">
              <Settings /> <span className="hidden sm:inline">Email settings</span>
            </Link>
          </Button>
        </>
      }
    >
      <SegmentedLinks
        className="mb-4"
        value={show}
        options={[
          { value: "unread", label: "Unread", count: unread, href: "/manage/notifications" },
          { value: "all", label: "All", count: total, href: "/manage/notifications?show=all" },
        ]}
      />
      {items.length === 0 ? (
        <div className="rounded-group border border-separator bg-surface">
          <Empty icon={<Bell />} title={show === "unread" ? "You're all caught up" : "No notifications yet"}>
            {show === "unread" && total > 0 ? (
              <>
                Nothing unread. <Link href="/manage/notifications?show=all" className="text-accent hover:underline">See all notifications</Link>
              </>
            ) : (
              "When a ticket needs your approval, work is assigned to you or someone mentions you, it shows up here."
            )}
          </Empty>
        </div>
      ) : (
        <>
          <InboxList rows={items} readAction={setNotificationReadAction} />
          {rows.length === INBOX_LIMIT && <p className="mt-3 px-1 text-footnote text-fg-2">Showing the latest {INBOX_LIMIT}. Clear read notifications to see older ones.</p>}
        </>
      )}
    </Page>
  );
}
