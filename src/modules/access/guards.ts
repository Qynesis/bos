import { CEO_ROLE_KEY, HR_ROLE_KEY, SUPERADMIN_ROLE_KEY } from "@/platform/authz/catalogue";
import { ForbiddenError, AppError } from "@/platform/errors";

/** Roles only the super admin may give, take away or (for CEO) edit. */
export const OWNER_ONLY_ROLE_KEYS: readonly string[] = [SUPERADMIN_ROLE_KEY, CEO_ROLE_KEY];

/**
 * Who may give a role (docs/04-access-control.md → Assignment rules):
 * - The super admin may give any role. Only the super admin may make someone super admin or CEO.
 * - The HR role can be given only by the super admin, a CEO or HR.
 * - Anyone else with access.assign may only give roles whose permissions they hold (no privilege escalation).
 */
export function assertCanGrantRole(input: {
  actorIsSuperAdmin: boolean;
  actorRoleKeys: string[];
  holds: (permission: string) => boolean;
  role: { key: string; permissions: string[] };
}) {
  if (input.actorIsSuperAdmin) return;
  if (input.role.key === SUPERADMIN_ROLE_KEY) throw new ForbiddenError("You can't give this role.");
  if (input.role.key === CEO_ROLE_KEY) throw new ForbiddenError("You can't make someone CEO.");
  if (input.role.key === HR_ROLE_KEY && !input.actorRoleKeys.some((k) => k === HR_ROLE_KEY || k === CEO_ROLE_KEY))
    throw new ForbiddenError("Only a CEO or HR can give the HR role.");
  const missing = input.role.permissions.filter((p) => !input.holds(p));
  if (missing.length) throw new ForbiddenError(`You can only give roles whose access you have yourself (${missing.length} permission${missing.length > 1 ? "s" : ""} missing).`);
}

/** Taking a role away: super admin and CEO only by the super admin; HR by the super admin, a CEO or HR. */
export function assertCanRemoveRole(input: { actorIsSuperAdmin: boolean; actorRoleKeys: string[]; roleKey: string }) {
  if (input.actorIsSuperAdmin) return;
  if (OWNER_ONLY_ROLE_KEYS.includes(input.roleKey)) throw new ForbiddenError("You can't change who holds this role.");
  if (input.roleKey === HR_ROLE_KEY && !input.actorRoleKeys.some((k) => k === HR_ROLE_KEY || k === CEO_ROLE_KEY))
    throw new ForbiddenError("Only a CEO or HR can change who is HR.");
}

/**
 * Editing a role: the super admin role is locked; the CEO role only the super admin may change;
 * anyone else may only add permissions they hold (removing is always allowed).
 */
export function assertCanEditRolePermissions(input: {
  actorIsSuperAdmin: boolean;
  holds: (permission: string) => boolean;
  roleKey: string;
  locked: boolean;
  current: string[];
  next: string[];
}) {
  if (input.locked) throw new AppError("The super admin role always holds every permission and can't be edited.");
  if (input.actorIsSuperAdmin) return;
  if (input.roleKey === CEO_ROLE_KEY) throw new ForbiddenError("You can't change what the CEO can do.");
  const added = input.next.filter((k) => !input.current.includes(k));
  const notHeld = added.filter((k) => !input.holds(k));
  if (notHeld.length) throw new ForbiddenError("You can only add permissions you have yourself.");
}

/** Per-person exceptions: none for a super admin (they hold everything); for a CEO only the super admin may set them. */
export function assertCanSetException(input: { actorIsSuperAdmin: boolean; targetRoleKeys: string[] }) {
  if (input.targetRoleKeys.includes(SUPERADMIN_ROLE_KEY)) throw new AppError("The super admin holds every permission; per-person changes don't apply.");
  if (input.targetRoleKeys.includes(CEO_ROLE_KEY) && !input.actorIsSuperAdmin) throw new ForbiddenError("You can't change what a CEO can do.");
}
