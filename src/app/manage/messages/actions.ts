"use server";
import { requireActor } from "@/platform/auth/actor";
import { runAction } from "@/platform/action";
import { formToObject } from "@/platform/lib/zod";
import * as M from "@/modules/messaging/service";

export async function postMessageAction(channelId: string, body: string, replyToId?: string) {
  const actor = await requireActor();
  return runAction(() => M.postMessage(actor, channelId, { body, replyToId }));
}

export async function editMessageAction(messageId: string, body: string) {
  const actor = await requireActor();
  return runAction(() => M.editMessage(actor, messageId, body), "Message edited");
}

export async function deleteMessageAction(messageId: string) {
  const actor = await requireActor();
  return runAction(() => M.deleteMessage(actor, messageId), "Message deleted");
}

export async function markReadAction(channelId: string) {
  const actor = await requireActor();
  return runAction(() => M.markRead(actor, channelId));
}

export async function createChannelAction(form: FormData) {
  const actor = await requireActor();
  return runAction(async () => {
    const ch = await M.createChannel(actor, formToObject(form), form.getAll("memberIds").map(String));
    return { id: ch.id };
  }, "Channel created");
}

export async function updateChannelAction(channelId: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => M.updateChannel(actor, channelId, formToObject(form)), "Channel saved");
}

export async function archiveChannelAction(channelId: string, archived: boolean) {
  const actor = await requireActor();
  return runAction(() => M.setChannelArchived(actor, channelId, archived), archived ? "Channel archived" : "Channel reopened");
}

export async function addMembersAction(channelId: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => M.addChannelMembers(actor, channelId, form.getAll("memberIds").map(String)), "People added");
}

export async function removeMemberAction(channelId: string, userId: string) {
  const actor = await requireActor();
  return runAction(() => M.removeChannelMember(actor, channelId, userId), "Removed from channel");
}

export async function setMemberRoleAction(channelId: string, userId: string, role: "MEMBER" | "ADMIN") {
  const actor = await requireActor();
  return runAction(() => M.setChannelRole(actor, channelId, userId, role), role === "ADMIN" ? "Now a channel admin" : "No longer an admin");
}
