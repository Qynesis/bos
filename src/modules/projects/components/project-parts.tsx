"use client";
import { useId, useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, MoreHorizontal, Pencil, Plus, Trash2, UserMinus, UserPlus } from "lucide-react";
import type { ActionResult } from "@/platform/action";
import { Button } from "@/platform/ui/button";
import { Checkbox, Menu, MenuContent, MenuItem, MenuTrigger } from "@/platform/ui/controls";
import { Input, Select, Textarea } from "@/platform/ui/input";
import { ConfirmAction, F, FormSheet, type FormAction } from "@/platform/ui/form";
import { Avatar } from "@/platform/ui/avatar";
import { Badge } from "@/platform/ui/badge";
import { Dialog } from "@/platform/ui/sheet";
import { cn } from "@/platform/ui/cn";
import { projectStatusText, statusesFor, type ProjectKind } from "../schema";

// ── Requirements ───────────────────────────────────────────────────────────

type Req = { id: string; title: string; detail: string | null; acceptance: string | null; done: boolean };

function ReqFields({ r }: { r?: Req }) {
  return (
    <>
      <F name="title" label="Requirement">
        <Input id="title" name="title" defaultValue={r?.title ?? ""} required autoFocus />
      </F>
      <F name="detail" label="Details" optional>
        <Textarea id="detail" name="detail" rows={4} defaultValue={r?.detail ?? ""} />
      </F>
      <F name="acceptance" label="Done when" optional hint="How the client will accept it">
        <Textarea id="acceptance" name="acceptance" rows={2} defaultValue={r?.acceptance ?? ""} />
      </F>
    </>
  );
}

function SortableReq({
  r,
  canEdit,
  canTick,
  onToggle,
  update,
  remove,
}: {
  r: Req;
  canEdit: boolean;
  canTick: boolean;
  onToggle: (done: boolean) => void;
  update: FormAction<void>;
  remove: () => Promise<ActionResult<void>>;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: r.id, disabled: !canEdit });
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [removing, startRemove] = useTransition();
  const router = useRouter();
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("group flex items-start gap-3 bg-surface px-4 py-3", isDragging && "relative z-10 shadow-float")}
    >
      {canEdit && (
        <button type="button" {...attributes} {...listeners} className="-ml-2 mt-0.5 cursor-grab touch-none rounded p-0.5 text-fg-3 opacity-0 hover:text-fg-2 focus:opacity-100 group-hover:opacity-100" aria-label={`Reorder ${r.title}`}>
          <GripVertical className="size-4" />
        </button>
      )}
      <Checkbox checked={r.done} disabled={!canTick} onCheckedChange={(v) => onToggle(v === true)} className="mt-0.5" aria-label={r.done ? `Mark “${r.title}” not done` : `Mark “${r.title}” done`} />
      <div className="min-w-0 flex-1">
        <p className={cn("text-body text-fg", r.done && "text-fg-2 line-through decoration-fg-3")}>{r.title}</p>
        {r.detail && <p className="mt-1 whitespace-pre-wrap text-subhead text-fg-2">{r.detail}</p>}
        {r.acceptance && <p className="mt-1 text-subhead text-fg-2">Done when: {r.acceptance}</p>}
      </div>
      {canEdit && (
        <>
          <Menu>
            <MenuTrigger asChild>
              <Button size="icon-sm" variant="ghost" aria-label={`Options for ${r.title}`}>
                <MoreHorizontal />
              </Button>
            </MenuTrigger>
            <MenuContent>
              <MenuItem onSelect={() => setEditing(true)}>
                <Pencil /> Edit
              </MenuItem>
              <MenuItem destructive onSelect={() => setConfirming(true)}>
                <Trash2 /> Remove
              </MenuItem>
            </MenuContent>
          </Menu>
          <FormSheet open={editing} onOpenChange={setEditing} title="Edit requirement" action={update} submitLabel="Save">
            <ReqFields r={r} />
          </FormSheet>
          <Dialog
            open={confirming}
            onOpenChange={setConfirming}
            title="Remove this requirement?"
            description={r.title}
            footer={
              <>
                <Button variant="secondary" onClick={() => setConfirming(false)}>
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  pending={removing}
                  onClick={() =>
                    startRemove(async () => {
                      const res = await remove();
                      if (res.ok) toast.success("Requirement removed");
                      else toast.error(res.error);
                      setConfirming(false);
                      router.refresh();
                    })
                  }
                >
                  Remove
                </Button>
              </>
            }
          />
        </>
      )}
    </div>
  );
}

export function RequirementsList({
  items,
  canEdit,
  canTick,
  addAction,
  updateAction,
  removeAction,
  toggleAction,
  reorderAction,
}: {
  items: Req[];
  canEdit: boolean;
  canTick: boolean;
  addAction: FormAction<void>;
  updateAction: (id: string, form: FormData) => Promise<ActionResult<void>>;
  removeAction: (id: string) => Promise<ActionResult<void>>;
  toggleAction: (id: string, done: boolean) => Promise<ActionResult<void>>;
  reorderAction: (ids: string[]) => Promise<ActionResult<void>>;
}) {
  const router = useRouter();
  const [, start] = useTransition();
  const [list, setList] = useOptimistic(items);
  const dndId = useId(); // stable dnd-kit aria ids between server and client
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const done = list.filter((r) => r.done).length;

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const from = list.findIndex((r) => r.id === e.active.id);
    const to = list.findIndex((r) => r.id === e.over!.id);
    const next = arrayMove(list, from, to);
    start(async () => {
      setList(next);
      const res = await reorderAction(next.map((r) => r.id));
      if (!res.ok) toast.error(res.error);
      router.refresh();
    });
  }

  return (
    <section>
      <div className="flex items-end justify-between gap-3 px-4 pb-2">
        <div>
          <h2 className="text-headline font-semibold">Requirements</h2>
          <p className="mt-0.5 text-subhead text-fg-2">
            {list.length ? `${done} of ${list.length} done` : "What the client needs, one item each. Tick them off as the team delivers."}
          </p>
        </div>
        {canEdit && (
          <FormSheet
            title="Add requirement"
            trigger={
              <Button size="sm" variant="plain">
                <Plus /> Add
              </Button>
            }
            action={addAction}
            submitLabel="Add requirement"
          >
            <ReqFields />
          </FormSheet>
        )}
      </div>
      {list.length > 0 && (
        <div className="inset-rows overflow-hidden rounded-group border border-separator bg-surface">
          <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={list.map((r) => r.id)} strategy={verticalListSortingStrategy}>
              {list.map((r) => (
                <SortableReq
                  key={r.id}
                  r={r}
                  canEdit={canEdit}
                  canTick={canTick}
                  update={updateAction.bind(null, r.id)}
                  remove={() => removeAction(r.id)}
                  onToggle={(v) =>
                    start(async () => {
                      setList(list.map((x) => (x.id === r.id ? { ...x, done: v } : x)));
                      const res = await toggleAction(r.id, v);
                      if (!res.ok) toast.error(res.error);
                      router.refresh();
                    })
                  }
                />
              ))}
            </SortableContext>
          </DndContext>
        </div>
      )}
    </section>
  );
}

// ── Team ───────────────────────────────────────────────────────────────────

type Member = {
  id: string;
  name: string;
  designation: string | null;
  role: string;
  roleKey: string;
  payBasis: "SALARY" | "PROJECT" | "MIXED";
  since: string | null;
  hasAccount: boolean;
};

const payLabel = { SALARY: "Salary", PROJECT: "Project basis", MIXED: "Mixed" } as const;

export function TeamList({
  members,
  canManage,
  addAction,
  removeAction,
  people,
  roles,
}: {
  members: Member[];
  canManage: boolean;
  addAction: FormAction<null>;
  removeAction: (id: string, form: FormData) => Promise<ActionResult<void>>;
  people: { id: string; fullName: string; payBasis: "SALARY" | "PROJECT" | "MIXED"; designation: string | null }[];
  roles: { id: string; name: string; description: string | null }[];
}) {
  const [personId, setPersonId] = useState("");
  const person = people.find((p) => p.id === personId);
  return (
    <section>
      <div className="flex items-end justify-between gap-3 px-4 pb-2">
        <div>
          <h2 className="text-headline font-semibold">Team</h2>
          <p className="mt-0.5 text-subhead text-fg-2">Each person&apos;s role here decides what they can do on this project only.</p>
        </div>
        {canManage && (
          <FormSheet
            title="Add to the project"
            description="Pick a person and their role on this project. Someone can hold different roles on different projects."
            trigger={
              <Button size="sm" variant="plain">
                <UserPlus /> Add person
              </Button>
            }
            action={addAction}
            submitLabel="Add to project"
          >
            <F name="employeeId" label="Person">
              <Select id="employeeId" name="employeeId" required value={personId} onChange={(e) => setPersonId(e.target.value)}>
                <option value="" disabled>
                  Choose someone
                </option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName}
                    {p.designation ? ` — ${p.designation}` : ""}
                  </option>
                ))}
              </Select>
            </F>
            <F name="roleId" label="Role on this project">
              <Select id="roleId" name="roleId" required defaultValue="">
                <option value="" disabled>
                  Choose a role
                </option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                    {r.description ? ` — ${r.description}` : ""}
                  </option>
                ))}
              </Select>
            </F>
            <div className="grid gap-4 sm:grid-cols-2">
              <F name="payBasis" label="Paid on this project by" hint={person ? `Usually ${payLabel[person.payBasis].toLowerCase()}` : undefined}>
                <Select id="payBasis" name="payBasis" key={personId} defaultValue={person?.payBasis ?? "SALARY"}>
                  <option value="SALARY">Salary</option>
                  <option value="PROJECT">Project basis</option>
                  <option value="MIXED">Mixed</option>
                </Select>
              </F>
              <F name="fromOn" label="From" optional>
                <Input id="fromOn" name="fromOn" type="date" />
              </F>
            </div>
          </FormSheet>
        )}
      </div>
      <div className="inset-rows inset-lead overflow-hidden rounded-group border border-separator bg-surface" style={{ ["--inset" as string]: "60px" }}>
        {members.length === 0 ? (
          <p className="px-4 py-4 text-body text-fg-2">Nobody is assigned yet.</p>
        ) : (
          members.map((m) => (
            <div key={m.id} className="flex items-center gap-3 px-4 py-2.5">
              <Avatar name={m.name} size={32} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-body text-fg">
                  {m.name}
                  {!m.hasAccount && <span className="ml-2 text-subhead text-fg-3">No account yet</span>}
                </p>
                <p className="truncate text-subhead text-fg-2">{[m.designation, payLabel[m.payBasis], m.since ? `since ${m.since}` : null].filter(Boolean).join(" · ")}</p>
              </div>
              <Badge tone={m.roleKey === "project_manager" ? "accent" : m.roleKey === "team_lead" ? "purple" : "neutral"}>{m.role}</Badge>
              {canManage && (
                <ConfirmAction
                  trigger={
                    <Button size="icon-sm" variant="ghost" aria-label={`Remove ${m.name} from the project`}>
                      <UserMinus />
                    </Button>
                  }
                  title={`Remove ${m.name}?`}
                  description={`They stop being ${m.role} on this project and lose the access that role gave them here. Their past work stays.`}
                  confirmLabel="Remove from project"
                  danger
                  reason={{ label: "Reason", placeholder: "Optional" }}
                  action={removeAction.bind(null, m.id)}
                />
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
}

// ── Status ─────────────────────────────────────────────────────────────────

/** Research is finished with its own button, which asks for the decision. */
export function StatusButton({ action, status, kind }: { action: FormAction<null>; status: string; kind: ProjectKind }) {
  return (
    <FormSheet
      title="Change status"
      trigger={
        <Button size="sm" variant="secondary">
          Change status
        </Button>
      }
      action={action}
      submitLabel="Change status"
    >
      <F name="status" label="Status">
        <Select id="status" name="status" defaultValue={status}>
          {statusesFor(kind).filter((s) => kind !== "RESEARCH" || s !== "DELIVERED" || s === status).map((s) => (
            <option key={s} value={s}>
              {projectStatusText(kind, s)}
            </option>
          ))}
        </Select>
      </F>
      <F name="note" label="Note" optional hint="Required when putting a project on hold or cancelling it">
        <Textarea id="note" name="note" rows={3} />
      </F>
    </FormSheet>
  );
}
