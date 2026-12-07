"use client";
import { Archive, ArchiveRestore, Pencil, Plus } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Input, Select } from "@/platform/ui/input";
import { ActionButton, F, FormSheet, type FormAction } from "@/platform/ui/form";
import { Badge } from "@/platform/ui/badge";
import type { ActionResult } from "@/platform/action";

type Cat = { id: string; key: string; name: string; direction: "IN" | "OUT" | null; archived: boolean; entries: number; system: boolean };

export function NewCategoryButton({ action }: { action: FormAction<unknown> }) {
  return (
    <FormSheet
      title="New category"
      description="Categories group entries in reports. Pick income or expense; it can't be changed later."
      trigger={
        <Button size="sm">
          <Plus /> New category
        </Button>
      }
      action={action}
      submitLabel="Add category"
    >
      <F name="name" label="Name">
        <Input id="name" name="name" required maxLength={80} placeholder="Training and courses" />
      </F>
      <F name="direction" label="Type">
        <Select id="direction" name="direction" defaultValue="OUT">
          <option value="OUT">Expense (money out)</option>
          <option value="IN">Income (money in)</option>
        </Select>
      </F>
    </FormSheet>
  );
}

export function CategoryRow({ c, rename, archive }: { c: Cat; rename: FormAction<unknown>; archive: () => Promise<ActionResult<unknown>> }) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          {c.name}
          {c.archived && <Badge>Archived</Badge>}
          {c.system && <Badge tone="accent">Used by BOS</Badge>}
        </p>
        <p className="text-subhead text-fg-2">
          {c.direction === "IN" ? "Income" : c.direction === "OUT" ? "Expense" : "Either"} · {c.entries} {c.entries === 1 ? "entry" : "entries"}
        </p>
      </div>
      <FormSheet
        title={`Rename ${c.name}`}
        description="Past entries keep their category; they show the new name."
        trigger={
          <Button size="sm" variant="ghost">
            <Pencil /> Rename
          </Button>
        }
        action={rename}
        submitLabel="Save"
      >
        <F name="name" label="Name">
          <Input id="name" name="name" required maxLength={80} defaultValue={c.name} />
        </F>
      </FormSheet>
      {!c.system && (
        <ActionButton size="sm" variant="ghost" action={archive}>
          {c.archived ? <ArchiveRestore /> : <Archive />} {c.archived ? "Restore" : "Archive"}
        </ActionButton>
      )}
    </div>
  );
}
