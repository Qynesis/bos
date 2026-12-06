import { CEO_ROLE_KEY, HR_ROLE_KEY } from "@/platform/authz/catalogue";
import { ForbiddenError, AppError } from "@/platform/errors";

/**
 * Who may give a role (docs/04-access-control.md → Assignment rules):
 * - The CEO may give any role (including HR and CEO).
 * - HR may give the CEO role (explicit company rule) and any role whose permissions they hold themselves.
 * - Anyone else with access.assign may only give roles whose permissions they hold (no privilege escalation).
 * - The HR role can be given only by the CEO or HR.
 */
export function assertCanGrantRole(input: {
  actorIsCeo: boolean;
  actorRoleKeys: string[];
  holds: (permission: string) => boolean;
  role: { key: string; permissions: string[] };
}) {
  if (input.actorIsCeo) return;
  const isHr = input.actorRoleKeys.includes(HR_ROLE_KEY);
  if (input.role.key === CEO_ROLE_KEY) {
    if (isHr) return;
    throw new ForbiddenError("Only the CEO or HR can make someone CEO.");
  }
  if (input.role.key === HR_ROLE_KEY && !isHr) throw new ForbiddenError("Only the CEO or HR can give the HR role.");
  const missing = input.role.permissions.filter((p) => !input.holds(p));
  if (missing.length) throw new ForbiddenError(`You can only give roles whose access you have yourself (${missing.length} permission${missing.length > 1 ? "s" : ""} missing).`);
}

/** Editing a role: the CEO role is locked; non-CEOs may only add permissions they hold (removing is always allowed). */
export function assertCanEditRolePermissions(input: {
  actorIsCeo: boolean;
  holds: (permission: string) => boolean;
  locked: boolean;
  current: string[];
  next: string[];
}) {
  if (input.locked) throw new AppError("The CEO role always holds every permission and can't be edited.");
  if (input.actorIsCeo) return;
  const added = input.next.filter((k) => !input.current.includes(k));
  const notHeld = added.filter((k) => !input.holds(k));
  if (notHeld.length) throw new ForbiddenError("You can only add permissions you have yourself.");
}
