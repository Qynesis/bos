import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireActor } from "@/platform/auth/actor";
import { channelPeopleOptions, getChannel, listMessages } from "@/modules/messaging/queries";
import { Conversation } from "@/modules/messaging/components/conversation";
import { ChannelInfo } from "@/modules/messaging/components/channel-forms";
import * as A from "../actions";

export async function generateMetadata({ params }: { params: Promise<{ channelId: string }> }): Promise<Metadata> {
  const actor = await requireActor();
  const ch = await getChannel(actor, (await params).channelId);
  return { title: ch ? ch.name : "Messages" };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ChannelPage({ params }: { params: Promise<{ channelId: string }> }) {
  const actor = await requireActor();
  const { channelId } = await params;
  if (!UUID.test(channelId)) notFound();
  const [channel, page] = await Promise.all([getChannel(actor, channelId), listMessages(actor, channelId)]);
  if (!channel || !page) notFound();
  const people = channel.access.admin && channel.kind === "GROUP" ? await channelPeopleOptions() : [];

  return (
    <Conversation
      key={channel.id}
      channel={channel}
      me={{ id: actor.userId, name: actor.name }}
      initial={page.messages}
      initialHasMore={page.hasMore}
      initialCursor={page.cursor}
      postAction={A.postMessageAction}
      editAction={A.editMessageAction}
      deleteAction={A.deleteMessageAction}
      markReadAction={A.markReadAction}
      info={
        <ChannelInfo
          channel={channel}
          meId={actor.userId}
          people={people}
          updateAction={A.updateChannelAction.bind(null, channelId)}
          archiveAction={A.archiveChannelAction.bind(null, channelId)}
          addMembersAction={A.addMembersAction.bind(null, channelId)}
          removeMemberAction={A.removeMemberAction.bind(null, channelId)}
          setRoleAction={A.setMemberRoleAction.bind(null, channelId)}
        />
      }
    />
  );
}
