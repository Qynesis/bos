import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePagePermission } from "@/platform/auth/actor";
import { clientOptions, getIntake } from "@/modules/clients/queries";
import { employeeOptions } from "@/modules/projects/queries";
import { splitFeatures } from "@/modules/projects/service";
import { isProjectKind } from "@/modules/projects/schema";
import { NewProjectForm, type ProjectValues } from "@/modules/projects/components/project-forms";
import { Page } from "@/platform/ui/page";
import { toISODate } from "@/platform/lib/dates";
import { createProjectAction } from "../actions";

export const metadata: Metadata = { title: "New project" };

export default async function NewProjectPage({ searchParams }: { searchParams: Promise<{ client?: string; intake?: string; kind?: string }> }) {
  const actor = await requirePagePermission("projects.create");
  const sp = await searchParams;
  const intake = sp.intake ? await getIntake(actor, sp.intake) : null;
  if (sp.intake && !intake) notFound();
  const [clients, people] = await Promise.all([clientOptions(actor), actor.can("projects.members.manage") ? employeeOptions() : Promise.resolve(null)]);
  const values: ProjectValues = intake
    ? {
        name: intake.title,
        clientId: intake.clientId,
        summary: intake.brief,
        clientDeliveryOn: toISODate(intake.desiredDeadline),
        status: "LEAD",
      }
    : { clientId: sp.client, kind: !sp.client && isProjectKind(sp.kind) ? sp.kind : "CLIENT" };
  return (
    <Page
      title="New project"
      width="narrow"
      back={intake ? { href: `/manage/clients/${intake.clientId}/requirements/${intake.id}`, label: "Requirements" } : { href: "/manage/projects", label: "Projects" }}
      subtitle={intake ? `From ${intake.client.name}'s requirements “${intake.title}”` : "A client project, your own product, or a team area such as marketing. Add the team next."}
    >
      <NewProjectForm
        action={createProjectAction}
        clients={clients.map((c) => ({ id: c.id, name: c.name, code: c.code }))}
        values={values}
        intake={intake ? { id: intake.id, requirementCount: splitFeatures(intake.features).length } : null}
        managers={people ? people.map((p) => ({ id: p.id, fullName: p.fullName })) : null}
      />
    </Page>
  );
}
