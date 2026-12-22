import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/platform/db";
import { buildActor, type Actor } from "@/platform/auth/actor";
import { resolveAccess } from "@/platform/authz/engine";
import { ALL_PERMISSIONS, CEO_ONLY, DEFAULT_ROLES } from "@/platform/authz/catalogue";
import { addMember, createProject, updateProject } from "@/modules/projects/service";
import { getProject, listProjects } from "@/modules/projects/queries";
import { clientOptions, listClients } from "@/modules/clients/queries";
import { getPerson } from "@/modules/employees/queries";
import { openTicket } from "@/modules/work/tickets-service";
import { listTickets } from "@/modules/work/tickets-queries";
import { makeUser, wipe } from "./helpers";

const perms = (key: string) => {
  const r = DEFAULT_ROLES.find((x) => x.key === key)!;
  return r.permissions === "ALL" ? [...ALL_PERMISSIONS] : [...r.permissions];
};

type Person = Actor & { employeeId: string };
async function hire(name: string, roleKey: string): Promise<Person> {
  const user = await makeUser(name);
  const employee = await db.employee.create({ data: { code: `E-${randomUUID().slice(0, 8)}`, fullName: name, workEmail: user.email, userId: user.id } });
  return buildActor(user, employee.id, resolveAccess({ isSuperAdmin: false, globalRolePermissions: [perms(roleKey)], projectRoles: [], overrides: [] })) as Person;
}
/** The same person as the app sees them after being put on projects. */
async function reload(p: Person, roleKey: string): Promise<Person> {
  const rows = await db.projectMember.findMany({ where: { employeeId: p.employeeId, removedAt: null }, select: { projectId: true, role: { select: { key: true } } } });
  const projectRoles = rows.map((r) => ({ projectId: r.projectId, permissions: perms(r.role.key) }));
  const user = await db.user.findUniqueOrThrow({ where: { id: p.userId } });
  return buildActor(user, p.employeeId, resolveAccess({ isSuperAdmin: false, globalRolePermissions: [perms(roleKey)], projectRoles, overrides: [] })) as Person;
}

let ceo: Person;
let manager: Person;
let staff: Person;
let ours: string;
let theirs: string;
let clientId: string;

beforeAll(async () => {
  await wipe();
  await db.sequence.create({ data: { key: "PROJECT", format: "P-{YYYY}-{N}", padding: 3, nextValue: 1 } });
  for (const key of ["project_manager", "team_member"]) await db.role.create({ data: { key, name: key, scope: "PROJECT", permissions: { create: perms(key).map((permissionKey) => ({ permissionKey })) } } });
  [ceo, manager, staff] = [await hire("Ceo", "ceo"), await hire("Manager", "manager"), await hire("Staff", "staff")];
  clientId = (await db.client.create({ data: { code: "C-1", kind: "ORGANIZATION", name: "Ovi", phone: "+8801700000000", email: "ovi@example.com" } })).id;
  ours = (await createProject(ceo, { kind: "CLIENT", name: "Ship Breaking Website", clientId, status: "ACTIVE" })).id;
  theirs = (await createProject(ceo, { kind: "INTERNAL", name: "Qynpos", status: "ACTIVE", code: "QYNPOS" })).id;
  const pm = await db.role.findUniqueOrThrow({ where: { key: "project_manager" } });
  await addMember(ceo, ours, { employeeId: manager.employeeId, roleId: pm.id });
  manager = await reload(manager, "manager");
});
afterAll(() => db.$disconnect());

describe("only the CEO sees clients, money and every project", () => {
  it("shows other people only the projects they are on", async () => {
    expect((await listProjects(ceo)).map((p) => p.name).sort()).toEqual(["Qynpos", "Ship Breaking Website"]);
    expect((await listProjects(manager)).map((p) => p.name)).toEqual(["Ship Breaking Website"]);
    expect(await listProjects(staff)).toEqual([]);
    expect(await getProject(manager, theirs)).toBeNull();
    expect(await getProject(staff, ours)).toBeNull();
  });

  it("gives members the client's name, not their contacts, and no money", async () => {
    const p = (await getProject(manager, ours))!;
    expect(p.client).toMatchObject({ name: "Ovi", phone: null, email: null, whatsapp: null });
    expect(p).toMatchObject({ canSeeClient: false, canSeeMoney: false, contractMinor: null });
    expect((await getProject(ceo, ours))!.client).toMatchObject({ phone: "+8801700000000", email: "ovi@example.com" });
    for (const k of ["clients.view", "finance.view", "documents.view", "projects.financials.view"] as const) expect(manager.can(k, ours), k).toBe(false);
    await expect(listClients(manager)).rejects.toThrow();
    expect(await clientOptions(manager)).toEqual([]);
    expect(await clientOptions(ceo)).toHaveLength(1);
  });

  it("lets a member edit the project but not change its client", async () => {
    const base = { kind: "CLIENT" as const, name: "Ship Breaking Website + ERP", status: "ACTIVE" as const };
    expect(await updateProject(manager, ours, { ...base, clientId })).toMatchObject({ name: "Ship Breaking Website + ERP", clientId });
    const other = (await db.client.create({ data: { code: "C-2", kind: "ORGANIZATION", name: "Other" } })).id;
    await expect(updateProject(manager, ours, { ...base, clientId: other })).rejects.toThrow(/client/);
  });

  it("asks for approvals only on the projects someone is on", async () => {
    await openTicket(ceo, { projectId: ours, title: "Fix the header" });
    await openTicket(ceo, { projectId: theirs, title: "Price list" });
    // Tickets the CEO opens are approved by them; open ones are what wait for approval.
    await db.ticket.updateMany({ data: { status: "OPEN", responsibleId: null } });
    expect((await listTickets(manager, { view: "approvals" })).map((t) => t.title)).toEqual(["Fix the header"]);
    expect((await listTickets(ceo, { view: "approvals" })).map((t) => t.title).sort()).toEqual(["Fix the header", "Price list"]);
  });

  it("lists on a colleague's profile only the projects the viewer is on", async () => {
    const member = await db.role.findUniqueOrThrow({ where: { key: "team_member" } });
    await addMember(ceo, theirs, { employeeId: manager.employeeId, roleId: member.id });
    expect((await getPerson(staff, manager.employeeId))!.projects).toEqual([]);
    expect((await getPerson(ceo, manager.employeeId))!.projects).toHaveLength(2);
    expect((await getPerson(await reload(manager, "manager"), manager.employeeId))!.projects).toHaveLength(2);
  });

  it("takes the CEO-only permissions away from existing roles when deployed, and records it", async () => {
    const sql = readFileSync("prisma/migrations/20261222120000_ceo_only_access/migration.sql", "utf8");
    const give = (key: string, keys: string[]) => db.role.create({ data: { key, name: key, permissions: { create: keys.map((permissionKey) => ({ permissionKey })) } } });
    const old = await give(`old-manager-${randomUUID().slice(0, 6)}`, ["projects.view_all", "finance.view", "clients.view", "tickets.create"]);
    const ceoRole = (await db.role.findUnique({ where: { key: "ceo" } })) ?? (await give("ceo", ["finance.view", "clients.view"]));
    await db.$executeRawUnsafe(sql);
    expect((await db.rolePermission.findMany({ where: { roleId: old.id } })).map((r) => r.permissionKey)).toEqual(["tickets.create"]);
    expect(await db.rolePermission.count({ where: { roleId: ceoRole.id } })).toBeGreaterThan(0);
    const log = await db.auditLog.findFirstOrThrow({ where: { entityId: old.id, action: "access.role.update" } });
    expect(log.data).toEqual({ added: [], removed: ["clients.view", "finance.view", "projects.view_all"] });
    expect(CEO_ONLY.every((k) => sql.includes(`'${k}'`))).toBe(true);
  });
});
