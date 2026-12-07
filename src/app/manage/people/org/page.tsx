import type { Metadata } from "next";
import { requirePagePermission } from "@/platform/auth/actor";
import { orgLists } from "@/modules/employees/queries";
import { NewOrgItemButton, OrgItemRow } from "@/modules/employees/components/person-forms";
import { PeopleTabs } from "@/modules/employees/components/tabs";
import { Page } from "@/platform/ui/page";
import { Group } from "@/platform/ui/group";
import { createOrgItemAction, renameOrgItemAction, setOrgItemArchivedAction } from "../actions";

export const metadata: Metadata = { title: "Departments and job titles" };

export default async function OrgPage() {
  const actor = await requirePagePermission("employees.view");
  const { departments, designations } = await orgLists(actor);
  const canManage = actor.can("employees.manage");
  const list = (kind: "department" | "designation", items: typeof departments, title: string) => (
    <Group
      title={title}
      action={canManage ? <NewOrgItemButton kind={kind} action={createOrgItemAction.bind(null, kind)} /> : undefined}
      footer={items.some((i) => i.archived) ? "Archived ones can't be picked for new people. People who have one keep it." : undefined}
    >
      {items.length === 0 ? (
        <p className="px-4 py-3 text-body text-fg-2">None yet.</p>
      ) : (
        items.map((i) => (
          <OrgItemRow key={i.id} item={i} canManage={canManage} rename={renameOrgItemAction.bind(null, kind, i.id)} archive={setOrgItemArchivedAction.bind(null, kind, i.id, !i.archived)} />
        ))
      )}
    </Group>
  );
  return (
    <Page title="People" width="full">
      <PeopleTabs actor={actor} value="org" />
      <div className="grid gap-8 xl:grid-cols-2">
        {list("department", departments, "Departments")}
        {list("designation", designations, "Job titles")}
      </div>
    </Page>
  );
}
