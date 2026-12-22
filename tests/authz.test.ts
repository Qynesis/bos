import { describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, CEO_ONLY, DEFAULT_ROLES, PERMISSION_INDEX, isPermission } from "@/platform/authz/catalogue";
import { hasAnywhere, hasPermission, resolveAccess, type AccessFacts } from "@/platform/authz/engine";
import { assertCanEditRolePermissions, assertCanGrantRole, assertCanRemoveRole, assertCanSetException } from "@/modules/access/guards";

const P1 = "project-1";
const P2 = "project-2";
const facts = (f: Partial<AccessFacts>): AccessFacts => ({ isSuperAdmin: false, globalRolePermissions: [], projectRoles: [], overrides: [], ...f });

describe("permission catalogue", () => {
  it("has unique keys and every seeded role uses only real permissions", () => {
    expect(new Set(ALL_PERMISSIONS).size).toBe(ALL_PERMISSIONS.length);
    for (const r of DEFAULT_ROLES) {
      if (r.permissions === "ALL") continue;
      for (const p of r.permissions) expect(isPermission(p), `${r.key}: ${p}`).toBe(true);
    }
  });
  it("keeps clients, money and every project for the CEO and the super admin", () => {
    for (const r of DEFAULT_ROLES) {
      if (r.permissions === "ALL") {
        expect(["superadmin", "ceo"]).toContain(r.key);
        continue;
      }
      expect(r.permissions.filter((p) => CEO_ONLY.includes(p)), r.key).toEqual([]);
    }
    for (const p of CEO_ONLY) expect(isPermission(p), p).toBe(true);
  });
  it("rejects unknown keys", () => {
    expect(isPermission("tickets.approve")).toBe(true);
    expect(isPermission("tickets.nuke")).toBe(false);
    expect(PERMISSION_INDEX.get("tickets.approve")?.projectScoped).toBe(true);
  });
});

describe("resolveAccess / hasPermission", () => {
  it("gives the super admin everything, everywhere, and DENY overrides can't take it away", () => {
    const a = resolveAccess(facts({ isSuperAdmin: true, overrides: [{ permissionKey: "finance.view", effect: "DENY", projectId: null }] }));
    for (const p of ALL_PERMISSIONS) expect(hasPermission(a, p)).toBe(true);
    expect(hasPermission(a, "finance.view", P1)).toBe(true);
  });

  it("treats the CEO as an ordinary role the super admin can trim", () => {
    const ceo = DEFAULT_ROLES.find((r) => r.key === "ceo");
    expect(ceo?.permissions).toBe("ALL");
    expect(ceo?.locked).toBeFalsy();
    const a = resolveAccess(facts({ globalRolePermissions: [ALL_PERMISSIONS.filter((p) => p !== "finance.view")], overrides: [{ permissionKey: "audit.view", effect: "DENY", projectId: null }] }));
    expect(hasPermission(a, "finance.view")).toBe(false);
    expect(hasPermission(a, "audit.view")).toBe(false);
    expect(hasPermission(a, "projects.create")).toBe(true);
  });

  it("starts with nothing", () => {
    const a = resolveAccess(facts({}));
    expect(hasPermission(a, "tickets.create")).toBe(false);
    expect(hasPermission(a, "tickets.create", P1)).toBe(false);
    expect(hasAnywhere(a, "tickets.create")).toBe(false);
  });

  it("applies global roles company-wide and on every project", () => {
    const a = resolveAccess(facts({ globalRolePermissions: [["finance.view"], ["tickets.view_all"]] }));
    expect(hasPermission(a, "finance.view")).toBe(true);
    expect(hasPermission(a, "tickets.view_all", P1)).toBe(true);
  });

  it("keeps project roles inside their project", () => {
    const a = resolveAccess(facts({ projectRoles: [{ projectId: P1, permissions: ["tickets.approve"] }] }));
    expect(hasPermission(a, "tickets.approve", P1)).toBe(true);
    expect(hasPermission(a, "tickets.approve", P2)).toBe(false);
    expect(hasPermission(a, "tickets.approve")).toBe(false);
    expect(hasAnywhere(a, "tickets.approve")).toBe(true);
    expect(a.memberProjectIds.has(P1)).toBe(true);
  });

  it("ignores unknown permission keys from the database", () => {
    const a = resolveAccess(facts({ globalRolePermissions: [["made.up"]], overrides: [{ permissionKey: "also.made.up", effect: "GRANT", projectId: null }] }));
    expect([...a.global]).toEqual([]);
  });

  it("adds GRANT overrides at their scope", () => {
    const a = resolveAccess(
      facts({
        overrides: [
          { permissionKey: "finance.view", effect: "GRANT", projectId: null },
          { permissionKey: "tickets.approve", effect: "GRANT", projectId: P2 },
        ],
      }),
    );
    expect(hasPermission(a, "finance.view")).toBe(true);
    expect(hasPermission(a, "tickets.approve", P2)).toBe(true);
    expect(hasPermission(a, "tickets.approve", P1)).toBe(false);
  });

  it("lets a global DENY beat roles and grants everywhere", () => {
    const a = resolveAccess(
      facts({
        globalRolePermissions: [["tickets.approve"]],
        projectRoles: [{ projectId: P1, permissions: ["tickets.approve"] }],
        overrides: [
          { permissionKey: "tickets.approve", effect: "GRANT", projectId: P2 },
          { permissionKey: "tickets.approve", effect: "DENY", projectId: null },
        ],
      }),
    );
    expect(hasPermission(a, "tickets.approve")).toBe(false);
    expect(hasPermission(a, "tickets.approve", P1)).toBe(false);
    expect(hasPermission(a, "tickets.approve", P2)).toBe(false);
    expect(hasAnywhere(a, "tickets.approve")).toBe(false);
  });

  it("lets a project DENY beat a company-wide role on that project only", () => {
    const a = resolveAccess(
      facts({
        globalRolePermissions: [["documents.view"]],
        overrides: [{ permissionKey: "documents.view", effect: "DENY", projectId: P1 }],
      }),
    );
    expect(hasPermission(a, "documents.view", P1)).toBe(false);
    expect(hasPermission(a, "documents.view", P2)).toBe(true);
    expect(hasPermission(a, "documents.view")).toBe(true);
  });

  it("lets a project DENY beat a project role and a project GRANT", () => {
    const a = resolveAccess(
      facts({
        projectRoles: [{ projectId: P1, permissions: ["tickets.create"] }],
        overrides: [
          { permissionKey: "tickets.create", effect: "DENY", projectId: P1 },
          { permissionKey: "tickets.create", effect: "GRANT", projectId: P1 },
        ],
      }),
    );
    expect(hasPermission(a, "tickets.create", P1)).toBe(false);
    expect(a.memberProjectIds.has(P1)).toBe(true);
  });
});

describe("super admin and CEO rules", () => {
  const holdsAll = () => true;
  it("lets only the super admin make someone super admin or CEO", () => {
    for (const key of ["superadmin", "ceo"]) {
      const role = { key, permissions: [...ALL_PERMISSIONS] };
      expect(() => assertCanGrantRole({ actorIsSuperAdmin: true, actorRoleKeys: ["superadmin"], holds: holdsAll, role })).not.toThrow();
      expect(() => assertCanGrantRole({ actorIsSuperAdmin: false, actorRoleKeys: ["ceo"], holds: holdsAll, role })).toThrow();
      expect(() => assertCanGrantRole({ actorIsSuperAdmin: false, actorRoleKeys: ["hr"], holds: holdsAll, role })).toThrow();
      expect(() => assertCanRemoveRole({ actorIsSuperAdmin: false, actorRoleKeys: ["ceo", "hr"], roleKey: key })).toThrow();
      expect(() => assertCanRemoveRole({ actorIsSuperAdmin: true, actorRoleKeys: [], roleKey: key })).not.toThrow();
    }
  });

  it("lets a CEO or HR give the HR role, but not someone who only holds its permissions", () => {
    const role = { key: "hr", permissions: ["employees.manage"] };
    expect(() => assertCanGrantRole({ actorIsSuperAdmin: false, actorRoleKeys: ["ceo"], holds: holdsAll, role })).not.toThrow();
    expect(() => assertCanGrantRole({ actorIsSuperAdmin: false, actorRoleKeys: ["hr"], holds: holdsAll, role })).not.toThrow();
    expect(() => assertCanGrantRole({ actorIsSuperAdmin: false, actorRoleKeys: ["manager"], holds: holdsAll, role })).toThrow();
  });

  it("lets only the super admin change the CEO role, and nobody the super admin role", () => {
    const base = { holds: holdsAll, current: [...ALL_PERMISSIONS], next: ALL_PERMISSIONS.filter((p) => p !== "finance.view") };
    expect(() => assertCanEditRolePermissions({ ...base, actorIsSuperAdmin: true, roleKey: "ceo", locked: false })).not.toThrow();
    expect(() => assertCanEditRolePermissions({ ...base, actorIsSuperAdmin: false, roleKey: "ceo", locked: false })).toThrow();
    expect(() => assertCanEditRolePermissions({ ...base, actorIsSuperAdmin: true, roleKey: "superadmin", locked: true })).toThrow();
    expect(() => assertCanEditRolePermissions({ ...base, actorIsSuperAdmin: false, roleKey: "manager", locked: false })).not.toThrow();
  });

  it("lets only the super admin set a CEO's exceptions, and nobody a super admin's", () => {
    expect(() => assertCanSetException({ actorIsSuperAdmin: true, targetRoleKeys: ["ceo"] })).not.toThrow();
    expect(() => assertCanSetException({ actorIsSuperAdmin: false, targetRoleKeys: ["ceo"] })).toThrow();
    expect(() => assertCanSetException({ actorIsSuperAdmin: true, targetRoleKeys: ["superadmin"] })).toThrow();
    expect(() => assertCanSetException({ actorIsSuperAdmin: false, targetRoleKeys: ["staff"] })).not.toThrow();
  });
});
