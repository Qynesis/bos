import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Lock, ShieldCheck } from "lucide-react";
import { requireActor } from "@/platform/auth/actor";
import { redirect } from "next/navigation";
import { listRoles } from "@/modules/access/queries";
import { AccessTabs } from "@/modules/access/components/tabs";
import { NewRoleButton } from "@/modules/access/components/role-editor";
import { Page } from "@/platform/ui/page";
import { Badge } from "@/platform/ui/badge";
import { AvatarStack } from "@/platform/ui/avatar";
import { ALL_PERMISSIONS, SUPERADMIN_ROLE_KEY } from "@/platform/authz/catalogue";
import { createRoleAction } from "./actions";

export const metadata: Metadata = { title: "Access" };

export default async function AccessPage() {
  const actor = await requireActor();
  if (!actor.can("access.roles.manage") && !actor.can("access.assign")) redirect("/manage/forbidden");
  // The super admin role is only shown to a super admin.
  const roles = (await listRoles()).filter((r) => actor.access.isSuperAdmin || r.key !== SUPERADMIN_ROLE_KEY);
  const section = (title: string, description: string, list: typeof roles) => (
    <section className="mb-10">
      <h2 className="text-title-3 font-semibold">{title}</h2>
      <p className="mb-4 text-subhead text-fg-2">{description}</p>
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {list.map((r) => (
          <Link key={r.id} href={`/manage/access/roles/${r.id}`} className="group flex flex-col rounded-group border border-separator bg-surface p-4 transition-colors hover:bg-hover">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent [&_svg]:size-4">{r.locked ? <Lock /> : <ShieldCheck />}</span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {r.name}
                  {r.locked ? <Badge tone="purple">Everything</Badge> : !r.isSystem && <Badge>Custom</Badge>}
                </p>
                <p className="line-clamp-2 text-subhead text-fg-2">{r.description ?? "No description."}</p>
              </div>
              <ChevronRight className="size-4 shrink-0 text-fg-3 group-hover:text-fg-2" aria-hidden />
            </div>
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-separator pt-3 text-footnote text-fg-2">
              <span className="num">
                {r.permissions} of {ALL_PERMISSIONS.length} permissions
              </span>
              <span className="flex items-center gap-2">
                {r.names.length > 0 && <AvatarStack names={r.names} size={20} />}
                <span className="num">
                  {r.people} {r.scope === "GLOBAL" ? (r.people === 1 ? "person" : "people") : r.people === 1 ? "assignment" : "assignments"}
                </span>
              </span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
  return (
    <Page title="Access" width="full" actions={actor.can("access.roles.manage") ? <NewRoleButton action={createRoleAction} /> : undefined}>
      <AccessTabs actor={actor} value="roles" />
      {section("Company roles", "Given to a person on their Access tab. They apply across BOS.", roles.filter((r) => r.scope === "GLOBAL"))}
      {section("Project roles", "Given when someone is added to a project. They apply only on that project.", roles.filter((r) => r.scope === "PROJECT"))}
    </Page>
  );
}
