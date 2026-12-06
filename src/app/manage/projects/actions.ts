"use server";
import { requireActor } from "@/platform/auth/actor";
import { runAction } from "@/platform/action";
import { formToObject } from "@/platform/lib/zod";
import * as projects from "@/modules/projects/service";

export async function createProjectAction(form: FormData) {
  const actor = await requireActor();
  const raw = formToObject(form);
  return runAction(async () => {
    const p = await projects.createProject(actor, {
      ...(raw as unknown as projects.CreateProjectInput),
      intakeId: (raw.intakeId as string) || null,
      managerEmployeeId: (raw.managerEmployeeId as string) || null,
      importRequirements: raw.importRequirements === "on",
    });
    return { id: p.id };
  }, "Project created");
}

export async function updateProjectAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => projects.updateProject(actor, id, formToObject(form) as never).then(() => null), "Project updated");
}

export async function changeStatusAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => projects.changeProjectStatus(actor, id, formToObject(form)).then(() => null), "Status changed");
}

export async function addMemberAction(projectId: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => projects.addMember(actor, projectId, formToObject(form)).then(() => null), "Added to the project");
}

export async function removeMemberAction(memberId: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => projects.removeMember(actor, memberId, String(form.get("reason") ?? "") || undefined), "Removed from the project");
}

export async function addRequirementAction(projectId: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => projects.addRequirement(actor, projectId, formToObject(form)), "Requirement added");
}

export async function updateRequirementAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => projects.updateRequirement(actor, id, formToObject(form)), "Requirement saved");
}

export async function toggleRequirementAction(id: string, done: boolean) {
  const actor = await requireActor();
  return runAction(() => projects.toggleRequirement(actor, id, done));
}

export async function removeRequirementAction(id: string) {
  const actor = await requireActor();
  return runAction(() => projects.removeRequirement(actor, id), "Requirement removed");
}

export async function reorderRequirementsAction(projectId: string, ids: string[]) {
  const actor = await requireActor();
  return runAction(() => projects.reorderRequirements(actor, projectId, ids));
}

export async function addMilestoneAction(projectId: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => projects.addMilestone(actor, projectId, formToObject(form)), "Milestone added");
}

export async function updateMilestoneAction(id: string, form: FormData) {
  const actor = await requireActor();
  return runAction(() => projects.updateMilestone(actor, id, formToObject(form)), "Milestone saved");
}

export async function toggleMilestoneAction(id: string, done: boolean) {
  const actor = await requireActor();
  return runAction(() => projects.toggleMilestone(actor, id, done));
}

export async function removeMilestoneAction(id: string) {
  const actor = await requireActor();
  return runAction(() => projects.removeMilestone(actor, id), "Milestone removed");
}
