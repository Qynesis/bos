import "server-only";
import { db } from "@/platform/db";
import { loadAccess } from "@/platform/auth/actor";
import type { Permission } from "@/platform/authz/catalogue";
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
