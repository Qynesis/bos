"use client";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  defaultDropAnimation,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { toast } from "sonner";
import { Flag, Loader2, Plus, X } from "lucide-react";
import type { ActionResult } from "@/platform/action";
import { AvatarStack } from "@/platform/ui/avatar";
import { Button } from "@/platform/ui/button";
import { Select } from "@/platform/ui/input";
import { cn } from "@/platform/ui/cn";
import { daysUntil } from "@/platform/lib/dates";
import {
  BOARD_COLUMNS,
  boardColumnHint,
  boardColumnLabel,
  boardMove,
  ticketKindLabel,
  ticketPriorityLabel,
  type BoardColumn,
  type BoardOp,
  type TicketKind,
  type TicketStatus,
} from "../ticket-schema";
import type { BoardCard } from "../tickets-queries";

export type QuickAddProject = { id: string; code: string; name: string; approve: boolean };

type MoveAction = (id: string, to: BoardColumn) => Promise<ActionResult<{ op: BoardOp; message: string }>>;
type QuickAddAction = (form: FormData) => Promise<ActionResult<{ id: string; status: TicketStatus; note: string | null }>>;

const columnDot: Record<BoardColumn, string> = {
  OPEN: "bg-warning",
  APPROVED: "bg-fg-3",
  IN_PROGRESS: "bg-accent",
  IN_REVIEW: "bg-purple",
  DONE: "bg-success",
};
const priorityDot: Record<number, string> = { 1: "bg-danger", 2: "bg-accent", 3: "bg-fg-3" };

/** Set when a drag ends, so the click that may follow the drop doesn't open the ticket. */
let lastDragEnd = 0;

/**
 * Project board: tickets in status columns. Dropping a card on another column runs the matching use case on the
 * server (approve, start, review, done, reopen); moves the rules don't allow snap back with the reason.
 */
export function TicketBoard({
  cards,
  doneTotal,
  doneHref,
  showProject,
  quickAdd,
  moveAction,
  quickAddAction,
}: {
  cards: BoardCard[];
  doneTotal: number;
  /** Where the full list of finished tickets lives (the table view). */
  doneHref: string;
  showProject: boolean;
  /** Projects the viewer can add tickets to from the board; null hides quick add. */
  quickAdd: { projects: QuickAddProject[]; fixedProjectId?: string; kind?: TicketKind } | null;
  moveAction: MoveAction;
  quickAddAction: QuickAddAction;
}) {
  const router = useRouter();
  const dndId = useId(); // stable ids for dnd-kit's aria attributes (server and client must match)
  // Optimistic column per card until the refreshed server data arrives.
  const [moved, setMoved] = useState<Record<string, TicketStatus>>({});
  const [pending, setPending] = useState<Record<string, true>>({});
  const [prevCards, setPrevCards] = useState(cards);
  if (prevCards !== cards) {
    setPrevCards(cards);
    setMoved({});
  }
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<BoardColumn | null>(null);

  const statusOf = (c: BoardCard) => moved[c.id] ?? c.status;
  const active = activeId ? cards.find((c) => c.id === activeId) : undefined;
  const targets = active ? Object.fromEntries(BOARD_COLUMNS.map((col) => [col, boardMove(statusOf(active), col, active.can)])) : null;
  const willMove = Boolean(overCol && targets?.[overCol] && "op" in targets[overCol]!);

  // Keep the board current while it's open (other people move cards too).
  const busy = activeId !== null || Object.keys(pending).length > 0;
  useEffect(() => {
    if (busy) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 60_000);
    return () => clearInterval(t);
  }, [busy, router]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] }, coordinateGetter: columnKeys }),
  );

  async function onDragEnd({ active: a, over }: DragEndEvent) {
    setActiveId(null);
    setOverCol(null);
    lastDragEnd = Date.now();
    const card = cards.find((c) => c.id === a.id);
    if (!card || !over) return;
    const to = over.id as BoardColumn;
    const move = boardMove(statusOf(card), to, card.can);
    if (!move) return;
    if ("error" in move) {
      toast.error(move.error);
      return;
    }
    const before = moved[card.id];
    setMoved((m) => ({ ...m, [card.id]: to }));
    setPending((p) => ({ ...p, [card.id]: true }));
    const res = await moveAction(card.id, to).catch(() => ({ ok: false as const, error: "Couldn't reach BOS. Check your connection and try again." }));
    setPending(({ [card.id]: _, ...rest }) => rest);
    if (!res.ok) {
      setMoved(({ [card.id]: _, ...rest }) => (before ? { ...rest, [card.id]: before } : rest));
      toast.error(res.error);
    } else toast.success(res.data.message);
    router.refresh();
  }

  const titleOf = (id: string | number) => cards.find((c) => c.id === id)?.title ?? "ticket";
  const announcements: Announcements = {
    onDragStart: ({ active: a }) => `Picked up ${titleOf(a.id)}. Use the left and right arrow keys to choose a column, then press space to drop it, or escape to cancel.`,
    onDragOver: ({ over }) => (over ? `Over ${boardColumnLabel[over.id as BoardColumn]}.` : "Not over a column."),
    onDragEnd: ({ active: a, over }) => (over ? `Dropped ${titleOf(a.id)} on ${boardColumnLabel[over.id as BoardColumn]}.` : "Dropped. The ticket stays where it was."),
    onDragCancel: () => "Cancelled. The ticket stays where it was.",
  };

  const byColumn = Object.fromEntries(BOARD_COLUMNS.map((col) => [col, cards.filter((c) => statusOf(c) === col)])) as Record<BoardColumn, BoardCard[]>;

  return (
    <DndContext
      id={dndId}
      sensors={sensors}
      collisionDetection={collide}
      accessibility={{ announcements, screenReaderInstructions: { draggable: "To move a ticket, press space, choose a column with the arrow keys, then press space again. Press enter to open it." } }}
      onDragStart={({ active: a }) => setActiveId(String(a.id))}
      onDragOver={({ over }) => setOverCol((over?.id as BoardColumn) ?? null)}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setActiveId(null);
        setOverCol(null);
      }}
    >
      <div className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-3 scrollbar-thin xl:snap-none">
        {BOARD_COLUMNS.map((col) => {
          const t = targets?.[col];
          const state = !targets || t === null ? "idle" : t && "op" in t ? "allowed" : "blocked";
          const addProjects = quickAdd?.projects.filter((p) => col === "OPEN" || p.approve) ?? [];
          const list = byColumn[col];
          return (
            <Column key={col} col={col} count={col === "DONE" ? Math.max(doneTotal, list.length) : list.length} state={state}>
              {list.map((c) => (
                <DraggableCard key={c.id} card={c} status={statusOf(c)} pending={Boolean(pending[c.id])} showProject={showProject} />
              ))}
              {!list.length && <p className="px-2 py-6 text-center text-footnote text-fg-3">{boardColumnHint[col]}</p>}
              {col === "DONE" && doneTotal > list.length && (
                <Link href={doneHref} className="block rounded-control px-2 py-2 text-center text-footnote text-accent hover:bg-hover">
                  Latest {list.length} of {doneTotal}. See all finished tickets
                </Link>
              )}
              {col !== "DONE" && quickAdd && addProjects.length > 0 && (
                <QuickAdd
                  col={col}
                  projects={addProjects}
                  fixedProjectId={quickAdd.fixedProjectId}
                  kind={quickAdd.kind}
                  action={quickAddAction}
                  onAdded={() => router.refresh()}
                />
              )}
            </Column>
          );
        })}
      </div>
      <DragOverlay dropAnimation={willMove ? null : defaultDropAnimation}>
        {active ? (
          <div className={cn(cardClass, "rotate-1 cursor-grabbing shadow-float")}>
            <CardBody card={active} status={statusOf(active)} showProject={showProject} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

/** Pointer position first; the keyboard (no pointer) falls back to overlap. */
const collide: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : rectIntersection(args);
};

/** Left/right arrows jump a dragged card to the next column. */
const columnKeys: KeyboardCoordinateGetter = (event, { context: { active, collisionRect, droppableRects, over } }) => {
  const dir = event.code === "ArrowRight" ? 1 : event.code === "ArrowLeft" ? -1 : 0;
  if (!dir || !collisionRect) return undefined;
  event.preventDefault();
  const from = (over?.id ?? active?.data.current?.status) as BoardColumn | undefined;
  const i = from ? BOARD_COLUMNS.indexOf(from) : 0;
  const next = BOARD_COLUMNS[Math.min(BOARD_COLUMNS.length - 1, Math.max(0, i + dir))];
  const rect = droppableRects.get(next);
  if (!rect) return undefined;
  return { x: rect.left + (rect.width - collisionRect.width) / 2, y: Math.max(collisionRect.top, rect.top + 48) };
};

function Column({ col, count, state, children }: { col: BoardColumn; count: number; state: "idle" | "allowed" | "blocked"; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: col });
  return (
    <section
      ref={setNodeRef}
      aria-label={boardColumnLabel[col]}
      className={cn(
        "flex w-[82vw] max-w-80 shrink-0 snap-start flex-col rounded-group border border-transparent bg-press/60 transition-[background-color,border-color,opacity] duration-150 sm:w-72 xl:w-auto xl:max-w-none xl:min-w-0 xl:flex-1",
        state === "allowed" && "border-dashed border-accent/50",
        state === "allowed" && isOver && "border-solid border-accent bg-accent-soft",
        state === "blocked" && "opacity-55",
      )}
    >
      <header className="flex items-center gap-2 px-3 pb-2 pt-3" title={boardColumnHint[col]}>
        <span className={cn("size-2.5 rounded-full", columnDot[col])} aria-hidden />
        <h3 className="text-subhead font-semibold text-fg">{boardColumnLabel[col]}</h3>
        <span className="num text-subhead text-fg-3">{count}</span>
      </header>
      <div className="flex min-h-28 flex-1 flex-col gap-2 px-2 pb-2">{children}</div>
    </section>
  );
}

const cardClass = "relative block rounded-control border border-separator bg-surface p-3 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] outline-none";

function DraggableCard({ card, status, pending, showProject }: { card: BoardCard; status: TicketStatus; pending: boolean; showProject: boolean }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: card.id, data: { status }, disabled: pending });
  return (
    <Link
      ref={setNodeRef}
      href={`/manage/tickets/${card.id}`}
      prefetch={false}
      draggable={false}
      {...listeners}
      aria-describedby={attributes["aria-describedby"]}
      aria-roledescription="ticket card"
      onClickCapture={(e) => {
        if (Date.now() - lastDragEnd < 250) e.preventDefault();
      }}
      className={cn(
        cardClass,
        "cursor-grab touch-manipulation transition-[box-shadow,opacity] duration-150 hover:shadow-[0_2px_8px_rgba(0,0,0,0.08)] focus-visible:ring-2 focus-visible:ring-accent",
        isDragging && "opacity-35",
        pending && "pointer-events-none opacity-70",
      )}
    >
      <CardBody card={card} status={status} showProject={showProject} pending={pending} />
    </Link>
  );
}

function CardBody({ card, status, showProject, pending }: { card: BoardCard; status: TicketStatus; showProject: boolean; pending?: boolean }) {
  const done = status === "DONE";
  return (
    <>
      {showProject && <span className="mb-1 block truncate text-footnote text-fg-3">{card.project.name}</span>}
      <span className="flex items-start gap-2">
        <span className={cn("mt-[7px] size-2 shrink-0 rounded-full", priorityDot[card.priority] ?? "bg-fg-3")} title={`${ticketPriorityLabel[card.priority] ?? "Normal"} priority`} />
        <span className="sr-only">{ticketPriorityLabel[card.priority] ?? "Normal"} priority.</span>
        <span className={cn("line-clamp-3 flex-1 text-body font-medium leading-snug text-fg", done && "text-fg-2")}>{card.title}</span>
        {pending && <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-fg-3" aria-label="Saving" />}
      </span>
      {card.milestone && (
        <span className="mt-1.5 flex min-w-0 items-center gap-1 text-footnote text-fg-2" title={`Milestone: ${card.milestone.title}`}>
          <Flag className="size-3 shrink-0 text-fg-3" aria-label="Milestone" />
          <span className="truncate">{card.milestone.title}</span>
        </span>
      )}
      <span className="mt-2.5 flex items-center gap-2 text-footnote text-fg-2">
        <span className="num whitespace-nowrap">{card.ref}</span>
        <span className="truncate text-fg-3">{ticketKindLabel[card.kind]}</span>
        <span className="ml-auto flex shrink-0 items-center gap-2">
          {card.dueOn && <DueChip date={card.dueOn} done={done} />}
          {card.assignees.length > 0 && <AvatarStack names={card.assignees} size={20} max={3} />}
        </span>
      </span>
    </>
  );
}

const dueFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function DueChip({ date, done }: { date: string; done: boolean }) {
  const d = daysUntil(date) ?? 0;
  const tone = done ? "text-fg-3" : d < 0 ? "bg-danger-soft text-danger" : d <= 2 ? "bg-warning-soft text-[#b26f00] dark:text-warning" : "text-fg-2";
  const label = done ? "" : d < 0 ? `, ${-d} days late` : d === 0 ? ", due today" : "";
  return (
    <span className={cn("num whitespace-nowrap rounded-full px-1.5 py-0.5", tone)} title={`Due ${dueFmt.format(new Date(`${date}T00:00:00Z`))}${label}`}>
      {dueFmt.format(new Date(`${date}T00:00:00Z`))}
      <span className="sr-only">{label}</span>
    </span>
  );
}

function QuickAdd({
  col,
  projects,
  fixedProjectId,
  kind,
  action,
  onAdded,
}: {
  col: BoardColumn;
  projects: QuickAddProject[];
  fixedProjectId?: string;
  kind?: TicketKind;
  action: QuickAddAction;
  onAdded: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projectId, setProjectId] = useState(fixedProjectId ?? (projects.length === 1 ? projects[0].id : ""));
  const input = useRef<HTMLInputElement>(null);

  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-0.5 flex h-9 items-center gap-1.5 rounded-control px-2 text-subhead text-fg-2 transition-colors hover:bg-hover hover:text-fg"
      >
        <Plus className="size-4" /> Add ticket
      </button>
    );

  async function submit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (!String(form.get("title") ?? "").trim()) return;
    setBusy(true);
    setError(null);
    const res = await action(form).catch(() => ({ ok: false as const, error: "Couldn't reach BOS. Check your connection and try again.", fields: undefined }));
    setBusy(false);
    if (!res.ok) {
      setError(res.fields?.projectId ?? res.fields?.title ?? res.error);
      return;
    }
    toast.success(res.data.note ?? res.message ?? "Ticket added");
    if (input.current) input.current.value = "";
    input.current?.focus();
    onAdded();
  }

  return (
    <form onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && setOpen(false)} className={cn(cardClass, "space-y-2 p-2")}>
      <input type="hidden" name="status" value={col} />
      <input type="hidden" name="kind" value={kind ?? "TASK"} />
      {fixedProjectId ? (
        <input type="hidden" name="projectId" value={fixedProjectId} />
      ) : (
        <Select name="projectId" aria-label="Project" value={projectId} onChange={(e) => setProjectId(e.target.value)} required className="h-9 text-subhead">
          <option value="" disabled>
            Choose a project
          </option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code} · {p.name}
            </option>
          ))}
        </Select>
      )}
      <input
        ref={input}
        name="title"
        autoFocus
        required
        maxLength={200}
        autoComplete="off"
        placeholder="Title, then press Enter"
        aria-label="Ticket title"
        aria-invalid={error ? true : undefined}
        className="h-9 w-full rounded-control bg-transparent px-1 text-body text-fg outline-none placeholder:text-fg-3"
      />
      {error && <p className="px-1 text-footnote text-danger">{error}</p>}
      {col !== "OPEN" && <p className="px-1 text-footnote text-fg-3">You approve it as you add it, so you&apos;re responsible for it.</p>}
      <div className="flex items-center justify-end gap-1">
        <Button type="button" size="icon-sm" variant="ghost" onClick={() => setOpen(false)} aria-label="Cancel">
          <X />
        </Button>
        <Button type="submit" size="sm" pending={busy}>
          Add
        </Button>
      </div>
    </form>
  );
}
