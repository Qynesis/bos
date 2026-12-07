"use server";
import { requireActor } from "@/platform/auth/actor";
import { runAction } from "@/platform/action";
import { formToObject } from "@/platform/lib/zod";
import * as A from "@/modules/access/service";

export async function assignRoleAction(userId: string, form: FormData) {
  return runAction(async () => A.assignRole(await requireActor(), userId, String(form.get("roleId") ?? ""), String(form.get("reason") ?? "")), "Role given");
}

export async function removeRoleAction(userId: string, roleId: string, form: FormData) {
  return runAction(async () => A.removeRole(await requireActor(), userId, roleId, String(form.get("reason") ?? "")), "Role removed");
}

export async function setOverrideAction(userId: string, form: FormData) {
  return runAction(async () => A.setOverride(await requireActor(), { ...formToObject(form), userId }), "Exception saved");
}

export async function removeOverrideAction(overrideId: string) {
  return runAction(async () => A.removeOverride(await requireActor(), overrideId), "Exception removed");
}

export async function updateRolePermissionsAction(roleId: string, form: FormData) {
  return runAction(async () => A.updateRolePermissions(await requireActor(), roleId, form.getAll("permissions").map(String)), "Role saved");
}

export async function createRoleAction(form: FormData) {
  return runAction(async () => {
    const r = await A.createRole(await requireActor(), formToObject(form));
    return { id: r.id };
  }, "Role created");
}

export async function deleteRoleAction(roleId: string) {
  return runAction(async () => A.deleteRole(await requireActor(), roleId), "Role deleted");
}
