"use client";
import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, CalendarClock, Check, CircleSlash, MoreHorizontal, Pencil, Play, Plus, RotateCcw, ShieldCheck, Trash2, X } from "lucide-react";
import type { ActionResult } from "@/platform/action";
import { Button } from "@/platform/ui/button";
import { Checkbox, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/platform/ui/controls";
import { Input, Select, Textarea } from "@/platform/ui/input";
import { ActionButton, F, FormSheet, type FormAction } from "@/platform/ui/form";
import { Dialog } from "@/platform/ui/sheet";
import { cn } from "@/platform/ui/cn";
import { MILESTONE_KINDS, milestoneKindLabel, type MilestoneKind } from "../schema";
import { shortDate } from "@/platform/lib/dates";

type Owner = { id: string; name: string; role: string | null };
export type MilestoneValues = { title: string; goal: string | null; kind: MilestoneKind; ownerId: string | null; startOn: string | null; dueOn: string | null };

function OwnerSelect({ owners, value }: { owners: Owner[]; value?: string | null }) {
  const team = owners.filter((o) => o.role);
  const rest = owners.filter((o) => !o.role);
  return (
    <Select id="ownerId" name="ownerId" defaultValue={value ?? ""}>
      <option value="">Nobody yet</option>
      {team.length > 0 && (
        <optgroup label="On this project">
          {team.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name} — {o.role}
            </option>
          ))}
        </optgroup>
      )}
      <optgroup label={team.length ? "Everyone else" : "People"}>
        {rest.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </optgroup>
    </Select>
  );
}

function Fields({ owners, m, create }: { owners: Owner[]; m?: MilestoneValues; create?: boolean }) {
  return (
    <>
      <F name="title" label="Milestone">
        <Input id="title" name="title" defaultValue={m?.title ?? ""} required autoFocus placeholder="e.g. Design approved by the client" />
      </F>
      <F name="goal" label="What it delivers" optional hint="One or two sentences the whole team can repeat">
        <Textarea id="goal" name="goal" rows={2} defaultValue={m?.goal ?? ""} />
      </F>
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="kind" label="Kind">
          <Select id="kind" name="kind" defaultValue={m?.kind ?? "INTERNAL"}>
            {MILESTONE_KINDS.map((k) => (
              <option key={k} value={k}>
                {milestoneKindLabel[k]}
              </option>
            ))}
          </Select>
        </F>
        <F name="ownerId" label="Owner" hint="Answers for it and keeps it moving">
          <OwnerSelect owners={owners} value={m?.ownerId} />
        </F>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="startOn" label="Starts" optional hint="It starts by itself on this day">
          <Input id="startOn" name="startOn" type="date" defaultValue={m?.startOn ?? ""} />
        </F>
        {create && (
          <F name="dueOn" label="Due" optional>
            <Input id="dueOn" name="dueOn" type="date" defaultValue={m?.dueOn ?? ""} />
          </F>
        )}
      </div>
      {create && (
        <F name="checks" label="Done when" optional hint="One item per line. It can only be marked done once every item is ticked.">
          <Textarea id="checks" name="checks" rows={4} placeholder={"Client signed off the screens\nStaging link shared"} />
        </F>
      )}
    </>
  );
}

export function NewMilestoneButton({ action, owners, hrefBase }: { action: FormAction<{ id: string }>; owners: Owner[]; hrefBase: string }) {
  const router = useRouter();
  return (
    <FormSheet
      title="Plan a milestone"
      description="A goal with a date and an owner. Tickets and requirements count towards it."
      trigger={
        <Button size="sm">
          <Plus /> New milestone
        </Button>
      }
      action={action}
      submitLabel="Plan milestone"
      onSuccess={(d) => router.push(`${hrefBase}/${d.id}`)}
    >
      <Fields owners={owners} create />
    </FormSheet>
  );
}

type MoveTarget = { id: string; title: string; dueOn: string | null };

function MoveField({ open, targets }: { open: number; targets: MoveTarget[] }) {
  if (!open) return null;
  return (
    <F name="moveTo" label={`Where the ${open} open ticket${open === 1 ? " goes" : "s go"}`} hint="They stay open; only their milestone changes.">
      <Select id="moveTo" name="moveTo" required defaultValue="">
        <option value="" disabled>
          Choose
        </option>
        {targets.map((t) => (
          <option key={t.id} value={t.id}>
            Move to “{t.title}”{t.dueOn ? ` (due ${shortDate(t.dueOn)})` : ""}
          </option>
        ))}
        <option value="none">Take them out of any milestone</option>
      </Select>
    </F>
  );
}

/** The milestone page's header actions: one clear next step, everything else in a menu. */
export function MilestoneActions({
  can,
  values,
  owners,
  atRisk,
  riskNote,
  open,
  checksLeft,
  reqsLeft,
  targets,
  actions,
  projectHref,
}: {
  can: { edit: boolean; reschedule: boolean; start: boolean; risk: boolean; complete: boolean; cancel: boolean; reopen: boolean; remove: boolean };
  values: MilestoneValues;
  owners: Owner[];
  atRisk: boolean;
  riskNote: string | null;
  open: number;
  checksLeft: number;
  reqsLeft: number;
  targets: MoveTarget[];
  projectHref: string;
  actions: {
    update: FormAction<null>;
    reschedule: FormAction<null>;
    start: () => Promise<ActionResult<null>>;
    risk: (atRisk: boolean, form: FormData) => Promise<ActionResult<null>>;
    complete: FormAction<{ moved: number }>;
    cancel: FormAction<{ moved: number }>;
    reopen: FormAction<null>;
    remove: () => Promise<ActionResult<null>>;
  };
}) {
  const router = useRouter();
  const [sheet, setSheet] = useState<null | "edit" | "date" | "risk" | "done" | "cancel" | "reopen" | "delete">(null);
  const [pending, start] = useTransition();
  const close = (o: boolean) => !o && setSheet(null);
  const blocked = checksLeft > 0 || reqsLeft > 0;
  const hasMenu = can.edit || can.reschedule || can.risk || can.cancel || can.remove;
  return (
    <>
      {can.start && (
        <ActionButton size="sm" variant="secondary" action={actions.start}>
          <Play /> Start now
        </ActionButton>
      )}
      {can.complete && (
        <Button size="sm" onClick={() => setSheet("done")}>
          <Check /> Mark done
        </Button>
      )}
      {can.reopen && (
        <Button size="sm" variant="secondary" onClick={() => setSheet("reopen")}>
          <RotateCcw /> Reopen
        </Button>
      )}
      {hasMenu && (
        <Menu>
          <MenuTrigger asChild>
            <Button size="icon-sm" variant="secondary" aria-label="More milestone actions">
              <MoreHorizontal />
            </Button>
          </MenuTrigger>
          <MenuContent>
            {can.reschedule && (
              <MenuItem onSelect={() => setSheet("date")}>
                <CalendarClock /> {values.dueOn ? "Move due date" : "Set due date"}
              </MenuItem>
            )}
            {can.risk && (
              <MenuItem onSelect={() => setSheet("risk")}>
                {atRisk ? <ShieldCheck /> : <AlertTriangle />} {atRisk ? "Back on track" : "Flag at risk"}
              </MenuItem>
            )}
            {can.edit && (
              <MenuItem onSelect={() => setSheet("edit")}>
                <Pencil /> Edit details
              </MenuItem>
            )}
            {(can.cancel || can.remove) && <MenuSeparator />}
            {can.cancel && (
              <MenuItem destructive onSelect={() => setSheet("cancel")}>
                <CircleSlash /> Cancel milestone
              </MenuItem>
            )}
            {can.remove && (
              <MenuItem destructive onSelect={() => setSheet("delete")}>
                <Trash2 /> Delete
              </MenuItem>
            )}
          </MenuContent>
        </Menu>
      )}

      <FormSheet open={sheet === "edit"} onOpenChange={close} title="Edit milestone" action={actions.update} submitLabel="Save">
        <Fields owners={owners} m={values} />
      </FormSheet>

      <FormSheet
        open={sheet === "date"}
        onOpenChange={close}
        title={values.dueOn ? "Move the due date" : "Set the due date"}
        description={values.dueOn ? `Now due ${shortDate(values.dueOn)}. The team is told the new date and your reason, and the move stays in the history.` : undefined}
        action={actions.reschedule}
        submitLabel={values.dueOn ? "Move date" : "Set date"}
      >
        <F name="dueOn" label="New due date">
          <Input id="dueOn" name="dueOn" type="date" required defaultValue={values.dueOn ?? ""} min={values.startOn ?? undefined} />
        </F>
        {values.dueOn && (
          <F name="reason" label="Why it moves">
            <Textarea id="reason" name="reason" rows={3} required placeholder="e.g. The client asked for an extra screen" />
          </F>
        )}
      </FormSheet>

      <FormSheet
        open={sheet === "risk"}
        onOpenChange={close}
        title={atRisk ? "Back on track?" : "Flag at risk"}
        description={atRisk ? `Flagged: ${riskNote ?? ""}` : "Tell the leads early. The team and the project channel are told, and the milestone shows a warning until it's cleared."}
        action={(fd) => actions.risk(!atRisk, fd)}
        submitLabel={atRisk ? "Mark back on track" : "Flag at risk"}
      >
        <F name="note" label={atRisk ? "What changed" : "What puts it at risk"} optional={atRisk}>
          <Textarea id="note" name="note" rows={3} required={!atRisk} />
        </F>
      </FormSheet>

      <FormSheet
        open={sheet === "done"}
        onOpenChange={close}
        title="Mark this milestone done?"
        description={
          blocked
            ? undefined
            : `The team and the project channel are told. It's locked afterwards; reopening needs a reason.`
        }
        action={actions.complete}
        submitLabel="Mark done"
        onSuccess={(d) => d.moved && toast(`${d.moved} open ticket${d.moved === 1 ? "" : "s"} moved on`)}
      >
        {blocked ? (
          <p className="flex items-start gap-2 rounded-[10px] bg-warning-soft px-3 py-2.5 text-subhead text-fg">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[#b26f00] dark:text-warning" aria-hidden />
            <span>
              {checksLeft > 0 && `${checksLeft} “done when” item${checksLeft === 1 ? " isn't" : "s aren't"} ticked. `}
              {reqsLeft > 0 && `${reqsLeft} linked requirement${reqsLeft === 1 ? " isn't" : "s aren't"} done. `}
              Finish or remove {checksLeft + reqsLeft === 1 ? "it" : "them"} first.
            </span>
          </p>
        ) : null}
        <MoveField open={open} targets={targets} />
        <F name="note" label="What was delivered" optional>
          <Textarea id="note" name="note" rows={3} placeholder="e.g. Screens signed off on the call; minutes in the project channel" />
        </F>
      </FormSheet>

      <FormSheet open={sheet === "cancel"} onOpenChange={close} title="Cancel this milestone?" description="It stays in the history, marked cancelled. The team is told your reason." action={actions.cancel} submitLabel="Cancel milestone" danger>
        <MoveField open={open} targets={targets} />
        <F name="note" label="Why">
          <Textarea id="note" name="note" rows={3} required />
        </F>
      </FormSheet>

      <FormSheet open={sheet === "reopen"} onOpenChange={close} title="Reopen this milestone?" description="The team is told it's open again and why." action={actions.reopen} submitLabel="Reopen">
        <F name="reason" label="Why it reopens">
          <Textarea id="reason" name="reason" rows={3} required placeholder="e.g. The client found a problem in the delivered build" />
        </F>
      </FormSheet>

      <Dialog
        open={sheet === "delete"}
        onOpenChange={close}
        title="Delete this milestone?"
        description="It has no work attached, so it's removed for good. The project's activity keeps a note."
        footer={
          <>
            <Button variant="secondary" onClick={() => setSheet(null)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              pending={pending}
              onClick={() =>
                start(async () => {
                  const res = await actions.remove();
                  if (res.ok) {
                    toast.success("Milestone deleted");
                    router.push(projectHref);
                  } else toast.error(res.error);
                  setSheet(null);
                })
              }
            >
              Delete
            </Button>
          </>
        }
      />
    </>
  );
}

// ── Done-when checklist ────────────────────────────────────────────────────

type Check = { id: string; title: string; done: boolean; doneBy: string | null };

export function Checklist({
  items,
  canTick,
  canAdd,
  canRemove,
  actions,
}: {
  items: Check[];
  canTick: boolean;
  canAdd: boolean;
  canRemove: boolean;
  actions: { add: FormAction<null>; toggle: (id: string, done: boolean) => Promise<ActionResult<null>>; remove: (id: string) => Promise<ActionResult<null>> };
}) {
  const router = useRouter();
  const [, start] = useTransition();
  const [list, setList] = useOptimistic(items);
  const [draft, setDraft] = useState("");
  const [adding, startAdd] = useTransition();
  const done = list.filter((c) => c.done).length;
  return (
    <section>
      <div className="flex items-end justify-between gap-3 px-4 pb-2">
        <div>
          <h2 className="text-headline font-semibold">Done when</h2>
          <p className="mt-0.5 text-subhead text-fg-2">{list.length ? `${done} of ${list.length} ticked` : "What has to be true before this milestone counts as done."}</p>
        </div>
      </div>
      <div className="inset-rows overflow-hidden rounded-group border border-separator bg-surface">
        {list.map((c) => (
          <div key={c.id} className="group flex items-start gap-3 px-4 py-3">
            <Checkbox
              checked={c.done}
              disabled={!canTick}
              className="mt-0.5"
              aria-label={!canTick ? `${c.title}: ${c.done ? "ticked" : "not ticked"}` : c.done ? `Untick “${c.title}”` : `Tick “${c.title}”`}
              onCheckedChange={(v) =>
                start(async () => {
                  setList(list.map((x) => (x.id === c.id ? { ...x, done: v === true } : x)));
                  const res = await actions.toggle(c.id, v === true);
                  if (!res.ok) toast.error(res.error);
                  router.refresh();
                })
              }
            />
            <span className="min-w-0 flex-1">
              <span className={cn("block text-body", c.done && "text-fg-2 line-through decoration-fg-3")}>{c.title}</span>
              {c.done && c.doneBy && <span className="block text-footnote text-fg-3">Ticked by {c.doneBy}</span>}
            </span>
            {canRemove && (
              <Button
                size="icon-sm"
                variant="ghost"
                className="opacity-0 focus:opacity-100 group-hover:opacity-100"
                aria-label={`Remove “${c.title}”`}
                onClick={() =>
                  start(async () => {
                    setList(list.filter((x) => x.id !== c.id));
                    const res = await actions.remove(c.id);
                    if (!res.ok) toast.error(res.error);
                    router.refresh();
                  })
                }
              >
                <X />
              </Button>
            )}
          </div>
        ))}
        {canAdd && (
          <form
            className="flex items-center gap-2 px-4 py-2"
            onSubmit={(e) => {
              e.preventDefault();
              const title = draft.trim();
              if (!title) return;
              const fd = new FormData();
              fd.set("title", title);
              startAdd(async () => {
                const res = await actions.add(fd);
                if (res.ok) {
                  setDraft("");
                  router.refresh();
                } else toast.error(res.error);
              });
            }}
          >
            <Plus className="size-4 shrink-0 text-fg-3" aria-hidden />
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Add an item"
              aria-label="New “done when” item"
              maxLength={300}
              className="h-9 min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-fg-3"
            />
            {draft.trim() && (
              <Button type="submit" size="sm" variant="plain" pending={adding}>
                Add
              </Button>
            )}
          </form>
        )}
        {!canAdd && list.length === 0 && <p className="px-4 py-4 text-body text-fg-2">No checklist.</p>}
      </div>
    </section>
  );
}

// ── Scope ──────────────────────────────────────────────────────────────────

type ScopeTicket = { id: string; number: number; title: string; milestone: string | null };

export function AddTicketsButton({ tickets, projectCode, action }: { tickets: ScopeTicket[]; projectCode: string; action: FormAction<number> }) {
  const [q, setQ] = useState("");
  const shown = tickets.filter((t) => !q || t.title.toLowerCase().includes(q.toLowerCase()) || String(t.number) === q.replace(/\D/g, ""));
  return (
    <FormSheet
      title="Add tickets"
      description="Open tickets of this project. A ticket counts towards one milestone; adding it here moves it from its current one."
      trigger={
        <Button size="sm" variant="plain">
          <Plus /> Add tickets
        </Button>
      }
      action={action}
      submitLabel="Add to milestone"
      onSuccess={(n) => n === 0 && toast("Nothing to add: those tickets are already here or closed.")}
    >
      {tickets.length === 0 ? (
        <p className="text-body text-fg-2">Every open ticket of this project is already in this milestone. Open new tickets from the project&apos;s Tickets tab.</p>
      ) : (
        <>
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tickets" aria-label="Search tickets" />
          <div className="inset-rows max-h-[55vh] overflow-y-auto rounded-group border border-separator">
            {shown.map((t) => (
              <label key={t.id} className="flex cursor-pointer items-start gap-3 px-4 py-2.5 hover:bg-hover">
                <input type="checkbox" name="ticketId" value={t.id} className="mt-1 size-4 accent-[var(--accent)]" />
                <span className="min-w-0 flex-1">
                  <span className="block text-body">{t.title}</span>
                  <span className="block text-subhead text-fg-2">
                    <span className="num">
                      {projectCode}-{t.number}
                    </span>
                    {t.milestone ? ` · now in “${t.milestone}”` : ""}
                  </span>
                </span>
              </label>
            ))}
            {shown.length === 0 && <p className="px-4 py-3 text-subhead text-fg-2">No ticket matches.</p>}
          </div>
        </>
      )}
    </FormSheet>
  );
}

/** Picks which milestone a ticket counts towards (ticket page). */
export function TicketMilestonePicker({
  value,
  options,
  disabled,
  action,
}: {
  value: string | null;
  options: { id: string; title: string; dueOn: string | null }[];
  disabled?: boolean;
  action: (milestoneId: string | null) => Promise<ActionResult<null>>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [current, setCurrent] = useState(value ?? "");
  return (
    <Select
      aria-label="Milestone"
      value={current}
      disabled={disabled || pending}
      className="h-9 max-w-64"
      onChange={(e) => {
        const next = e.target.value;
        const prev = current;
        setCurrent(next);
        start(async () => {
          const res = await action(next || null);
          if (res.ok) {
            if (res.message) toast.success(res.message);
            router.refresh();
          } else {
            setCurrent(prev);
            toast.error(res.error);
          }
        });
      }}
    >
      <option value="">No milestone</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.title}
          {o.dueOn ? ` (due ${shortDate(o.dueOn)})` : ""}
        </option>
      ))}
    </Select>
  );
}

/** Requirements linked to a milestone, with link / unlink for project leads. */
export function RequirementScope({
  linked,
  available,
  canEdit,
  action,
}: {
  linked: { id: string; title: string; done: boolean }[];
  available: { id: string; title: string; other: string | null }[];
  canEdit: boolean;
  action: (requirementId: string, link: boolean) => Promise<ActionResult<null>>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (id: string, link: boolean) =>
    start(async () => {
      const res = await action(id, link);
      if (res.ok) router.refresh();
      else toast.error(res.error);
    });
  return (
    <section>
      <div className="flex items-end justify-between gap-3 px-4 pb-2">
        <div>
          <h2 className="text-headline font-semibold">Requirements</h2>
          <p className="mt-0.5 text-subhead text-fg-2">What the client asked for that this milestone delivers.</p>
        </div>
      </div>
      <div className="inset-rows overflow-hidden rounded-group border border-separator bg-surface">
        {linked.map((r) => (
          <div key={r.id} className="group flex items-center gap-3 px-4 py-2.5">
            <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full", r.done ? "bg-success text-white" : "border border-fg-3")} aria-label={r.done ? "Done" : "Not done"}>
              {r.done && <Check className="size-3.5" />}
            </span>
            <span className={cn("min-w-0 flex-1 text-body", r.done && "text-fg-2")}>{r.title}</span>
            {canEdit && (
              <Button size="icon-sm" variant="ghost" className="opacity-0 focus:opacity-100 group-hover:opacity-100" aria-label={`Unlink “${r.title}”`} disabled={pending} onClick={() => run(r.id, false)}>
                <X />
              </Button>
            )}
          </div>
        ))}
        {canEdit && available.length > 0 && (
          <div className="flex items-center gap-2 px-4 py-2">
            <Plus className="size-4 shrink-0 text-fg-3" aria-hidden />
            <Select
              aria-label="Link a requirement"
              value=""
              disabled={pending}
              className="h-9 border-0 bg-transparent px-0 shadow-none"
              onChange={(e) => e.target.value && run(e.target.value, true)}
            >
              <option value="">Link a requirement…</option>
              {available.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                  {r.other ? ` (now in “${r.other}”)` : ""}
                </option>
              ))}
            </Select>
          </div>
        )}
        {linked.length === 0 && !(canEdit && available.length > 0) && <p className="px-4 py-4 text-body text-fg-2">No requirements linked.</p>}
      </div>
    </section>
  );
}
