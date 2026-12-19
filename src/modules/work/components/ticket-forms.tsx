"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CheckCheck, Eye, Pencil, Play, Plus, RotateCcw, UserPlus, X } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Input, Select, Textarea } from "@/platform/ui/input";
import { Switch } from "@/platform/ui/controls";
import { ActionButton, ActionForm, ConfirmAction, F, FormSheet, type FormAction } from "@/platform/ui/form";
import { Segmented } from "@/platform/ui/segmented";
import type { ActionResult } from "@/platform/action";
import { TICKET_KINDS, ticketKindLabel, type TicketKind } from "../ticket-schema";

import { PeoplePicker, type Person } from "@/platform/ui/people-picker";
import { ProjectOptions, type ProjectOption } from "@/modules/projects/components/project-options";

export { PeoplePicker };


type TicketValues = { kind?: TicketKind; title?: string; body?: string | null; priority?: number; dueOn?: string | null };

function TicketFields({ v = {} }: { v?: TicketValues }) {
  const [kind, setKind] = useState<TicketKind>(v.kind ?? "TASK");
  return (
    <>
      <input type="hidden" name="kind" value={kind} />
      <F name="kind" label="Kind">
        <Segmented aria-label="Kind" value={kind} onChange={setKind} options={TICKET_KINDS.map((k) => ({ value: k, label: ticketKindLabel[k] }))} className="flex w-full [&>*]:flex-1" />
      </F>
      <F name="title" label="Title">
        <Input id="title" name="title" defaultValue={v.title ?? ""} required placeholder="Short and specific" />
      </F>
      <F name="body" label="Details" optional hint="Steps, links, what done looks like">
        <Textarea id="body" name="body" rows={7} defaultValue={v.body ?? ""} />
      </F>
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="priority" label="Priority">
          <Select id="priority" name="priority" defaultValue={String(v.priority ?? 2)}>
            <option value="1">Urgent</option>
            <option value="2">Normal</option>
            <option value="3">Low</option>
          </Select>
        </F>
        <F name="dueOn" label="Due" optional>
          <Input id="dueOn" name="dueOn" type="date" defaultValue={v.dueOn ?? ""} />
        </F>
      </div>
    </>
  );
}

export function NewTicketButton({
  action,
  projects,
  projectId,
  milestones,
  people,
  canDelegate = false,
  label = "New ticket",
  size = "sm",
}: {
  action: FormAction<{ id: string; status: string }>;
  /** `delegate`: the viewer may approve and assign tickets there, so they can pick people straight away. */
  projects: (ProjectOption & { delegate: boolean })[];
  projectId?: string;
  /** Who can be given the work. */
  people?: Person[];
  /** Same as `delegate`, for a fixed project. */
  canDelegate?: boolean;
  /** Open milestones of the fixed project: the new ticket can count towards one. */
  milestones?: { id: string; title: string }[];
  label?: string;
  size?: "sm" | "md";
}) {
  const router = useRouter();
  const [chosen, setChosen] = useState("");
  const delegate = Boolean(people?.length) && (projectId ? canDelegate : Boolean(projects.find((p) => p.id === chosen)?.delegate));
  return (
    <FormSheet
      title="New ticket"
      description={
        delegate
          ? "Choose who does the work and it starts right away, with you responsible. Leave it empty to send it for approval."
          : "A manager approves it and takes responsibility before work is assigned, unless a routing rule handles it."
      }
      size="lg"
      trigger={
        <Button size={size}>
          <Plus /> {label}
        </Button>
      }
      action={action}
      submitLabel="Open ticket"
      onSuccess={(d) => router.push(`/manage/tickets/${d.id}`)}
    >
      {projectId ? (
        <input type="hidden" name="projectId" value={projectId} />
      ) : (
        <F name="projectId" label="Project or area">
          <Select id="projectId" name="projectId" required value={chosen} onChange={(e) => setChosen(e.target.value)}>
            <option value="" disabled>
              Choose where this belongs
            </option>
            <ProjectOptions projects={projects} />
          </Select>
        </F>
      )}
      <TicketFields />
      {delegate && (
        <F name="assigneeIds" label="Assign to" optional hint="They're told straight away. You get their replies and progress.">
          <PeoplePicker people={people!} />
        </F>
      )}
      {milestones && milestones.length > 0 && (
        <F name="milestoneId" label="Milestone" optional hint="The goal this ticket counts towards">
          <Select id="milestoneId" name="milestoneId" defaultValue="">
            <option value="">No milestone</option>
            {milestones.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </Select>
        </F>
      )}
    </FormSheet>
  );
}

export function EditTicketButton({ action, values }: { action: FormAction<void>; values: TicketValues }) {
  return (
    <FormSheet
      title="Edit ticket"
      size="lg"
      trigger={
        <Button size="sm" variant="secondary">
          <Pencil /> Edit
        </Button>
      }
      action={action}
      submitLabel="Save changes"
    >
      <TicketFields v={values} />
    </FormSheet>
  );
}

type Can = { approve: boolean; reject: boolean; assign: boolean; start: boolean; review: boolean; done: boolean; reopen: boolean; edit: boolean; comment: boolean };

export function TicketActions({
  can,
  people,
  assigned,
  approve,
  reject,
  assign,
  move,
}: {
  can: Can;
  people: Person[];
  assigned: string[];
  approve: FormAction<void>;
  reject: FormAction<void>;
  assign: FormAction<void>;
  move: (to: "IN_PROGRESS" | "IN_REVIEW" | "DONE" | "REOPEN") => Promise<ActionResult<void>>;
}) {
  return (
    <>
      {can.reject && (
        <ConfirmAction
          trigger={
            <Button size="sm" variant="danger-plain">
              <X /> Reject
            </Button>
          }
          title="Reject this ticket?"
          description="It closes without work. The person who opened it sees your reason."
          confirmLabel="Reject ticket"
          danger
          reason={{ label: "Reason", required: true }}
          action={reject}
        />
      )}
      {can.approve && (
        <FormSheet
          title="Approve and take responsibility"
          description="You become responsible for this ticket: delegating it and seeing it through. Assign people now or later."
          trigger={
            <Button size="sm">
              <Check /> Approve
            </Button>
          }
          action={approve}
          submitLabel="Approve ticket"
        >
          <F name="assigneeIds" label="Assign to" optional>
            <PeoplePicker people={people} selected={assigned} />
          </F>
          <F name="note" label="Note" optional>
            <Textarea id="note" name="note" rows={2} />
          </F>
        </FormSheet>
      )}
      {can.assign && (
        <FormSheet
          title="Who works on this"
          trigger={
            <Button size="sm" variant="secondary">
              <UserPlus /> Assign
            </Button>
          }
          action={assign}
          submitLabel="Save assignment"
        >
          <PeoplePicker people={people} selected={assigned} />
        </FormSheet>
      )}
      {can.start && (
        <ActionButton size="sm" variant="secondary" action={() => move("IN_PROGRESS")}>
          <Play /> Start work
        </ActionButton>
      )}
      {can.review && (
        <ActionButton size="sm" variant="secondary" action={() => move("IN_REVIEW")}>
          <Eye /> Send for review
        </ActionButton>
      )}
      {can.done && (
        <ActionButton size="sm" variant="strong" action={() => move("DONE")}>
          <CheckCheck /> Mark done
        </ActionButton>
      )}
      {can.reopen && (
        <ActionButton size="sm" variant="secondary" action={() => move("REOPEN")}>
          <RotateCcw /> Reopen
        </ActionButton>
      )}
    </>
  );
}

export function CommentBox({ action }: { action: FormAction<void> }) {
  return (
    <ActionForm action={action} reset className="space-y-3">
      <F name="body" label="Reply" className="[&_label]:sr-only">
        <Textarea id="body" name="body" rows={4} required placeholder="Write a reply. Everyone involved gets notified." />
      </F>
      <div className="flex justify-end">
        <Button type="submit" size="sm">
          Post reply
        </Button>
      </div>
    </ActionForm>
  );
}

type RouteValues = { projectId: string | null; kind: TicketKind | null; ownerUserId: string; assigneeId: string | null; autoApprove: boolean; note: string | null };

export function RouteSheet({
  action,
  values,
  projects,
  owners,
  people,
  trigger,
  title,
  globalAllowed,
}: {
  action: FormAction<null>;
  values?: RouteValues;
  projects: ProjectOption[];
  owners: { id: string; name: string }[];
  people: { id: string; name: string }[];
  trigger: React.ReactNode;
  title: string;
  globalAllowed: boolean;
}) {
  const [auto, setAuto] = useState(values?.autoApprove ?? false);
  return (
    <FormSheet title={title} description="New tickets that match go straight to this owner instead of waiting for any approver." trigger={trigger} action={action} submitLabel="Save rule">
      <F name="projectId" label="Project or area">
        <Select id="projectId" name="projectId" defaultValue={values?.projectId ?? (globalAllowed ? "" : (projects[0]?.id ?? ""))}>
          {globalAllowed && <option value="">Every project (company default)</option>}
          <ProjectOptions projects={projects} />
        </Select>
      </F>
      <F name="kind" label="Ticket kind">
        <Select id="kind" name="kind" defaultValue={values?.kind ?? ""}>
          <option value="">Any kind</option>
          {TICKET_KINDS.map((k) => (
            <option key={k} value={k}>
              {ticketKindLabel[k]}
            </option>
          ))}
        </Select>
      </F>
      <F name="ownerUserId" label="Responsible person" hint="Must be able to approve tickets on the matching projects">
        <Select id="ownerUserId" name="ownerUserId" required defaultValue={values?.ownerUserId ?? ""}>
          <option value="" disabled>
            Choose someone
          </option>
          {owners.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Select>
      </F>
      <F name="assigneeId" label="Assign the work to" optional hint="E.g. the dedicated support person who replies to tickets">
        <Select id="assigneeId" name="assigneeId" defaultValue={values?.assigneeId ?? ""}>
          <option value="">Nobody automatically</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </F>
      <label className="flex items-start justify-between gap-4 rounded-group border border-separator px-4 py-3">
        <span>
          <span className="block text-body">Approve automatically</span>
          <span className="block text-subhead text-fg-2">Skip the approval step: the responsible person is set straight away.</span>
        </span>
        <Switch checked={auto} onCheckedChange={setAuto} aria-label="Approve automatically" />
        {auto && <input type="hidden" name="autoApprove" value="on" />}
      </label>
      <F name="note" label="Note" optional>
        <Input id="note" name="note" defaultValue={values?.note ?? ""} placeholder="e.g. Support desk handles client issues" />
      </F>
    </FormSheet>
  );
}
