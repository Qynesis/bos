import "server-only";
import { db } from "@/platform/db";
import { loadAccess } from "@/platform/auth/actor";
import { ALL_PERMISSIONS, CEO_ROLE_KEY, SUPERADMIN_ROLE_KEY, type Permission } from "@/platform/authz/catalogue";
import { hasPermission } from "@/platform/authz/engine";
import { NOT_SUPER_ADMIN } from "@/platform/authz/hidden";
import type { Actor } from "@/platform/auth/actor";

/**
 * Active users who hold `permission` (company-wide, or on `projectId`). Evaluates each candidate with the same
 * engine as requests, so overrides and denies are respected. Fine for a company-sized user base.
 */
export async function usersWithPermission(permission: Permission, projectId?: string | null): Promise<string[]> {
  const candidates = await db.user.findMany({
    where: {
      disabledAt: null,
      OR: [
        { roleAssignments: { some: {} } },
        { overrides: { some: { permissionKey: permission, effect: "GRANT" } } },
        ...(projectId ? [{ employee: { projectMembers: { some: { projectId, removedAt: null } } } }] : []),
      ],
    },
    select: { id: true },
  });
  const out: string[] = [];
  for (const u of candidates) {
    const access = await loadAccess(u.id);
    if (hasPermission(access, permission, projectId)) out.push(u.id);
  }
  return out;
}

export type PermissionState = { key: string; has: boolean; via: string | null; blocked: boolean };

/** Company-wide permissions of one person and where each comes from (roles, exceptions). */
export async function accessBreakdown(userId: string) {
  const [assignments, overrides] = await Promise.all([
    db.roleAssignment.findMany({ where: { userId }, include: { role: { include: { permissions: true } } } }),
    db.permissionOverride.findMany({ where: { userId, projectId: null } }),
  ]);
  const isSuperAdmin = assignments.some((a) => a.role.key === SUPERADMIN_ROLE_KEY);
  const byPerm = new Map<string, string[]>();
  for (const a of assignments) {
    if (a.role.scope !== "GLOBAL") continue;
    for (const p of a.role.permissions) byPerm.set(p.permissionKey, [...(byPerm.get(p.permissionKey) ?? []), a.role.name]);
  }
  const grant = new Set(overrides.filter((o) => o.effect === "GRANT").map((o) => o.permissionKey));
  const deny = new Set(overrides.filter((o) => o.effect === "DENY").map((o) => o.permissionKey));
  const states = new Map<string, PermissionState>();
  for (const key of ALL_PERMISSIONS) {
    if (isSuperAdmin) {
      states.set(key, { key, has: true, via: "Super admin", blocked: false });
      continue;
    }
    const roles = byPerm.get(key) ?? [];
    const blocked = deny.has(key);
    const via = roles.length ? roles.join(", ") : grant.has(key) ? "Exception" : null;
    states.set(key, { key, has: !blocked && Boolean(via), via, blocked });
  }
  return { isSuperAdmin, states };
}

export async function globalRoles() {
  return db.role.findMany({ where: { scope: "GLOBAL" }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, key: true, name: true, description: true } });
}

export async function listRoles() {
  const roles = await db.role.findMany({
    orderBy: [{ scope: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    include: {
      _count: { select: { permissions: true, assignments: { where: { user: { disabledAt: null } } }, members: { where: { removedAt: null } } } },
      assignments: { where: { user: { disabledAt: null } }, take: 6, select: { user: { select: { name: true } } } },
    },
  });
  return roles.map((r) => ({
    id: r.id,
    key: r.key,
    name: r.name,
    description: r.description,
    scope: r.scope,
    isSystem: r.isSystem,
    locked: r.locked,
    permissions: r.locked ? ALL_PERMISSIONS.length : r._count.permissions,
    people: r.scope === "GLOBAL" ? r._count.assignments : r._count.members,
    names: r.assignments.map((a) => a.user.name),
  }));
}

export async function getRole(id: string) {
  const r = await db.role.findUnique({
    where: { id },
    include: {
      permissions: true,
      assignments: { orderBy: { createdAt: "asc" }, select: { createdAt: true, user: { select: { id: true, name: true, disabledAt: true, employee: { select: { id: true } } } } } },
      members: { where: { removedAt: null }, orderBy: { createdAt: "desc" }, select: { employee: { select: { id: true, fullName: true } }, project: { select: { id: true, code: true, name: true } } } },
    },
  });
  if (!r) return null;
  return {
    id: r.id,
    key: r.key,
    name: r.name,
    description: r.description,
    scope: r.scope,
    isSystem: r.isSystem,
    locked: r.locked,
    permissions: r.locked ? [...ALL_PERMISSIONS] : r.permissions.map((p) => p.permissionKey),
    holders: r.assignments.map((a) => ({ userId: a.user.id, name: a.user.name, employeeId: a.user.employee?.id ?? null, disabled: Boolean(a.user.disabledAt), since: a.createdAt })),
    members: r.members.map((m) => ({ employeeId: m.employee.id, name: m.employee.fullName, project: m.project })),
  };
}

/** Everyone with an account: roles, exceptions, sign-in state. Super admins only for another super admin. */
export async function accessPeople(viewer: Actor) {
  const users = await db.user.findMany({
    where: viewer.access.isSuperAdmin ? {} : NOT_SUPER_ADMIN,
    orderBy: [{ disabledAt: { sort: "asc", nulls: "first" } }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      disabledAt: true,
      twoFactorEnabled: true,
      employee: { select: { id: true, code: true, designation: { select: { name: true } } } },
      roleAssignments: { select: { role: { select: { name: true, key: true } } } },
      overrides: { select: { effect: true } },
      sessions: { orderBy: { updatedAt: "desc" }, take: 1, select: { updatedAt: true } },
    },
  });
  return users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    disabled: Boolean(u.disabledAt),
    twoFactor: u.twoFactorEnabled,
    employeeId: u.employee?.id ?? null,
    code: u.employee?.code ?? null,
    designation: u.employee?.designation?.name ?? null,
    roles: u.roleAssignments.map((r) => r.role.name),
    isSuperAdmin: u.roleAssignments.some((r) => r.role.key === SUPERADMIN_ROLE_KEY),
    isCeo: u.roleAssignments.some((r) => r.role.key === CEO_ROLE_KEY),
    grants: u.overrides.filter((o) => o.effect === "GRANT").length,
    denies: u.overrides.filter((o) => o.effect === "DENY").length,
    lastSeen: u.sessions[0]?.updatedAt ?? null,
  }));
}
