import "server-only";
import { z } from "zod";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { audit } from "@/platform/audit";
import { AppError, ForbiddenError, NotFoundError } from "@/platform/errors";
import { ALL_PERMISSIONS, isPermission, PERMISSION_INDEX, SUPERADMIN_ROLE_KEY, type Permission } from "@/platform/authz/catalogue";
import { reqStr } from "@/platform/lib/zod";
import { assertCanEditRolePermissions, assertCanGrantRole, assertCanRemoveRole, assertCanSetException } from "./guards";

async function roleKeysOf(userId: string): Promise<string[]> {
  const rows = await db.roleAssignment.findMany({ where: { userId }, select: { role: { select: { key: true } } } });
  return rows.map((r) => r.role.key);
}

const reason = reqStr("Reason", 300);

export async function assignRole(actor: Actor, userId: string, roleId: string, why: string) {
  actor.require("access.assign");
  const r = reason.parse(why);
  const [role, target, actorRoles] = await Promise.all([
    db.role.findUnique({ where: { id: roleId }, include: { permissions: true } }),
    db.user.findUnique({ where: { id: userId } }),
    roleKeysOf(actor.userId),
  ]);
  if (!role) throw new NotFoundError("Role");
  if (!target) throw new NotFoundError("Person");
  if (role.scope !== "GLOBAL") throw new AppError("Project roles are given on the project's People tab.");
  assertCanGrantRole({
    actorIsSuperAdmin: actor.access.isSuperAdmin,
    actorRoleKeys: actorRoles,
    holds: (k: string) => actor.access.global.has(k as Permission),
    role: { key: role.key, permissions: role.locked ? [...ALL_PERMISSIONS] : role.permissions.map((p) => p.permissionKey) },
  });
  await db.$transaction(async (tx) => {
    await tx.roleAssignment.upsert({
      where: { userId_roleId: { userId, roleId } },
      create: { userId, roleId, assignedById: actor.userId },
      update: {},
    });
    await audit(tx, actor.userId, { action: "access.role.assign", entity: "user", entityId: userId, summary: `Gave ${target.name} the ${role.name} role`, data: { roleKey: role.key, reason: r } });
  });
}

export async function removeRole(actor: Actor, userId: string, roleId: string, why: string) {
  actor.require("access.assign");
  const r = reason.parse(why);
  const role = await db.role.findUnique({ where: { id: roleId } });
  if (!role) throw new NotFoundError("Role");
  assertCanRemoveRole({ actorIsSuperAdmin: actor.access.isSuperAdmin, actorRoleKeys: await roleKeysOf(actor.userId), roleKey: role.key });
  await db.$transaction(async (tx) => {
    if (role.key === SUPERADMIN_ROLE_KEY) {
      // Lock super admin assignments so two concurrent removals can't leave BOS without an owner.
      await tx.$queryRaw`SELECT id FROM role_assignments WHERE role_id = ${roleId}::uuid FOR UPDATE`;
      const owners = await tx.roleAssignment.count({ where: { roleId, userId: { not: userId }, user: { disabledAt: null } } });
      if (owners < 1) throw new AppError("BOS needs at least one super admin. Make someone else super admin first.", "CONFLICT");
    }
    const deleted = await tx.roleAssignment.deleteMany({ where: { userId, roleId } });
    if (deleted.count === 0) return;
    const target = await tx.user.findUnique({ where: { id: userId }, select: { name: true } });
    await audit(tx, actor.userId, { action: "access.role.remove", entity: "user", entityId: userId, summary: `Removed the ${role.name} role from ${target?.name}`, data: { roleKey: role.key, reason: r } });
  });
}

const overrideInput = z.object({
  userId: z.string().min(1),
  permissionKey: z.string().refine(isPermission, "Unknown permission."),
  effect: z.enum(["GRANT", "DENY"]),
  projectId: z
    .string()
    .optional()
    .transform((v) => v || null),
  reason,
});

/** Turns one capability on or off for one person (optionally on one project), on top of their roles. */
export async function setOverride(actor: Actor, raw: Record<string, unknown>) {
  actor.require("access.assign");
  const input = overrideInput.parse(raw);
  const perm = input.permissionKey as Permission;
  const target = await db.user.findUnique({ where: { id: input.userId } });
  if (!target) throw new NotFoundError("Person");
  if (input.effect === "GRANT" && !actor.can(perm, input.projectId)) throw new ForbiddenError("You can only grant access you have yourself.");
  if (input.projectId && !PERMISSION_INDEX.get(perm)?.projectScoped)
    throw new AppError("This permission is company-wide; it can't be limited to one project.");
  assertCanSetException({ actorIsSuperAdmin: actor.access.isSuperAdmin, targetRoleKeys: await roleKeysOf(input.userId) });
  const existing = await db.permissionOverride.findFirst({ where: { userId: input.userId, permissionKey: perm, projectId: input.projectId } });
  await db.$transaction(async (tx) => {
    if (existing) await tx.permissionOverride.delete({ where: { id: existing.id } });
    await tx.permissionOverride.create({
      data: { userId: input.userId, permissionKey: perm, effect: input.effect, projectId: input.projectId, reason: input.reason, createdById: actor.userId },
    });
    await audit(tx, actor.userId, {
      action: "access.override.set",
      entity: "user",
      entityId: input.userId,
      summary: `${input.effect === "GRANT" ? "Allowed" : "Blocked"} “${PERMISSION_INDEX.get(perm)?.label}” for ${target.name}${input.projectId ? " on one project" : ""}`,
      data: { permission: perm, effect: input.effect, projectId: input.projectId, reason: input.reason },
    });
  });
}

export async function removeOverride(actor: Actor, overrideId: string) {
  actor.require("access.assign");
  const o = await db.permissionOverride.findUnique({ where: { id: overrideId }, include: { user: true } });
  if (!o) throw new NotFoundError("Exception");
  assertCanSetException({ actorIsSuperAdmin: actor.access.isSuperAdmin, targetRoleKeys: await roleKeysOf(o.userId) });
  await db.$transaction(async (tx) => {
    await tx.permissionOverride.delete({ where: { id: overrideId } });
    await audit(tx, actor.userId, { action: "access.override.remove", entity: "user", entityId: o.userId, summary: `Removed exception “${PERMISSION_INDEX.get(o.permissionKey)?.label ?? o.permissionKey}” for ${o.user.name}` });
  });
}

export async function updateRolePermissions(actor: Actor, roleId: string, keys: string[]) {
  actor.require("access.roles.manage");
  const role = await db.role.findUnique({ where: { id: roleId }, include: { permissions: true } });
  if (!role) throw new NotFoundError("Role");
  const next: string[] = [...new Set(keys.filter(isPermission))];
  const current = role.permissions.map((p) => p.permissionKey);
  assertCanEditRolePermissions({
    actorIsSuperAdmin: actor.access.isSuperAdmin,
    holds: (k: string) => actor.access.global.has(k as Permission),
    roleKey: role.key,
    locked: role.locked,
    current,
    next,
  });
  const added = next.filter((k) => !current.includes(k));
  const removed = current.filter((k) => !next.includes(k));
  if (!added.length && !removed.length) return;
  await db.$transaction(async (tx) => {
    await tx.rolePermission.deleteMany({ where: { roleId, permissionKey: { in: removed } } });
    if (added.length) await tx.rolePermission.createMany({ data: added.map((permissionKey) => ({ roleId, permissionKey })) });
    await audit(tx, actor.userId, { action: "access.role.update", entity: "role", entityId: roleId, summary: `Changed what ${role.name} can do (+${added.length} / −${removed.length})`, data: { added, removed } });
  });
}

const roleInput = z.object({
  name: reqStr("Name", 60),
  description: z.string().trim().max(300).optional(),
  scope: z.enum(["GLOBAL", "PROJECT"]),
});

export async function createRole(actor: Actor, raw: Record<string, unknown>) {
  actor.require("access.roles.manage");
  const input = roleInput.parse(raw);
  const key = input.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") + "_" + Date.now().toString(36).slice(-4);
  return db.$transaction(async (tx) => {
    const role = await tx.role.create({ data: { key, name: input.name, description: input.description, scope: input.scope } });
    await audit(tx, actor.userId, { action: "access.role.create", entity: "role", entityId: role.id, summary: `Created role ${role.name}` });
    return role;
  });
}

export async function deleteRole(actor: Actor, roleId: string) {
  actor.require("access.roles.manage");
  const role = await db.role.findUnique({ where: { id: roleId }, include: { _count: { select: { assignments: true, members: true } } } });
  if (!role) throw new NotFoundError("Role");
  if (role.isSystem) throw new AppError("Built-in roles can't be deleted. Change what they can do instead.");
  if (role._count.assignments || role._count.members) throw new AppError("Remove this role from everyone first.", "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.role.delete({ where: { id: roleId } });
    await audit(tx, actor.userId, { action: "access.role.delete", entity: "role", entityId: roleId, summary: `Deleted role ${role.name}` });
  });
}
