"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Plus } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Checkbox } from "@/platform/ui/controls";
import { Input, Select, Textarea } from "@/platform/ui/input";
import { ActionForm, F, FormSheet, type FormAction } from "@/platform/ui/form";
import { PERMISSION_GROUPS } from "@/platform/authz/catalogue";

/**
 * Permission checklist for one role. Project roles only list permissions that can apply to a single project.
 * `holdable` marks what the editor may add (non-CEOs can't add permissions they don't hold).
 */
export function RoleEditor({
  action,
  initial,
  scope,
  locked,
  holdable,
}: {
  action: FormAction<unknown>;
  initial: string[];
  scope: "GLOBAL" | "PROJECT";
  locked: boolean;
  holdable: string[] | "ALL";
}) {
  const [on, setOn] = useState(() => new Set(initial));
  const canAdd = (k: string) => holdable === "ALL" || holdable.includes(k);
  const groups = useMemo(
    () =>
      PERMISSION_GROUPS.map((g) => ({ ...g, permissions: g.permissions.filter((p) => scope === "GLOBAL" || ("projectScoped" in p && p.projectScoped)) })).filter(
        (g) => g.permissions.length > 0,
      ),
    [scope],
  );
  const dirty = on.size !== initial.length || initial.some((k) => !on.has(k));
  const toggle = (k: string, v: boolean) =>
    setOn((s) => {
      const n = new Set(s);
      if (v) n.add(k);
      else n.delete(k);
      return n;
    });

  return (
    <ActionForm action={action}>
      {[...on].map((k) => (
        <input key={k} type="hidden" name="permissions" value={k} />
      ))}
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {groups.map((g) => {
          const all = g.permissions.every((p) => on.has(p.key));
          return (
            <fieldset key={g.key} className="rounded-group border border-separator bg-surface" disabled={locked}>
              <legend className="sr-only">{g.label}</legend>
              <div className="flex items-center justify-between border-b border-separator px-4 py-2.5">
                <span className="text-subhead font-semibold">{g.label}</span>
                {!locked && (
                  <button
                    type="button"
                    className="text-footnote text-accent hover:underline"
                    onClick={() => g.permissions.forEach((p) => (all ? toggle(p.key, false) : canAdd(p.key) && toggle(p.key, true)))}
                  >
                    {all ? "Clear" : "Select all"}
                  </button>
                )}
              </div>
              <ul className="divide-y divide-separator">
                {g.permissions.map((p) => {
                  const checked = on.has(p.key);
                  const blocked = !checked && !canAdd(p.key);
                  const id = `perm-${p.key}`;
                  return (
                    <li key={p.key} className="flex items-start gap-3 px-4 py-2.5">
                      <Checkbox id={id} checked={checked} disabled={locked || blocked} onCheckedChange={(v) => toggle(p.key, v === true)} className="mt-0.5" />
                      <label htmlFor={id} className={`min-w-0 flex-1 ${blocked ? "text-fg-3" : ""}`}>
                        <span className="flex items-center gap-1 text-subhead">
                          {p.label}
                          {"sensitive" in p && p.sensitive && <Lock className="size-3 text-fg-3" aria-label="Sensitive" />}
                        </span>
                        {("description" in p && p.description) || blocked ? (
                          <span className="block text-footnote text-fg-2">{blocked ? "You don't have this yourself, so you can't add it." : "description" in p ? p.description : null}</span>
                        ) : null}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          );
        })}
      </div>
      {!locked && (
        <div className="sticky bottom-0 z-10 -mx-4 mt-6 flex items-center justify-end gap-3 border-t border-separator bg-bg/90 px-4 py-3 backdrop-blur md:mx-0 md:rounded-group md:border">
          <span className="mr-auto text-subhead text-fg-2">
            {on.size} permission{on.size === 1 ? "" : "s"} {dirty && "· unsaved changes"}
          </span>
          <Button type="button" variant="secondary" disabled={!dirty} onClick={() => setOn(new Set(initial))}>
            Undo changes
          </Button>
          <Button type="submit" disabled={!dirty}>
            Save role
          </Button>
        </div>
      )}
    </ActionForm>
  );
}

export function NewRoleButton({ action }: { action: FormAction<{ id: string }> }) {
  const router = useRouter();
  return (
    <FormSheet
      title="New role"
      description="Start empty, then choose what it can do. Company roles apply everywhere; project roles apply only on the projects someone is added to."
      trigger={
        <Button size="sm">
          <Plus /> New role
        </Button>
      }
      action={action}
      submitLabel="Create role"
      onSuccess={(d) => router.push(`/manage/access/roles/${d.id}`)}
    >
      <F name="name" label="Name">
        <Input id="name" name="name" required maxLength={60} placeholder="Accountant" />
      </F>
      <F name="description" label="What it is for" optional>
        <Textarea id="description" name="description" rows={2} maxLength={300} />
      </F>
      <F name="scope" label="Applies">
        <Select id="scope" name="scope" defaultValue="GLOBAL">
          <option value="GLOBAL">Company-wide</option>
          <option value="PROJECT">On assigned projects only</option>
        </Select>
      </F>
    </FormSheet>
  );
}
