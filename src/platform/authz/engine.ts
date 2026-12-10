import { ALL_PERMISSIONS, isPermission, type Permission } from "./catalogue";

/** Raw access facts for one user, as loaded from the database. Pure input, so the rules are unit-testable. */
export type AccessFacts = {
  isSuperAdmin: boolean;
  globalRolePermissions: string[][];
  projectRoles: { projectId: string; permissions: string[] }[];
  overrides: { permissionKey: string; effect: "GRANT" | "DENY"; projectId: string | null }[];
};

export type EffectiveAccess = {
  isSuperAdmin: boolean;
  global: ReadonlySet<Permission>;
  projects: ReadonlyMap<string, ReadonlySet<Permission>>;
  /** Projects the person is a member of (any project role). */
  memberProjectIds: ReadonlySet<string>;
  /** Project-level DENY overrides; they beat company-wide grants for that project. */
  projectDenies: ReadonlyMap<string, ReadonlySet<string>>;
};

/**
 * Effective permissions = global roles ∪ project roles (per project) ∪ GRANT overrides − DENY overrides.
 * DENY always wins over roles and grants at the same or wider scope. The super admin holds everything and cannot be denied.
 */
export function resolveAccess(facts: AccessFacts): EffectiveAccess {
  const memberProjectIds = new Set(facts.projectRoles.map((p) => p.projectId));
  if (facts.isSuperAdmin) {
    const all = new Set<Permission>(ALL_PERMISSIONS);
    return { isSuperAdmin: true, global: all, projects: new Map(), memberProjectIds, projectDenies: new Map() };
  }

  const global = new Set<Permission>();
  for (const perms of facts.globalRolePermissions) for (const p of perms) if (isPermission(p)) global.add(p);

  const projects = new Map<string, Set<Permission>>();
  const forProject = (id: string) => {
    let s = projects.get(id);
    if (!s) projects.set(id, (s = new Set()));
    return s;
  };
  for (const pr of facts.projectRoles) {
    const s = forProject(pr.projectId);
    for (const p of pr.permissions) if (isPermission(p)) s.add(p);
  }

  for (const o of facts.overrides) {
    if (!isPermission(o.permissionKey) || o.effect !== "GRANT") continue;
    if (o.projectId) forProject(o.projectId).add(o.permissionKey);
    else global.add(o.permissionKey);
  }
  for (const o of facts.overrides) {
    if (!isPermission(o.permissionKey) || o.effect !== "DENY") continue;
    if (o.projectId) {
      projects.get(o.projectId)?.delete(o.permissionKey);
    } else {
      global.delete(o.permissionKey);
      for (const s of projects.values()) s.delete(o.permissionKey);
    }
  }
  const projectDenies = new Map<string, Set<string>>();
  for (const o of facts.overrides) {
    if (o.effect === "DENY" && o.projectId) {
      let s = projectDenies.get(o.projectId);
      if (!s) projectDenies.set(o.projectId, (s = new Set()));
      s.add(o.permissionKey);
    }
  }
  return { isSuperAdmin: false, global, projects, memberProjectIds, projectDenies };
}

/** Can this person do `permission` — company-wide, or on the given project? */
export function hasPermission(access: EffectiveAccess, permission: Permission, projectId?: string | null): boolean {
  if (access.isSuperAdmin) return true;
  if (projectId && access.projectDenies.get(projectId)?.has(permission)) return false;
  if (access.global.has(permission)) return true;
  if (projectId) return access.projects.get(projectId)?.has(permission) ?? false;
  return false;
}

/** Does the person hold this permission on at least one project (or company-wide)? Used to show navigation. */
export function hasAnywhere(access: EffectiveAccess, permission: Permission): boolean {
  if (hasPermission(access, permission)) return true;
  for (const s of access.projects.values()) if (s.has(permission)) return true;
  return false;
}
