"use client";
import { useState } from "react";
import { Ban, Check, KeyRound, Minus, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Input, Select } from "@/platform/ui/input";
import { ActionButton, ConfirmAction, F, FormSheet, type FormAction } from "@/platform/ui/form";
import { Group } from "@/platform/ui/group";
import { Badge } from "@/platform/ui/badge";
import { Segmented } from "@/platform/ui/segmented";
import type { ActionResult } from "@/platform/action";
import { PERMISSION_GROUPS, PERMISSION_INDEX } from "@/platform/authz/catalogue";

type RoleLite = { id: string; name: string; description: string | null };
type Override = { id: string; permissionKey: string; effect: "GRANT" | "DENY"; reason: string; createdAt: Date | string; project: { id: string; code: string; name: string } | null };

export function RolesPanel({
  personName,
  roles,
  available,
  fixedKeys = [],
  canAssign,
  assign,
  remove,
}: {
  personName: string;
  roles: (RoleLite & { key: string })[];
  available: RoleLite[];
  /** Roles this viewer can see but not take away (super admin and CEO, for anyone but the super admin). */
  fixedKeys?: readonly string[];
  canAssign: boolean;
  assign: FormAction<unknown>;
  remove: (roleId: string, form: FormData) => Promise<ActionResult<unknown>>;
}) {
  const choices = available.filter((r) => !roles.some((x) => x.id === r.id));
  return (
    <Group
      title="Company roles"
      description="Roles decide what someone can do across BOS. Project roles are given on each project's Team tab."
      action={
        canAssign && choices.length > 0 ? (
          <FormSheet
            title={`Give ${personName} a role`}
            description="They get everything the role can do, on top of their other roles. You can only give roles whose access you have yourself."
            trigger={
              <Button size="sm" variant="plain">
                <Plus /> Give a role
              </Button>
            }
            action={assign}
            submitLabel="Give role"
          >
            <F name="roleId" label="Role">
              <Select id="roleId" name="roleId" required defaultValue="">
                <option value="" disabled>
                  Choose…
                </option>
                {choices.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                    {r.description ? ` — ${r.description}` : ""}
                  </option>
                ))}
              </Select>
            </F>
            <F name="reason" label="Reason" hint="Kept in the audit trail.">
              <Input id="reason" name="reason" required maxLength={300} placeholder="Joined the finance team" />
            </F>
          </FormSheet>
        ) : undefined
      }
    >
      {roles.length === 0 ? (
        <p className="px-4 py-3 text-body text-fg-2">No company role. They can only use what their project roles and exceptions allow.</p>
      ) : (
        roles.map((r) => (
          <div key={r.id} className="flex items-center gap-3 px-4 py-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent [&_svg]:size-4">
              <ShieldCheck />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">{r.name}</p>
              {r.description && <p className="text-subhead text-fg-2">{r.description}</p>}
            </div>
            {canAssign && !fixedKeys.includes(r.key) && (
              <ConfirmAction
                title={`Remove the ${r.name} role?`}
                description={`${personName} loses what this role allows, unless another role or an exception gives it.`}
                confirmLabel="Remove role"
                danger
                reason={{ label: "Reason", required: true, placeholder: "Moved to another team" }}
                action={(fd) => remove(r.id, fd)}
                trigger={
                  <Button size="sm" variant="ghost" aria-label={`Remove ${r.name}`}>
                    <Trash2 /> Remove
                  </Button>
                }
              />
            )}
          </div>
        ))
      )}
    </Group>
  );
}

export function ExceptionsPanel({
  personName,
  overrides,
  projects,
  canAssign,
  holdsEverything,
  add,
  remove,
}: {
  personName: string;
  overrides: Override[];
  projects: { id: string; code: string; name: string }[];
  canAssign: boolean;
  /** Super admin: holds every permission, so exceptions don't apply. */
  holdsEverything: boolean;
  add: FormAction<unknown>;
  remove: (id: string) => Promise<ActionResult<unknown>>;
}) {
  const [effect, setEffect] = useState<"GRANT" | "DENY">("GRANT");
  const [perm, setPerm] = useState("");
  const scoped = Boolean(PERMISSION_INDEX.get(perm)?.projectScoped);
  return (
    <Group
      title="Exceptions"
      description="Allow or block one thing for this person only, on top of their roles. A block always wins."
      action={
        canAssign && !holdsEverything ? (
          <FormSheet
            title={`Exception for ${personName}`}
            trigger={
              <Button size="sm" variant="plain">
                <Plus /> Add exception
              </Button>
            }
            action={add}
            submitLabel="Save exception"
          >
            <input type="hidden" name="effect" value={effect} />
            <Segmented
              aria-label="Allow or block"
              value={effect}
              onChange={setEffect}
              options={[
                { value: "GRANT", label: "Allow" },
                { value: "DENY", label: "Block" },
              ]}
            />
            <F name="permissionKey" label="What">
              <Select id="permissionKey" name="permissionKey" required value={perm} onChange={(e) => setPerm(e.target.value)}>
                <option value="" disabled>
                  Choose…
                </option>
                {PERMISSION_GROUPS.map((g) => (
                  <optgroup key={g.key} label={g.label}>
                    {g.permissions.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </F>
            {scoped && (
              <F name="projectId" label="Where" hint="Limit it to one project, or leave it company-wide.">
                <Select id="projectId" name="projectId" defaultValue="">
                  <option value="">Company-wide</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} · {p.name}
                    </option>
                  ))}
                </Select>
              </F>
            )}
            <F name="reason" label="Reason" hint="Kept in the audit trail.">
              <Input id="reason" name="reason" required maxLength={300} placeholder={effect === "GRANT" ? "Covering for the accountant this month" : "Not to see client money until probation ends"} />
            </F>
          </FormSheet>
        ) : undefined
      }
    >
      {holdsEverything ? (
        <p className="px-4 py-3 text-body text-fg-2">The super admin can do everything. Exceptions don&apos;t apply.</p>
      ) : overrides.length === 0 ? (
        <p className="px-4 py-3 text-body text-fg-2">No exceptions. {personName} has exactly what their roles allow.</p>
      ) : (
        overrides.map((o) => (
          <div key={o.id} className="flex items-start gap-3 px-4 py-3">
            <span className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full [&_svg]:size-4 ${o.effect === "GRANT" ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>
              {o.effect === "GRANT" ? <Check /> : <Ban />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-medium">
                {PERMISSION_INDEX.get(o.permissionKey)?.label ?? o.permissionKey}
                <Badge tone={o.effect === "GRANT" ? "success" : "danger"}>{o.effect === "GRANT" ? "Allowed" : "Blocked"}</Badge>
              </p>
              <p className="text-subhead text-fg-2">
                {o.project ? `On ${o.project.code} · ${o.project.name}` : "Company-wide"} · {o.reason}
              </p>
            </div>
            {canAssign && (
              <ActionButton size="sm" variant="ghost" action={() => remove(o.id)} aria-label="Remove exception">
                <Minus /> Remove
              </ActionButton>
            )}
          </div>
        ))
      )}
    </Group>
  );
}

export function SignInPanel({
  personName,
  account,
  canToggle,
  toggle,
}: {
  personName: string;
  account: { email: string; disabled: boolean; twoFactor: boolean; lastSeen: Date | string | null };
  canToggle: boolean;
  toggle: () => Promise<ActionResult<unknown>>;
}) {
  return (
    <Group title="Sign-in">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <span className={`flex size-8 shrink-0 items-center justify-center rounded-full [&_svg]:size-4 ${account.disabled ? "bg-danger-soft text-danger" : "bg-success-soft text-success"}`}>
          <KeyRound />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{account.disabled ? "Sign-in is off" : "Can sign in"}</p>
          <p className="text-subhead text-fg-2">
            {account.email} · {account.twoFactor ? "Two-step sign-in on" : "Two-step sign-in off"}
          </p>
        </div>
        {canToggle &&
          (account.disabled ? (
            <ActionButton size="sm" variant="tinted" action={toggle}>
              Turn sign-in on
            </ActionButton>
          ) : (
            <ConfirmAction
              title={`Turn off sign-in for ${personName}?`}
              description="They are signed out everywhere at once and can't sign in until you turn it back on. Their work and history stay."
              confirmLabel="Turn off sign-in"
              danger
              action={() => toggle()}
              trigger={
                <Button size="sm" variant="secondary">
                  Turn sign-in off
                </Button>
              }
            />
          ))}
      </div>
    </Group>
  );
}
