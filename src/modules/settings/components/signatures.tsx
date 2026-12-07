"use client";
import { useState } from "react";
import { ImageUp, MoreHorizontal, Pencil, Plus, Power, Trash2 } from "lucide-react";
import type { ActionResult } from "@/platform/action";
import { Button } from "@/platform/ui/button";
import { Input, Select } from "@/platform/ui/input";
import { Badge } from "@/platform/ui/badge";
import { F, FormSheet, type FormAction } from "@/platform/ui/form";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/platform/ui/controls";
import { ImageUploadSheet } from "@/platform/ui/image-upload";
import { useRunAction } from "./use-run";

const SIG_HELP = "Sign on plain white paper with a dark pen and take a sharp photo, or sign on a tablet. The white background is removed so the signature sits on the line.";

export function AddSignatoryButton({ people, action }: { people: { id: string; name: string; code: string; title: string }[]; action: FormAction<{ id: string }> }) {
  const [who, setWho] = useState("");
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  return (
    <FormSheet
      title="Add a signatory"
      description="Someone who signs quotations, invoices and receipts for the company. Add their signature image next."
      submitLabel="Add signatory"
      action={action}
      onSuccess={() => {
        setWho("");
        setName("");
        setTitle("");
      }}
      trigger={
        <Button size="sm" disabled={people.length === 0} title={people.length ? undefined : "Everyone on staff can already sign"}>
          <Plus /> Add signatory
        </Button>
      }
    >
      <F name="employeeId" label="Person" htmlFor="sg-who">
        <Select
          id="sg-who"
          name="employeeId"
          required
          value={who}
          onChange={(e) => {
            const p = people.find((x) => x.id === e.target.value);
            setWho(e.target.value);
            if (p) {
              setName(p.name);
              setTitle(p.title);
            }
          }}
        >
          <option value="">Choose a person…</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {p.code}
            </option>
          ))}
        </Select>
      </F>
      <F name="displayName" label="Name as printed" htmlFor="sg-name">
        <Input id="sg-name" name="displayName" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      </F>
      <F name="title" label="Title" htmlFor="sg-title" hint="Printed under the name, e.g. Chief Executive Officer.">
        <Input id="sg-title" name="title" required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      </F>
    </FormSheet>
  );
}

export function SignatoryCard({
  s,
  updateAction,
  imageAction,
  removeImageAction,
  activeAction,
}: {
  s: { id: string; displayName: string; title: string; active: boolean; employee: { name: string; code: string; exited: boolean }; image: { id: string; width: number | null; height: number | null } | null };
  updateAction: FormAction<void>;
  imageAction: FormAction<void>;
  removeImageAction: () => Promise<ActionResult<void>>;
  activeAction: (active: boolean) => Promise<ActionResult<void>>;
}) {
  const [sheet, setSheet] = useState<"edit" | "image" | null>(null);
  const run = useRunAction();
  return (
    <li className={s.active ? undefined : "opacity-60"}>
      <div className="flex h-full flex-col overflow-hidden rounded-group border border-separator bg-surface">
        {/* Same proportions as the printed slot: image on the line, name and title under it. */}
        <div className="flex flex-1 flex-col justify-end bg-white px-6 pt-5 pb-4 text-[#000]">
          <div className="flex h-20 items-end">
            {s.image ? (
              <img src={`/api/assets/${s.image.id}`} alt={`${s.displayName}'s signature`} className="max-h-full max-w-[70%] object-contain" />
            ) : (
              <button type="button" onClick={() => setSheet("image")} className="mb-2 text-subhead font-semibold text-[#1d9bf0] hover:underline">
                Add signature image
              </button>
            )}
          </div>
          <div className="w-[70%] border-t border-black pt-1 text-[11px] leading-tight">
            <p className="font-bold">{s.displayName}</p>
            <p>{s.title}</p>
          </div>
        </div>
        <div className="flex items-start gap-2 border-t border-separator px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-body font-semibold">{s.employee.name}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-footnote text-fg-2">
              {s.employee.code}
              {s.active ? s.image ? <Badge tone="success">Can sign</Badge> : <Badge tone="warning">No image yet</Badge> : <Badge>Turned off</Badge>}
              {s.employee.exited && <Badge tone="danger">Left</Badge>}
            </p>
          </div>
          <Menu>
            <MenuTrigger asChild>
              <Button size="icon-sm" variant="ghost" aria-label={`Actions for ${s.displayName}`}>
                <MoreHorizontal />
              </Button>
            </MenuTrigger>
            <MenuContent>
              <MenuItem onSelect={() => setSheet("image")}>
                <ImageUp /> {s.image ? "Replace signature image" : "Add signature image"}
              </MenuItem>
              <MenuItem onSelect={() => setSheet("edit")}>
                <Pencil /> Edit name and title
              </MenuItem>
              <MenuSeparator />
              {s.image && (
                <MenuItem destructive onSelect={() => run(removeImageAction)}>
                  <Trash2 /> Remove image
                </MenuItem>
              )}
              <MenuItem destructive={s.active} onSelect={() => run(() => activeAction(!s.active))}>
                <Power /> {s.active ? "Turn off signing" : "Turn on signing"}
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>
      </div>
      <FormSheet title="Edit signatory" open={sheet === "edit"} onOpenChange={(o) => setSheet(o ? "edit" : null)} submitLabel="Save" action={updateAction}>
        <F name="displayName" label="Name as printed" htmlFor={`sn-${s.id}`}>
          <Input id={`sn-${s.id}`} name="displayName" required maxLength={120} defaultValue={s.displayName} />
        </F>
        <F name="title" label="Title" htmlFor={`st-${s.id}`}>
          <Input id={`st-${s.id}`} name="title" required maxLength={120} defaultValue={s.title} />
        </F>
      </FormSheet>
      <ImageUploadSheet
        mode="signature"
        open={sheet === "image"}
        onOpenChange={(o) => setSheet(o ? "image" : null)}
        title={`${s.displayName}'s signature`}
        description={SIG_HELP}
        submitLabel="Save signature"
        action={imageAction}
      />
    </li>
  );
}

export { SIG_HELP };
