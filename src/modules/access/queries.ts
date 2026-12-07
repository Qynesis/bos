import "server-only";
import { db } from "@/platform/db";
import { loadAccess } from "@/platform/auth/actor";
import { ALL_PERMISSIONS, CEO_ROLE_KEY, type Permission } from "@/platform/authz/catalogue";
import { hasPermission } from "@/platform/authz/engine";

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
  const isCeo = assignments.some((a) => a.role.key === CEO_ROLE_KEY);
  const byPerm = new Map<string, string[]>();
  for (const a of assignments) {
    if (a.role.scope !== "GLOBAL") continue;
    for (const p of a.role.permissions) byPerm.set(p.permissionKey, [...(byPerm.get(p.permissionKey) ?? []), a.role.name]);
  }
  const grant = new Set(overrides.filter((o) => o.effect === "GRANT").map((o) => o.permissionKey));
  const deny = new Set(overrides.filter((o) => o.effect === "DENY").map((o) => o.permissionKey));
  const states = new Map<string, PermissionState>();
  for (const key of ALL_PERMISSIONS) {
    if (isCeo) {
      states.set(key, { key, has: true, via: "CEO", blocked: false });
      continue;
    }
    const roles = byPerm.get(key) ?? [];
    const blocked = deny.has(key);
    const via = roles.length ? roles.join(", ") : grant.has(key) ? "Exception" : null;
    states.set(key, { key, has: !blocked && Boolean(via), via, blocked });
  }
  return { isCeo, states };
}

export async function globalRoles() {
  return db.role.findMany({ where: { scope: "GLOBAL" }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, key: true, name: true, description: true } });
}
