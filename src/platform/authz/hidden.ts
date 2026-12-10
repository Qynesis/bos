import "server-only";
import { db } from "@/platform/db";
import type { Prisma } from "@/generated/prisma/client";
import { SUPERADMIN_ROLE_KEY } from "./catalogue";
import type { EffectiveAccess } from "./engine";

/**
 * The super admin owns BOS from outside the company: only another super admin sees them. They have no staff
 * record (so People, pickers, teams and audiences never list them), and account lists, role pages and the
 * audit trail leave them out for everyone else.
 */
export const NOT_SUPER_ADMIN: Prisma.UserWhereInput = { roleAssignments: { none: { role: { key: SUPERADMIN_ROLE_KEY } } } };

/** Users this viewer must not see (the super admins, unless the viewer is one). */
export async function hiddenUserIds(viewer: { access: EffectiveAccess }): Promise<string[]> {
  if (viewer.access.isSuperAdmin) return [];
  const rows = await db.roleAssignment.findMany({ where: { role: { key: SUPERADMIN_ROLE_KEY } }, select: { userId: true } });
  return rows.map((r) => r.userId);
}
