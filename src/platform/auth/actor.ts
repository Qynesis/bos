import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { db } from "@/platform/db";
import { SUPERADMIN_ROLE_KEY, type Permission } from "@/platform/authz/catalogue";
import { hasAnywhere, hasPermission, resolveAccess, type EffectiveAccess } from "@/platform/authz/engine";
import { ForbiddenError } from "@/platform/errors";

/** The signed-in staff member performing an action, with their effective permissions. Passed into every use case. */
export type Actor = {
  userId: string;
  name: string;
  email: string;
  employeeId: string | null;
  access: EffectiveAccess;
  can: (permission: Permission, projectId?: string | null) => boolean;
  canAnywhere: (permission: Permission) => boolean;
  require: (permission: Permission, projectId?: string | null) => void;
};

export async function loadAccess(userId: string): Promise<EffectiveAccess> {
  const [assignments, members, overrides] = await Promise.all([
    db.roleAssignment.findMany({ where: { userId }, include: { role: { include: { permissions: true } } } }),
    db.projectMember.findMany({
      where: { removedAt: null, employee: { userId } },
      include: { role: { include: { permissions: true } } },
    }),
    db.permissionOverride.findMany({ where: { userId } }),
  ]);
  return resolveAccess({
    isSuperAdmin: assignments.some((a) => a.role.key === SUPERADMIN_ROLE_KEY),
    globalRolePermissions: assignments.filter((a) => a.role.scope === "GLOBAL").map((a) => a.role.permissions.map((p) => p.permissionKey)),
    projectRoles: members.map((m) => ({ projectId: m.projectId, permissions: m.role.permissions.map((p) => p.permissionKey) })),
    overrides: overrides.map((o) => ({ permissionKey: o.permissionKey, effect: o.effect, projectId: o.projectId })),
  });
}

export function buildActor(user: { id: string; name: string; email: string }, employeeId: string | null, access: EffectiveAccess): Actor {
  const can = (p: Permission, projectId?: string | null) => hasPermission(access, p, projectId);
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    employeeId,
    access,
    can,
    canAnywhere: (p) => hasAnywhere(access, p),
    require: (p, projectId) => {
      if (!can(p, projectId)) throw new ForbiddenError();
    },
  };
}

/** Current actor for this request (memoized per request), or null when signed out. */
export const getActor = cache(async (): Promise<Actor | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const [employee, user] = await Promise.all([
    db.employee.findUnique({ where: { userId: session.user.id }, select: { id: true } }),
    db.user.findUnique({ where: { id: session.user.id }, select: { disabledAt: true } }),
  ]);
  if (!user || user.disabledAt) return null;
  const access = await loadAccess(session.user.id);
  return buildActor(session.user, employee?.id ?? null, access);
});

/** For pages: redirect to sign-in when signed out. */
export async function requireActor(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect("/login");
  return actor;
}

/** For pages: render 403 unless the actor holds the permission. */
export async function requirePagePermission(permission: Permission, projectId?: string): Promise<Actor> {
  const actor = await requireActor();
  if (!actor.can(permission, projectId)) redirect("/manage/forbidden");
  return actor;
}
