import { describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, DEFAULT_ROLES, PERMISSION_INDEX, isPermission } from "@/platform/authz/catalogue";
import { hasAnywhere, hasPermission, resolveAccess, type AccessFacts } from "@/platform/authz/engine";

const P1 = "project-1";
const P2 = "project-2";
const facts = (f: Partial<AccessFacts>): AccessFacts => ({ isCeo: false, globalRolePermissions: [], projectRoles: [], overrides: [], ...f });

describe("permission catalogue", () => {
  it("has unique keys and every seeded role uses only real permissions", () => {
    expect(new Set(ALL_PERMISSIONS).size).toBe(ALL_PERMISSIONS.length);
    for (const r of DEFAULT_ROLES) {
      if (r.permissions === "ALL") continue;
      for (const p of r.permissions) expect(isPermission(p), `${r.key}: ${p}`).toBe(true);
    }
  });
  it("rejects unknown keys", () => {
    expect(isPermission("tickets.approve")).toBe(true);
    expect(isPermission("tickets.nuke")).toBe(false);
    expect(PERMISSION_INDEX.get("tickets.approve")?.projectScoped).toBe(true);
  });
});

describe("resolveAccess / hasPermission", () => {
  it("gives the CEO everything, everywhere, and DENY overrides can't take it away", () => {
    const a = resolveAccess(facts({ isCeo: true, overrides: [{ permissionKey: "finance.view", effect: "DENY", projectId: null }] }));
    for (const p of ALL_PERMISSIONS) expect(hasPermission(a, p)).toBe(true);
    expect(hasPermission(a, "finance.view", P1)).toBe(true);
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
