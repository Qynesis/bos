import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/platform/db";
import { buildActor, type Actor } from "@/platform/auth/actor";
import { resolveAccess } from "@/platform/authz/engine";
import { DEFAULT_ROLES, ALL_PERMISSIONS } from "@/platform/authz/catalogue";
import { createProject, changeProjectStatus, updateProject } from "@/modules/projects/service";
import { createDocument } from "@/modules/documents/service";
import { commentOnTicket, moveTicket, openTicket } from "@/modules/work/tickets-service";
import { latestReplies, listTickets } from "@/modules/work/tickets-queries";
import { makeUser, wipe } from "./helpers";

async function person(name: string, roleKey: string): Promise<Actor & { employeeId: string }> {
  const user = await makeUser(name);
  const employee = await db.employee.create({ data: { code: `E-${randomUUID().slice(0, 8)}`, fullName: name, workEmail: user.email, userId: user.id } });
  const role = DEFAULT_ROLES.find((r) => r.key === roleKey)!;
  const permissions = role.permissions === "ALL" ? [...ALL_PERMISSIONS] : [...role.permissions];
  return buildActor(user, employee.id, resolveAccess({ isSuperAdmin: false, globalRolePermissions: [permissions], projectRoles: [], overrides: [] })) as Actor & { employeeId: string };
}

let ceoA: Awaited<ReturnType<typeof person>>;
let ceoB: Awaited<ReturnType<typeof person>>;
let staff: Awaited<ReturnType<typeof person>>;
let clientId: string;

beforeAll(async () => {
  await wipe();
  await db.sequence.create({ data: { key: "PROJECT", format: "P-{YYYY}-{N}", padding: 3, nextValue: 1 } });
  [ceoA, ceoB, staff] = [await person("CEO A", "ceo"), await person("CEO B", "ceo"), await person("Staff", "staff")];
  clientId = (await db.client.create({ data: { code: "C-1", kind: "ORGANIZATION", name: "Client" } })).id;
});
afterAll(() => db.$disconnect());

describe("in-house products and team areas", () => {
  it("need no client and can have their own short code", async () => {
    const product = await createProject(ceoA, { kind: "INTERNAL", name: "Qynpos", status: "ACTIVE", code: "qynpos" });
    expect(product).toMatchObject({ kind: "INTERNAL", clientId: null, code: "QYNPOS" });
    expect(await db.channel.count({ where: { projectId: product.id } })).toBe(1);
    const area = await createProject(ceoA, { kind: "TEAM", name: "Marketing", status: "ACTIVE" });
    expect(area.code).toMatch(/^P-\d{4}-001$/);
    await expect(createProject(ceoA, { kind: "TEAM", name: "Other", status: "ACTIVE", code: "QYNPOS" })).rejects.toThrow(/already used/);
  });

  it("drop a client sent along with them, and client projects still need one", async () => {
    const p = await createProject(ceoA, { kind: "TEAM", name: "Sales", status: "ACTIVE", clientId });
    expect(p.clientId).toBeNull();
    await expect(createProject(ceoA, { kind: "CLIENT", name: "No client" })).rejects.toThrow();
    await expect(db.project.create({ data: { code: "X-1", name: "Bad", kind: "INTERNAL", clientId } })).rejects.toThrow(/projects_client_matches_kind/);
    await expect(db.project.create({ data: { code: "X-2", name: "Bad", kind: "CLIENT" } })).rejects.toThrow(/projects_client_matches_kind/);
  });

  it("don't use the sales statuses and don't take quotations", async () => {
    const p = await createProject(ceoA, { kind: "INTERNAL", name: "Qynpdf", status: "ACTIVE" });
    await expect(changeProjectStatus(ceoA, p.id, { status: "LEAD" })).rejects.toThrow(/client projects/);
    await expect(createDocument(ceoA, { kind: "QUOTATION", projectId: p.id })).rejects.toThrow(/client projects/);
  });

  it("can be switched from a client project only while it has no client paperwork", async () => {
    const plain = await createProject(ceoA, { kind: "CLIENT", name: "Qynmart", clientId });
    expect(await updateProject(ceoA, plain.id, { kind: "INTERNAL", name: "Qynmart", status: "ACTIVE" })).toMatchObject({ kind: "INTERNAL", clientId: null });
    const sold = await createProject(ceoA, { kind: "CLIENT", name: "Sold", clientId });
    await db.project.update({ where: { id: sold.id }, data: { contractMinor: 1000n } });
    await expect(updateProject(ceoA, sold.id, { kind: "INTERNAL", name: "Sold", status: "ACTIVE" })).rejects.toThrow(/stays a client project/);
  });
});

describe("delegating work", () => {
  let projectId: string;
  beforeAll(async () => {
    projectId = (await createProject(ceoA, { kind: "TEAM", name: "Campaigns", status: "ACTIVE", code: "CAMP" })).id;
  });

  it("lets one CEO open a ticket for another, and follow it to done", async () => {
    const t = await openTicket(ceoA, { projectId, title: "December campaign", assigneeIds: [ceoB.employeeId, staff.employeeId] });
    expect(t).toMatchObject({ status: "APPROVED", responsibleId: ceoA.userId });
    expect((await listTickets(ceoB, { view: "mine" })).map((x) => x.id)).toContain(t.id);
    expect((await listTickets(ceoA, { view: "delegated" })).map((x) => x.id)).toEqual([t.id]);
    expect(await listTickets(ceoB, { view: "delegated" })).toHaveLength(0);

    await moveTicket(ceoB, t.id, "IN_PROGRESS");
    await commentOnTicket(staff, t.id, { body: "First draft is ready" });
    await commentOnTicket(ceoB, t.id, { body: "Posting tomorrow" });
    expect((await latestReplies([t.id])).get(t.id)).toMatchObject({ by: "CEO B", body: "Posting tomorrow" });

    await moveTicket(staff, t.id, "IN_REVIEW");
    await expect(moveTicket(staff, t.id, "DONE")).rejects.toThrow();
    await moveTicket(ceoA, t.id, "DONE");
    expect(await listTickets(ceoA, { view: "delegated" })).toHaveLength(0);

    const assigned = await db.outboxEvent.findMany({ where: { type: "ticket.assigned" } });
    expect(assigned.map((e) => e.payload)).toContainEqual({ ticketId: t.id, employeeIds: [ceoB.employeeId, staff.employeeId], byUserId: ceoA.userId });
  });

  it("beats a routing rule, which still handles tickets opened without people", async () => {
    await db.ticketRoute.create({ data: { projectId, ownerUserId: ceoB.userId, autoApprove: true, createdById: ceoB.userId } });
    expect(await openTicket(ceoA, { projectId, title: "Mine", assigneeIds: [staff.employeeId] })).toMatchObject({ responsibleId: ceoA.userId, routeId: null });
    expect(await openTicket(ceoA, { projectId, title: "Routed" })).toMatchObject({ responsibleId: ceoB.userId });
  });

  it("is refused to people who can't approve tickets there, and for people without an account", async () => {
    const member = buildActor(
      { id: staff.userId, name: staff.name, email: staff.email },
      staff.employeeId,
      resolveAccess({ isSuperAdmin: false, globalRolePermissions: [], projectRoles: [{ projectId, permissions: ["tickets.create"] }], overrides: [] }),
    );
    await expect(openTicket(member, { projectId, title: "For the CEO", assigneeIds: [ceoA.employeeId] })).rejects.toThrow(/has to assign it/);
    await expect(openTicket(member, { projectId, title: "Just a request" })).resolves.toBeTruthy();
    const noAccount = await db.employee.create({ data: { code: "E-none", fullName: "No account", workEmail: "none@test.invalid" } });
    await expect(openTicket(ceoA, { projectId, title: "Nobody home", assigneeIds: [noAccount.id] })).rejects.toThrow(/active BOS account/);
  });

  it("filters tickets by type of work", async () => {
    expect((await listTickets(ceoA, { view: "all", area: "TEAM" })).length).toBeGreaterThan(0);
    expect(await listTickets(ceoA, { view: "all", area: "INTERNAL" })).toHaveLength(0);
  });
});
