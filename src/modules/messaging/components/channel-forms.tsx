"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Archive, Download, Info, Lock, MoreHorizontal, Pencil, Plus, ShieldCheck, UserMinus, UserPlus } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Input, Textarea } from "@/platform/ui/input";
import { Checkbox, Menu, MenuContent, MenuItem, MenuTrigger } from "@/platform/ui/controls";
import { ActionButton, ConfirmAction, F, FormSheet, type FormAction } from "@/platform/ui/form";
import { Sheet } from "@/platform/ui/sheet";
import { Avatar } from "@/platform/ui/avatar";
import { Badge } from "@/platform/ui/badge";
import { PeoplePicker, type Person } from "@/platform/ui/people-picker";
import type { ActionResult } from "@/platform/action";
import type { ChannelDetail } from "../queries";
import { channelKindLabel } from "../schema";

function ChannelFields({ values, lockName, formalLocked }: { values?: { name: string; description: string | null; formal: boolean; postPolicy: string }; lockName?: boolean; formalLocked?: boolean }) {
  return (
    <>
      <F name="name" label="Name" htmlFor="ch-name">
        <Input id="ch-name" name="name" required maxLength={80} defaultValue={values?.name} readOnly={lockName} placeholder="Design team, Leadership, Announcements" />
      </F>
      <F name="description" label="What it’s for" optional htmlFor="ch-desc">
        <Textarea id="ch-desc" name="description" rows={2} maxLength={500} defaultValue={values?.description ?? ""} />
      </F>
      <label className="flex items-start gap-3 rounded-group border border-separator px-4 py-3">
        <Checkbox name="formal" value="on" defaultChecked={values?.formal} disabled={formalLocked} className="mt-0.5" />
        {formalLocked && <input type="hidden" name="formal" value="on" />}
        <span>
          <span className="flex items-center gap-1.5 text-body font-semibold">
            <Lock className="size-3.5" /> Formal channel
          </span>
          <span className="block text-subhead text-fg-2">
            For official work communication. Messages can’t be edited or deleted and the transcript can be exported.
            {formalLocked ? " A formal channel stays formal." : " This can’t be undone."}
          </span>
        </span>
      </label>
      <label className="flex items-start gap-3 rounded-group border border-separator px-4 py-3">
        <Checkbox name="postPolicy" value="ADMINS" defaultChecked={values?.postPolicy === "ADMINS"} className="mt-0.5" />
        <span>
          <span className="block text-body font-semibold">Only admins post</span>
          <span className="block text-subhead text-fg-2">For announcements. Everyone else reads.</span>
        </span>
      </label>
    </>
  );
}

export function NewChannelButton({ action, people }: { action: FormAction<{ id: string }>; people: Person[] }) {
  const router = useRouter();
  const qc = useQueryClient();
  return (
    <FormSheet
      title="New channel"
      description="Pick any combination of people. You’re added as an admin."
      size="lg"
      submitLabel="Create channel"
      action={action}
      onSuccess={(d) => {
        qc.invalidateQueries({ queryKey: ["channels"] });
        router.push(`/manage/messages/${d.id}`);
      }}
      trigger={
        <Button size="sm">
          <Plus /> New channel
        </Button>
      }
    >
      <ChannelFields />
      <F name="memberIds" label="People">
        <PeoplePicker people={people} name="memberIds" />
      </F>
    </FormSheet>
  );
}

type Actions = {
  updateAction: FormAction<void>;
  archiveAction: (archived: boolean) => Promise<ActionResult<void>>;
  addMembersAction: FormAction<void>;
  removeMemberAction: (userId: string) => Promise<ActionResult<void>>;
  setRoleAction: (userId: string, role: "MEMBER" | "ADMIN") => Promise<ActionResult<void>>;
};

/** Channel details: purpose, who's in it, and (for admins) settings, people and archiving. */
export function ChannelInfo({ channel, meId, people, ...actions }: { channel: ChannelDetail; meId: string; people: Person[] } & Actions) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const router = useRouter();
  const admin = channel.access.admin;
  const group = channel.kind === "GROUP";
  const memberIds = new Set(channel.members.map((m) => m.userId));
  const canExport = channel.formal || admin;
  const shownMembers = channel.kind === "GENERAL" ? channel.members.slice(0, 50) : channel.members;

  return (
    <>
      <Button size="icon" variant="ghost" aria-label="Channel details" onClick={() => setOpen(true)}>
        <Info className="size-5" />
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title={channel.name} description={`${channelKindLabel[channel.kind]} channel · ${channel.audience}`}>
        <div className="space-y-6">
          <div className="flex flex-wrap gap-2">
            {channel.formal && (
              <Badge tone="purple">
                <Lock className="mr-1 size-3" /> Formal record
              </Badge>
            )}
            {channel.postPolicy === "ADMINS" && <Badge tone="accent">Only admins post</Badge>}
            {channel.archived && <Badge>Archived</Badge>}
          </div>
          <p className="text-body text-fg-2">
            {channel.description ??
              (channel.kind === "GENERAL"
                ? "Everyone at the company is in this channel."
                : channel.kind === "PROJECT"
                  ? "Everyone on the project team is in this channel. Add or remove people from the project's Team tab."
                  : "No description yet.")}
          </p>

          <div className="flex flex-wrap gap-2">
            {admin && channel.kind !== "PROJECT" && (
              <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
                <Pencil /> Edit channel
              </Button>
            )}
            {admin && channel.kind === "PROJECT" && (
              <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
                <Pencil /> Edit description
              </Button>
            )}
            {canExport && (
              <Button size="sm" variant="secondary" asChild>
                <a href={`/api/messages/${channel.id}/transcript`} download>
                  <Download /> Export transcript
                </a>
              </Button>
            )}
            {admin && group && !channel.archived && (
              <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
                <UserPlus /> Add people
              </Button>
            )}
          </div>

          <section>
            <h3 className="pb-2 text-subhead font-semibold text-fg-2">
              {channel.kind === "GENERAL" ? `People (${channel.members.length})` : `Members (${channel.members.length})`}
            </h3>
            <ul className="inset-rows rounded-group border border-separator">
              {shownMembers.map((m) => (
                <li key={m.userId} className="flex items-center gap-3 px-4 py-2.5">
                  <Avatar name={m.name} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body">
                      {m.name}
                      {m.userId === meId && <span className="text-fg-3"> (you)</span>}
                    </span>
                    {m.detail && <span className="block truncate text-subhead text-fg-2">{m.detail}</span>}
                  </span>
                  {m.role === "ADMIN" && <Badge tone="accent">Admin</Badge>}
                  {admin && group && (
                    <Menu>
                      <MenuTrigger className="rounded-full p-1.5 text-fg-2 hover:bg-press" aria-label={`Options for ${m.name}`}>
                        <MoreHorizontal className="size-4" />
                      </MenuTrigger>
                      <MenuContent>
                        {m.role === "ADMIN" ? (
                          <MenuItem onSelect={() => run(() => actions.setRoleAction(m.userId, "MEMBER"))}>
                            <ShieldCheck /> Remove admin
                          </MenuItem>
                        ) : (
                          <MenuItem onSelect={() => run(() => actions.setRoleAction(m.userId, "ADMIN"))}>
                            <ShieldCheck /> Make admin
                          </MenuItem>
                        )}
                        <MenuItem destructive onSelect={() => run(() => actions.removeMemberAction(m.userId))}>
                          <UserMinus /> Remove from channel
                        </MenuItem>
                      </MenuContent>
                    </Menu>
                  )}
                </li>
              ))}
              {channel.kind === "GENERAL" && channel.members.length > shownMembers.length && (
                <li className="px-4 py-2.5 text-subhead text-fg-2">and {channel.members.length - shownMembers.length} more</li>
              )}
            </ul>
          </section>

          {admin && group && (
            <section className="border-t border-separator pt-5">
              {channel.archived ? (
                <ActionButton size="sm" variant="secondary" action={() => actions.archiveAction(false)}>
                  <Archive /> Reopen channel
                </ActionButton>
              ) : (
                <ConfirmAction
                  title="Archive this channel?"
                  description="Nobody can post in it any more. Messages stay readable, and you can reopen it later."
                  confirmLabel="Archive channel"
                  action={() => actions.archiveAction(true)}
                  trigger={
                    <Button size="sm" variant="danger-plain">
                      <Archive /> Archive channel
                    </Button>
                  }
                />
              )}
            </section>
          )}
        </div>
      </Sheet>

      {admin && (
        <FormSheet open={editing} onOpenChange={setEditing} title="Edit channel" submitLabel="Save channel" action={actions.updateAction}>
          <ChannelFields
            values={{ name: channel.name, description: channel.description, formal: channel.formal, postPolicy: channel.postPolicy }}
            lockName={channel.kind === "PROJECT"}
            formalLocked={channel.formal}
          />
        </FormSheet>
      )}
      {admin && group && (
        <FormSheet open={adding} onOpenChange={setAdding} title="Add people" size="lg" submitLabel="Add people" action={actions.addMembersAction}>
          <PeoplePicker people={people.filter((p) => !memberIds.has(p.id))} name="memberIds" />
        </FormSheet>
      )}
    </>
  );

  async function run(fn: () => Promise<ActionResult<void>>) {
    const res = await fn();
    if (res.ok) {
      if (res.message) toast.success(res.message);
      router.refresh();
    } else toast.error(res.error);
  }
}
