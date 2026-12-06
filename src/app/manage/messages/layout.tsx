import type { Metadata } from "next";
import { requirePagePermission } from "@/platform/auth/actor";
import { listChannels, channelPeopleOptions } from "@/modules/messaging/queries";
import { MessagesFrame } from "@/modules/messaging/components/inbox";
import { NewChannelButton } from "@/modules/messaging/components/channel-forms";
import { createChannelAction } from "./actions";

export const metadata: Metadata = { title: "Messages" };

export default async function MessagesLayout({ children }: { children: React.ReactNode }) {
  const actor = await requirePagePermission("messages.use");
  const canManage = actor.can("messages.channels.manage");
  const [channels, people] = await Promise.all([listChannels(actor), canManage ? channelPeopleOptions() : Promise.resolve([])]);
  return (
    <MessagesFrame initial={channels} newChannel={canManage ? <NewChannelButton action={createChannelAction} people={people.filter((p) => p.id !== actor.userId)} /> : null}>
      {children}
    </MessagesFrame>
  );
}
