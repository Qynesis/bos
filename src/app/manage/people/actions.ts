"use server";
import { requireActor } from "@/platform/auth/actor";
import { runAction } from "@/platform/action";
import { formToObject } from "@/platform/lib/zod";
import { db } from "@/platform/db";
import * as E from "@/modules/employees/service";
import type { EmployeeInput } from "@/modules/employees/schema";

export async function createPersonAction(form: FormData) {
  return runAction(async () => {
    const actor = await requireActor();
    const e = await E.createEmployee(actor, formToObject(form) as EmployeeInput);
    const invite = form.get("invite") === "on" ? { ...(await E.inviteEmployee(actor, e.id)), name: e.fullName as string | null } : null;
    return { id: e.id, name: e.fullName, invite };
  }, "Person added");
}

export async function updatePersonAction(id: string, form: FormData) {
  return runAction(async () => {
    await E.updateEmployee(await requireActor(), id, formToObject(form) as EmployeeInput);
  }, "Changes saved");
}

export async function invitePersonAction(id: string) {
  return runAction(async () => {
    const r = await E.inviteEmployee(await requireActor(), id);
    const e = await db.employee.findUnique({ where: { id }, select: { fullName: true } });
    return { ...r, name: e?.fullName ?? null };
  }, "Invitation sent");
}

export async function revokeInvitationAction(invitationId: string) {
  return runAction(async () => E.revokeInvitation(await requireActor(), invitationId), "Invitation cancelled");
}

export async function recordCompensationAction(employeeId: string, form: FormData) {
  return runAction(async () => {
    await E.recordCompensation(await requireActor(), employeeId, formToObject(form));
  }, "Salary recorded");
}

export async function setSignInAction(employeeId: string, enabled: boolean) {
  return runAction(async () => E.setSignInEnabled(await requireActor(), employeeId, enabled), enabled ? "Sign-in turned on" : "Sign-in turned off");
}

export async function createOrgItemAction(kind: "department" | "designation", form: FormData) {
  return runAction(async () => E.createOrgItem(await requireActor(), kind, form.get("name")), kind === "department" ? "Department added" : "Job title added");
}

export async function renameOrgItemAction(kind: "department" | "designation", id: string, form: FormData) {
  return runAction(async () => E.renameOrgItem(await requireActor(), kind, id, form.get("name")), "Renamed");
}

export async function setOrgItemArchivedAction(kind: "department" | "designation", id: string, archived: boolean) {
  return runAction(async () => E.setOrgItemArchived(await requireActor(), kind, id, archived), archived ? "Archived" : "Restored");
}
