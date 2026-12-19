import type { Metadata } from "next";
import { requirePagePermission } from "@/platform/auth/actor";
import { employeeOptions } from "@/modules/projects/queries";
import { NewResearchForm } from "@/modules/research/components/new-research-form";
import { Page } from "@/platform/ui/page";
import { createResearchAction } from "../actions";

export const metadata: Metadata = { title: "New research" };

export default async function NewResearchPage() {
  const actor = await requirePagePermission("projects.create");
  const people = actor.can("projects.members.manage") ? await employeeOptions() : null;
  return (
    <Page title="New research" back={{ href: "/manage/research", label: "R&D" }} subtitle="Something to find out before you decide to build it. Members post what they learn, and you finish with a decision and a report.">
      <NewResearchForm action={createResearchAction} people={people ? people.map((p) => ({ id: p.id, name: p.fullName, detail: p.designation?.name ?? null })) : null} me={actor.employeeId} />
    </Page>
  );
}
