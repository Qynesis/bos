import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/platform/db";
import { buildActor, type Actor } from "@/platform/auth/actor";
import { resolveAccess } from "@/platform/authz/engine";
import { ALL_PERMISSIONS, DEFAULT_ROLES } from "@/platform/authz/catalogue";
import { createProject } from "@/modules/projects/service";
import { createDocument, deleteDraft, issueDocument, saveDocument } from "@/modules/documents/service";
import { getStudioDocument, listDocuments, studioOptions } from "@/modules/documents/queries";
import { ownInvoicesOnly } from "@/modules/documents/access";
import { defaultTemplates } from "@/modules/documents/templates";
import type { Prisma } from "@/generated/prisma/client";
import { makeUser, wipe } from "./helpers";

const perms = (key: string) => {
  const r = DEFAULT_ROLES.find((x) => x.key === key)!;
  return r.permissions === "ALL" ? [...ALL_PERMISSIONS] : [...r.permissions];
};
async function hire(name: string, roleKey: string): Promise<Actor> {
  const user = await makeUser(name);
  const employee = await db.employee.create({ data: { code: `E-${randomUUID().slice(0, 8)}`, fullName: name, workEmail: user.email, userId: user.id } });
  return buildActor(user, employee.id, resolveAccess({ isSuperAdmin: false, globalRolePermissions: [perms(roleKey)], projectRoles: [], overrides: [] }));
}

let ceo: Actor;
let staff: Actor;
let other: Actor;
let clientId: string;
let projectId: string;
let ceoInvoice: string;

beforeAll(async () => {
  await wipe();
  const company = await db.companySettings.create({ data: { id: 1, name: "Qynesis", email: "hello@example.com" } });
  for (const t of defaultTemplates({ logoAssetId: null, company })) await db.docTemplate.create({ data: { kind: t.kind, name: t.name, isDefault: true, model: t.model as Prisma.InputJsonValue } });
  await db.sequence.createMany({
    data: [
      { key: "PROJECT", format: "P-{YYYY}-{N}", padding: 3, nextValue: 1 },
      { key: "CLIENT", format: "C-{N}", padding: 3, nextValue: 1 },
      { key: "INVOICE", format: "INV-{YYYY}-{N}", padding: 4, nextValue: 1 },
    ],
  });
  [ceo, staff, other] = [await hire("Ceo", "ceo"), await hire("Staff", "staff"), await hire("Manager", "manager")];
  clientId = (await db.client.create({ data: { code: "C-OLD", kind: "ORGANIZATION", name: "Ovi" } })).id;
  projectId = (await createProject(ceo, { kind: "CLIENT", name: "Ship Breaking Website", clientId, status: "ACTIVE" })).id;
  ceoInvoice = (await createDocument(ceo, { kind: "INVOICE", clientId, projectId })).id;
});
afterAll(() => db.$disconnect());

describe("everyone makes invoices for new clients; only the CEO invoices existing clients and projects", () => {
  it("lets staff start an invoice only for a client typed in", async () => {
    expect(ownInvoicesOnly(staff)).toBe(true);
    expect(ownInvoicesOnly(ceo)).toBe(false);
    const { id } = await createDocument(staff, { kind: "INVOICE", newClient: { name: "Fardeen Ehasan Ovi", kind: "INDIVIDUAL" } });
    const doc = await db.document.findUniqueOrThrow({ where: { id }, include: { client: true } });
    expect(doc).toMatchObject({ kind: "INVOICE", projectId: null, createdById: staff.userId });
    expect(doc.client?.name).toBe("Fardeen Ehasan Ovi");

    await expect(createDocument(staff, { kind: "INVOICE", clientId })).rejects.toThrow(/new clients/);
    await expect(createDocument(staff, { kind: "INVOICE", projectId, newClient: { name: "X", kind: "INDIVIDUAL" } })).rejects.toThrow(/new clients/);
    await expect(createDocument(staff, { kind: "INVOICE" })).rejects.toThrow(/client's name/);
    await expect(createDocument(staff, { kind: "QUOTATION", newClient: { name: "X", kind: "INDIVIDUAL" } })).rejects.toThrow();
  });

  it("shows staff only their own invoices, and no client or project lists", async () => {
    const mine = await listDocuments(staff, { kind: "INVOICE" });
    expect(mine.map((r) => r.clientName)).toEqual(["Fardeen Ehasan Ovi"]);
    expect(mine[0]).toMatchObject({ payment: null, receivedMinor: null });
    expect(await listDocuments(other, { kind: "INVOICE" })).toEqual([]);
    expect((await listDocuments(ceo, { kind: "INVOICE" })).map((r) => r.clientName).sort()).toEqual(["Fardeen Ehasan Ovi", "Ovi"]);
    expect(await getStudioDocument(staff, ceoInvoice)).toBeNull();
    expect(await getStudioDocument(other, mine[0].id)).toBeNull();
    const opts = await studioOptions(staff);
    expect(opts).toMatchObject({ clients: [], projects: [], canLink: false });
    expect((await studioOptions(ceo)).clients).toHaveLength(2);
  });

  it("lets staff edit and issue their invoice, but not move it to another client or a project", async () => {
    const [row] = await listDocuments(staff, { kind: "INVOICE" });
    const doc = (await getStudioDocument(staff, row.id))!;
    expect(doc.showsPayments).toBe(false);
    const model = structuredClone(doc.model);
    const pricing = model.blocks.find((b) => b.type === "pricing")!;
    if (pricing.type === "pricing") pricing.items = [{ id: "i1", description: "Advance payment (50%) for the project", qty: 1, unit: "", unitPrice: 1500000, cells: {} }];
    await saveDocument(staff, row.id, { model, clientId: doc.clientId, projectId: null });
    await expect(saveDocument(staff, row.id, { model, clientId })).rejects.toThrow(/CEO/);
    await expect(saveDocument(staff, row.id, { model, projectId })).rejects.toThrow(/CEO/);
    await expect(saveDocument(staff, ceoInvoice, { model })).rejects.toThrow();
    const issued = await issueDocument(staff, row.id);
    expect(issued.number).toMatch(/^INV-/);
    await expect(issueDocument(staff, ceoInvoice)).rejects.toThrow();
    await expect(deleteDraft(other, row.id)).rejects.toThrow();
  });

  it("gives the permission to every company-wide role", () => {
    for (const r of DEFAULT_ROLES.filter((x) => x.scope === "GLOBAL" && x.permissions !== "ALL")) expect(perms(r.key), r.key).toContain("documents.invoice.create_own");
  });
});
