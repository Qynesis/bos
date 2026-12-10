import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Trash2 } from "lucide-react";
import { requireActor } from "@/platform/auth/actor";
import { getRole } from "@/modules/access/queries";
import { CEO_ROLE_KEY, SUPERADMIN_ROLE_KEY } from "@/platform/authz/catalogue";
import { RoleEditor } from "@/modules/access/components/role-editor";
import { Page } from "@/platform/ui/page";
import { Group, Row } from "@/platform/ui/group";
import { Badge } from "@/platform/ui/badge";
import { Avatar } from "@/platform/ui/avatar";
import { Button } from "@/platform/ui/button";
import { ConfirmAction } from "@/platform/ui/form";
import { shortDate } from "@/platform/lib/dates";
import { deleteRoleAction, updateRolePermissionsAction } from "../../actions";

export const metadata: Metadata = { title: "Role" };

export default async function RolePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  if (!actor.can("access.roles.manage") && !actor.can("access.assign")) redirect("/manage/forbidden");
  const { id } = await params;
  const r = await getRole(id);
  if (!r || (r.key === SUPERADMIN_ROLE_KEY && !actor.access.isSuperAdmin)) notFound();
  const isCeoRole = r.key === CEO_ROLE_KEY;
  // The CEO role is changed only by the super admin; the super admin role never.
  const canEdit = actor.can("access.roles.manage") && !r.locked && (!isCeoRole || actor.access.isSuperAdmin);
  const holdable = actor.access.isSuperAdmin ? ("ALL" as const) : [...actor.access.global];
  const inUse = r.holders.length + r.members.length;

  return (
    <Page
      title={r.name}
      back={{ href: "/manage/access", label: "Access" }}
      width="full"
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <span>{r.scope === "GLOBAL" ? "Company role" : "Project role"}</span>
          {r.locked && <Badge tone="purple">Holds everything</Badge>}
          {!r.isSystem && <Badge>Custom</Badge>}
          {r.description && (
            <>
              <span aria-hidden>·</span>
              <span>{r.description}</span>
            </>
          )}
        </span>
      }
      actions={
        actor.can("access.roles.manage") && !r.isSystem ? (
          <ConfirmAction
            title={`Delete ${r.name}?`}
            description={inUse ? "Remove this role from everyone first." : "Nobody has this role. It is deleted for good; the audit trail keeps a record."}
            confirmLabel="Delete role"
            danger
            action={deleteRoleAction.bind(null, r.id)}
            trigger={
              <Button size="sm" variant="secondary">
                <Trash2 /> Delete
              </Button>
            }
          />
        ) : undefined
      }
    >
      <div className="grid gap-8 2xl:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
        <section>
          <h2 className="text-title-3 font-semibold">What this role can do</h2>
          <p className="mb-4 text-subhead text-fg-2">
            {r.locked
              ? "The super admin role always holds every permission. It can't be changed."
              : canEdit
                ? "Changes apply to everyone with this role as soon as you save, and are kept in the audit trail."
                : "You can see this role but not change it."}
          </p>
          <RoleEditor key={r.permissions.join(",")} action={updateRolePermissionsAction.bind(null, r.id)} initial={r.permissions} scope={r.scope} locked={!canEdit} holdable={holdable} />
        </section>
        <div className="space-y-8">
          {r.scope === "GLOBAL" ? (
            <Group title={`People with this role (${r.holders.length})`} footer="Give or remove roles on each person's Access tab." inset={56}>
              {r.holders.length === 0 ? (
                <p className="px-4 py-3 text-body text-fg-2">Nobody yet.</p>
              ) : (
                r.holders.map((h) => (
                  <Row
                    key={h.userId}
                    icon={<Avatar name={h.name} size={28} />}
                    title={h.name}
                    subtitle={h.disabled ? "Sign-in off" : `Since ${shortDate(h.since)}`}
                    href={h.employeeId ? `/manage/people/${h.employeeId}?tab=access` : undefined}
                  />
                ))
              )}
            </Group>
          ) : (
            <Group title={`On projects (${r.members.length})`} footer="Project roles are given on each project's Team tab." inset={56}>
              {r.members.length === 0 ? (
                <p className="px-4 py-3 text-body text-fg-2">Nobody yet.</p>
              ) : (
                r.members.map((m) => (
                  <Row key={`${m.employeeId}-${m.project.id}`} icon={<Avatar name={m.name} size={28} />} title={m.name} subtitle={`${m.project.code} · ${m.project.name}`} href={`/manage/projects/${m.project.id}?tab=team`} />
                ))
              )}
            </Group>
          )}
          <p className="px-4 text-footnote text-fg-2">
            Need one person to have a little more or less? Add an exception on their{" "}
            <Link href="/manage/access/people" className="text-accent">
              Access tab
            </Link>{" "}
            instead of changing the role for everyone.
          </p>
        </div>
      </div>
    </Page>
  );
}
