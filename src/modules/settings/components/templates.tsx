"use client";
import { useState } from "react";
import { Archive, ArchiveRestore, Copy, Eye, LayoutTemplate, MoreHorizontal, Pencil, Star, Type } from "lucide-react";
import type { ActionResult } from "@/platform/action";
import { Button } from "@/platform/ui/button";
import { Input, Select } from "@/platform/ui/input";
import { Checkbox, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/platform/ui/controls";
import { F, FormSheet, type FormAction } from "@/platform/ui/form";
import { useRunAction } from "./use-run";

export function TemplateActions({
  t,
  canEdit,
  renameAction,
  defaultAction,
  duplicateAction,
  archiveAction,
  editAction,
}: {
  t: { id: string; name: string; isDefault: boolean; archived: boolean };
  canEdit: boolean;
  renameAction: FormAction<void>;
  defaultAction: () => Promise<ActionResult<void>>;
  duplicateAction: () => Promise<ActionResult<{ id: string }>>;
  archiveAction: (archived: boolean) => Promise<ActionResult<void>>;
  editAction: () => Promise<ActionResult<unknown> | undefined>;
}) {
  const [rename, setRename] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = useRunAction();
  return (
    <span className="inline-flex items-center gap-1">
      <Button size="sm" variant="ghost" asChild>
        <a href={`/api/templates/${t.id}/preview`} target="_blank" rel="noopener">
          <Eye /> <span className="hidden sm:inline">Preview</span>
        </a>
      </Button>
      {canEdit && (
        <Menu>
          <MenuTrigger asChild>
            <Button size="icon-sm" variant="ghost" aria-label={`Actions for ${t.name}`} pending={busy}>
              <MoreHorizontal />
            </Button>
          </MenuTrigger>
          <MenuContent>
            {!t.archived && (
              <MenuItem
                onSelect={async () => {
                  setBusy(true);
                  // Redirects to the studio on success; only failures come back.
                  const res = await editAction();
                  setBusy(false);
                  if (res && !res.ok) run(async () => res);
                }}
              >
                <LayoutTemplate /> Edit layout
              </MenuItem>
            )}
            <MenuItem onSelect={() => setRename(true)}>
              <Type /> Rename
            </MenuItem>
            {!t.isDefault && !t.archived && (
              <MenuItem onSelect={() => run(defaultAction)}>
                <Star /> Make default
              </MenuItem>
            )}
            <MenuItem onSelect={() => run(duplicateAction)}>
              <Copy /> Duplicate
            </MenuItem>
            {!t.isDefault && (
              <>
                <MenuSeparator />
                <MenuItem onSelect={() => run(() => archiveAction(!t.archived))}>
                  {t.archived ? <ArchiveRestore /> : <Archive />} {t.archived ? "Restore" : "Archive"}
                </MenuItem>
              </>
            )}
          </MenuContent>
        </Menu>
      )}
      <FormSheet title="Rename template" open={rename} onOpenChange={setRename} submitLabel="Save" action={renameAction}>
        <F name="name" label="Name" htmlFor={`tn-${t.id}`}>
          <Input id={`tn-${t.id}`} name="name" required maxLength={120} defaultValue={t.name} />
        </F>
      </FormSheet>
    </span>
  );
}

/** Studio: save the open document's layout as a template (new, or over an existing one of the same kind). */
export function SaveAsTemplateSheet({
  open,
  onOpenChange,
  kindLabel,
  templates,
  action,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  kindLabel: string;
  templates: { id: string; name: string; isDefault: boolean }[];
  action: FormAction<{ id: string; name: string }>;
}) {
  const [replace, setReplace] = useState("");
  return (
    <FormSheet
      title="Save as template"
      description={`New ${kindLabel.toLowerCase()}s can start from this layout. Client, project, dates and internal costs aren't saved.`}
      open={open}
      onOpenChange={onOpenChange}
      submitLabel={replace ? "Replace template" : "Save template"}
      action={action}
    >
      <F name="replaceId" label="Save as" htmlFor="tpl-replace">
        <Select id="tpl-replace" name="replaceId" value={replace} onChange={(e) => setReplace(e.target.value)}>
          <option value="">A new template</option>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              Replace “{t.name}”{t.isDefault ? " (default)" : ""}
            </option>
          ))}
        </Select>
      </F>
      <F name="name" label="Template name" htmlFor="tpl-name" optional={Boolean(replace)} hint={replace ? "Leave empty to keep its name." : undefined}>
        <Input id="tpl-name" name="name" maxLength={120} required={!replace} placeholder={`${kindLabel} (short)`} />
      </F>
      <label className="flex items-start gap-3 rounded-group border border-separator px-4 py-3">
        <Checkbox name="makeDefault" value="on" className="mt-0.5" />
        <span>
          <span className="block text-body font-semibold">Make it the default</span>
          <span className="block text-subhead text-fg-2">New {kindLabel.toLowerCase()}s start from it unless someone picks another.</span>
        </span>
      </label>
      <p className="flex items-center gap-1.5 text-footnote text-fg-2">
        <Pencil className="size-3.5" /> Manage all templates in Settings → Templates.
      </p>
    </FormSheet>
  );
}
