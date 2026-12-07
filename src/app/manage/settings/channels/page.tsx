import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Lock, Megaphone, MessagesSquare } from "lucide-react";
import { requireActor } from "@/platform/auth/actor";
import { channelDirectory } from "@/modules/settings/queries";
import { channelPeopleOptions } from "@/modules/messaging/queries";
import { channelKindLabel } from "@/modules/messaging/schema";
import { NewChannelButton } from "@/modules/messaging/components/channel-forms";
import { SettingsTabs } from "@/modules/settings/components/tabs";
import { Page } from "@/platform/ui/page";
import { Badge } from "@/platform/ui/badge";
import { Button } from "@/platform/ui/button";
import { ActionButton } from "@/platform/ui/form";
import { Empty } from "@/platform/ui/empty";
import { SegmentedLinks } from "@/platform/ui/segmented";
import { Table, TBody, THead, TR } from "@/platform/ui/table";
import { relativeTime } from "@/platform/lib/dates";
import { archiveChannelAction, createChannelAction } from "../../messages/actions";

export const metadata: Metadata = { title: "Channels" };

export default async function ChannelsSettingsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const actor = await requireActor();
  if (!actor.can("messages.channels.manage")) redirect("/manage/forbidden");
  const [all, people, sp] = await Promise.all([channelDirectory(actor), channelPeopleOptions(), searchParams]);
  const show = sp.show === "archived" ? "archived" : "active";
  const rows = all.filter((c) => (show === "archived" ? c.archived : !c.archived));
  const archivedCount = all.filter((c) => c.archived).length;
  return (
    <Page
      title="Channels"
      width="full"
      back={{ href: "/manage/settings", label: "Settings" }}
      subtitle="Every channel in the company. The company channel reaches everyone, each project gets a formal channel automatically, and groups are any mix of people you choose."
      actions={<NewChannelButton action={createChannelAction} people={people.filter((p) => p.id !== actor.userId)} />}
    >
      <SettingsTabs actor={actor} value="channels" />
      <SegmentedLinks
        className="mb-4"
        value={show}
        options={[
          { value: "active", label: "Active", count: all.length - archivedCount, href: "/manage/settings/channels" },
          { value: "archived", label: "Archived", count: archivedCount, href: "/manage/settings/channels?show=archived" },
        ]}
      />
      {rows.length === 0 ? (
        <div className="rounded-group border border-separator bg-surface">
          <Empty icon={<MessagesSquare />} title={show === "archived" ? "No archived channels" : "No channels yet"}>
            {show === "archived" ? "Archived channels keep their messages and can be reopened." : "Create a group for a team, or an announcement channel where only admins post."}
          </Empty>
        </div>
      ) : (
        <Table>
          <THead>
            <tr>
              <th>Channel</th>
              <th>Type</th>
              <th className="text-right">People</th>
              <th className="hidden text-right md:table-cell">Messages</th>
              <th className="hidden lg:table-cell">Last message</th>
              <th className="hidden md:table-cell">Rules</th>
              <th className="text-right">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </THead>
          <TBody>
            {rows.map((c) => (
              <TR key={c.id}>
                <td className="max-w-[22rem]">
                  <Link href={`/manage/messages/${c.id}`} className="font-semibold hover:underline">
                    {c.name}
                  </Link>
                  {c.project && <span className="block text-subhead text-fg-2">{c.project.code}</span>}
                  {!c.project && c.description && <span className="block truncate text-subhead text-fg-2">{c.description}</span>}
                </td>
                <td>{channelKindLabel[c.kind]}</td>
                <td className="num text-right">{c.people}</td>
                <td className="num hidden text-right md:table-cell">{c.messages}</td>
                <td className="hidden text-subhead text-fg-2 lg:table-cell">{c.lastAt ? relativeTime(c.lastAt) : "—"}</td>
                <td className="hidden md:table-cell">
                  <span className="flex flex-wrap gap-1.5">
                    {c.formal && (
                      <Badge tone="purple">
                        <Lock className="size-3" /> Formal
                      </Badge>
                    )}
                    {c.adminsOnly && (
                      <Badge tone="warning">
                        <Megaphone className="size-3" /> Admins post
                      </Badge>
                    )}
                    {!c.formal && !c.adminsOnly && <span className="text-fg-3">—</span>}
                  </span>
                </td>
                <td className="text-right whitespace-nowrap">
                  <span className="inline-flex gap-1">
                    <Button asChild size="sm" variant="ghost">
                      <Link href={`/manage/messages/${c.id}`}>Open</Link>
                    </Button>
                    {c.kind !== "GENERAL" && (
                      <ActionButton size="sm" variant="ghost" action={archiveChannelAction.bind(null, c.id, !c.archived)}>
                        {c.archived ? "Reopen" : "Archive"}
                      </ActionButton>
                    )}
                  </span>
                </td>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      <p className="mt-3 px-1 text-footnote text-fg-2">Members, admins and channel details are edited from the channel itself: open it and use Channel details.</p>
    </Page>
  );
}
