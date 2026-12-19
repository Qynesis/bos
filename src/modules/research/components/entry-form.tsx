"use client";
import { useRef, useState } from "react";
import { Ellipsis, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import type { ActionResult } from "@/platform/action";
import { Button } from "@/platform/ui/button";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/platform/ui/controls";
import { ConfirmAction, F, FormSheet, type FormAction } from "@/platform/ui/form";
import { Input, Textarea } from "@/platform/ui/input";
import { Segmented } from "@/platform/ui/segmented";
import { cn } from "@/platform/ui/cn";
import { defaultPoints, ENTRY_KINDS, ENTRY_SIZES, entryKindLabel, LINK_KINDS, type EntryKind } from "../schema";
import { FilesField, type StoredFileRef } from "./files-field";
import { KindIcon } from "./kind-icon";
import { Formulas } from "./rich-text";

export type EntryValues = { kind: EntryKind; title: string; body: string | null; formulas: string | null; url: string | null; points: number; files: StoredFileRef[] };

const titleHint: Record<EntryKind, string> = {
  DOCUMENT: "e.g. Competitor price comparison",
  PICTURE: "e.g. Screens of the checkout flow",
  VIDEO: "e.g. Demo of the voice prototype",
  YOUTUBE: "e.g. How voice ordering works at drive-throughs",
  REEL: "e.g. Reel that explains the idea in 30 seconds",
  DRIVE: "e.g. Raw survey results",
  LINK: "e.g. Pricing page of a competitor",
  REMARK: "e.g. Why shops won't pay per order",
  MATH: "e.g. Break-even point for 50 shops",
};
const urlHint: Partial<Record<EntryKind, string>> = {
  YOUTUBE: "https://www.youtube.com/watch?v=…",
  REEL: "https://www.instagram.com/reel/…",
  DRIVE: "https://drive.google.com/drive/folders/…",
  LINK: "https://…",
};
const bodyLabel: Record<EntryKind, string> = {
  DOCUMENT: "What it says",
  PICTURE: "Remarks",
  VIDEO: "Remarks",
  YOUTUBE: "Why it matters",
  REEL: "Why it matters",
  DRIVE: "What's in it",
  LINK: "Why it matters",
  REMARK: "Remark",
  MATH: "What it means",
};

function Fields({ projectId, v, onBusy }: { projectId: string; v: Partial<EntryValues> & { kind: EntryKind }; onBusy: (b: boolean) => void }) {
  const [kind, setKind] = useState<EntryKind>(v.kind);
  const [title, setTitle] = useState(v.title ?? "");
  const [formulas, setFormulas] = useState(v.formulas ?? "");
  const [points, setPoints] = useState(v.points ?? defaultPoints[v.kind]);
  const only = kind === "PICTURE" ? "image" : kind === "VIDEO" ? "video" : undefined;
  const needsFile = kind === "DOCUMENT" || kind === "PICTURE" || kind === "VIDEO";
  const choose = (k: EntryKind) => {
    setKind(k);
    if (v.points === undefined) setPoints(defaultPoints[k]);
  };
  return (
    <>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="points" value={points} />
      <div role="radiogroup" aria-label="What are you adding?" className="grid grid-cols-3 gap-2">
        {ENTRY_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={k === kind}
            onClick={() => choose(k)}
            className={cn(
              "flex flex-col items-center gap-1 rounded-control border px-2 py-2.5 text-subhead font-medium transition-colors",
              k === kind ? "border-accent bg-accent-soft text-accent" : "border-separator text-fg-2 hover:bg-hover hover:text-fg",
            )}
          >
            <KindIcon kind={k} className="size-5" />
            {entryKindLabel[k]}
          </button>
        ))}
      </div>
      <F name="title" label="Title">
        <Input id="title" name="title" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} placeholder={titleHint[kind]} />
      </F>
      {LINK_KINDS.includes(kind) && (
        <F name="url" label="Link">
          <Input id="url" name="url" defaultValue={v.url ?? ""} required inputMode="url" placeholder={urlHint[kind]} />
        </F>
      )}
      {needsFile && <FilesField key={only ?? "any"} projectId={projectId} only={only} initial={v.files} required onBusy={onBusy} onFirstName={(n) => setTitle((t) => t || n)} />}
      {kind === "MATH" && (
        <F name="formulas" label="Calculation" optional hint="One formula per line. x^2 raises, x_1 lowers; write \alpha, sqrt( ), >= or * and they become symbols.">
          <Textarea id="formulas" name="formulas" rows={5} value={formulas} onChange={(e) => setFormulas(e.target.value)} className="font-mono text-subhead" placeholder={"profit = price * orders - cost\nbreak_even = fixed_cost / (price - unit_cost)"} />
        </F>
      )}
      {kind === "MATH" && formulas.trim() && (
        <div>
          <p className="mb-1.5 text-subhead font-medium text-fg-2">How it will look</p>
          <Formulas text={formulas} />
        </div>
      )}
      <F name="body" label={bodyLabel[kind]} optional={kind !== "REMARK"} hint="Start a line with “- ” for a bullet, and put **two stars** around words to make them bold.">
        <Textarea id="body" name="body" rows={kind === "REMARK" ? 9 : 5} defaultValue={v.body ?? ""} required={kind === "REMARK"} />
      </F>
      {!needsFile && <FilesField key="any" projectId={projectId} initial={v.files} onBusy={onBusy} />}
      <div>
        <p className="mb-1.5 text-subhead font-medium text-fg-2">How much work was it?</p>
        <Segmented aria-label="How much work was it?" value={String(points)} onChange={(p) => setPoints(Number(p))} options={ENTRY_SIZES.map((s) => ({ value: String(s.points), label: s.label }))} className="flex w-full [&>*]:flex-1" />
        <p className="mt-1.5 text-footnote text-fg-2">{ENTRY_SIZES.find((s) => s.points === points)?.hint}. This counts towards your share of the contribution.</p>
      </div>
    </>
  );
}

/** Refuses to save while files are still on their way, so a post never goes out without them. */
function useUploadGuard<T>(action: FormAction<T>) {
  const busy = useRef(false);
  const guarded: FormAction<T> = async (fd) => (busy.current ? { ok: false, error: "Wait until the files have finished uploading." } : action(fd));
  return { guarded, onBusy: (b: boolean) => void (busy.current = b) };
}

/** "Add to the research": the kinds as buttons, each opening the form ready for it. */
export function AddEntryBar({ projectId, action }: { projectId: string; action: FormAction<{ id: string }> }) {
  const [kind, setKind] = useState<EntryKind | null>(null);
  const { guarded, onBusy } = useUploadGuard(action);
  return (
    <div className="rounded-group border border-separator bg-surface p-4">
      <h2 className="mb-3 text-headline font-semibold">Add to the research</h2>
      <div className="flex flex-wrap gap-2">
        {ENTRY_KINDS.map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)} className="inline-flex h-9 items-center gap-2 rounded-full border border-separator px-3.5 text-subhead font-medium text-fg transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent">
            <KindIcon kind={k} className="size-4 text-accent" />
            {entryKindLabel[k]}
          </button>
        ))}
      </div>
      <FormSheet
        title="Add to the research"
        size="lg"
        open={kind !== null}
        onOpenChange={(o) => {
          if (!o) setKind(null);
        }}
        action={guarded}
        submitLabel="Post"
      >
        {kind && <Fields projectId={projectId} v={{ kind }} onBusy={onBusy} />}
      </FormSheet>
    </div>
  );
}

/** Edit, size and remove, for whoever may. */
export function EntryMenu({
  projectId,
  values,
  can,
  updateAction,
  removeAction,
  sizeAction,
}: {
  projectId: string;
  values: EntryValues;
  can: { edit: boolean; remove: boolean; size: boolean };
  updateAction: FormAction<void>;
  removeAction: FormAction<void>;
  sizeAction: (points: number) => Promise<ActionResult<void>>;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const { guarded, onBusy } = useUploadGuard(updateAction);
  const removeTrigger = useRef<HTMLButtonElement>(null);
  if (!can.edit && !can.remove && !can.size) return null;
  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Options for ${values.title}`}>
            <Ellipsis />
          </Button>
        </MenuTrigger>
        <MenuContent>
          {can.edit && (
            <MenuItem onSelect={() => setEditing(true)}>
              <Pencil className="size-4" /> Edit
            </MenuItem>
          )}
          {can.size && (
            <>
              <MenuLabel>Count this work as</MenuLabel>
              {ENTRY_SIZES.map((s) => (
                <MenuItem
                  key={s.points}
                  disabled={s.points === values.points}
                  onSelect={async () => {
                    const res = await sizeAction(s.points);
                    if (res.ok) {
                      toast.success(res.message ?? "Changed");
                      router.refresh();
                    } else toast.error(res.error);
                  }}
                >
                  {s.label}
                  {s.points === values.points ? " (now)" : ""}
                </MenuItem>
              ))}
            </>
          )}
          {can.remove && (can.edit || can.size) && <MenuSeparator />}
          {can.remove && (
            <MenuItem destructive onSelect={() => setTimeout(() => removeTrigger.current?.click(), 0)}>
              <Trash2 className="size-4" /> Remove
            </MenuItem>
          )}
        </MenuContent>
      </Menu>
      <ConfirmAction
        trigger={<button ref={removeTrigger} type="button" className="hidden" tabIndex={-1} aria-hidden />}
        title={`Remove “${values.title}”?`}
        description="The post, its files and its discussion leave the research and the report, and no longer count as a contribution."
        confirmLabel="Remove"
        danger
        action={removeAction}
      />
      <FormSheet title="Edit post" size="lg" open={editing} onOpenChange={setEditing} action={guarded} submitLabel="Save changes">
        <Fields projectId={projectId} v={values} onBusy={onBusy} />
      </FormSheet>
    </>
  );
}
