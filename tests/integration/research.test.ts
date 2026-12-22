import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/platform/db";
import { buildActor, type Actor } from "@/platform/auth/actor";
import { resolveAccess } from "@/platform/authz/engine";
import { ALL_PERMISSIONS, DEFAULT_ROLES } from "@/platform/authz/catalogue";
import { dispatchOutbox } from "@/platform/events/outbox";
import { contributionsFor, listResearch, researchFeed } from "@/modules/research/queries";
import { buildReport, reportFileName } from "@/modules/research/report/model";
import { renderReportDocx } from "@/modules/research/report/docx";
import { renderReportPdf } from "@/modules/research/report/pdf";
import * as R from "@/modules/research/service";
import { makeUser, wipe } from "./helpers";

type Person = Actor & { employeeId: string };
const permissionsOf = (key: string) => {
  const r = DEFAULT_ROLES.find((x) => x.key === key)!;
  return r.permissions === "ALL" ? [...ALL_PERMISSIONS] : [...r.permissions];
};
const people = new Map<string, { user: Awaited<ReturnType<typeof makeUser>>; employeeId: string; role: string }>();
async function hire(name: string, role: string) {
  const user = await makeUser(name);
  const e = await db.employee.create({ data: { code: `E-${randomUUID().slice(0, 8)}`, fullName: name, workEmail: user.email, userId: user.id } });
  people.set(name, { user, employeeId: e.id, role });
}
/** The person as they are now: project roles are read again, as they are on every request. */
async function as(name: string): Promise<Person> {
  const p = people.get(name)!;
  const memberships = await db.projectMember.findMany({ where: { employeeId: p.employeeId, removedAt: null }, select: { projectId: true, role: { select: { key: true } } } });
  return buildActor(
    p.user,
    p.employeeId,
    resolveAccess({ isSuperAdmin: false, globalRolePermissions: [permissionsOf(p.role)], projectRoles: memberships.map((m) => ({ projectId: m.projectId, permissions: permissionsOf(m.role.key) })), overrides: [] }),
  ) as Person;
}

let id: string;
const project = async () => db.project.findUniqueOrThrow({ where: { id } });
const feedOf = async (name: string, f = {}) => researchFeed(await as(name), await project(), f);

beforeAll(async () => {
  await wipe();
  await db.sequence.create({ data: { key: "PROJECT", format: "P-{YYYY}-{N}", padding: 3, nextValue: 1 } });
  for (const key of ["project_manager", "team_member"]) {
    const r = DEFAULT_ROLES.find((x) => x.key === key)!;
    await db.role.create({ data: { key, name: r.name, scope: "PROJECT" } });
  }
  await hire("Ceo", "ceo");
  await hire("Lead", "staff");
  await hire("Rafi", "staff");
  await hire("Mina", "staff");
  await hire("Outsider", "staff");
  const p = await R.createResearch(await as("Ceo"), {
    name: "Voice ordering",
    summary: "- Do shops want it?",
    code: "voice",
    leadEmployeeId: people.get("Lead")!.employeeId,
    memberIds: [people.get("Rafi")!.employeeId, people.get("Mina")!.employeeId],
  });
  id = p.id;
});
afterAll(() => db.$disconnect());

describe("research projects", () => {
  it("start with a lead and members, without a client", async () => {
    expect(await project()).toMatchObject({ kind: "RESEARCH", status: "ACTIVE", clientId: null, code: "VOICE" });
    const roles = await db.projectMember.findMany({ where: { projectId: id }, select: { role: { select: { key: true } } } });
    expect(roles.map((r) => r.role.key).sort()).toEqual(["project_manager", "team_member", "team_member"]);
    expect((await listResearch(await as("Rafi"), { view: "mine" })).map((r) => r.code)).toEqual(["VOICE"]);
  });

  it("show their findings to members and the CEO; the rest of the staff don't see the research at all", async () => {
    expect(await feedOf("Outsider")).toBeNull();
    expect(await feedOf("Rafi")).not.toBeNull();
    expect(await feedOf("Ceo")).not.toBeNull();
    await expect(R.addEntry(await as("Outsider"), id, { kind: "REMARK", title: "Hi", body: "x" })).rejects.toThrow(/no longer exists|not found/i);
    await expect(buildReport(await as("Outsider"), id)).rejects.toThrow();
    expect(await listResearch(await as("Outsider"), { view: "all" })).toEqual([]);
    expect((await listResearch(await as("Ceo"), { view: "all" })).map((r) => r.code)).toEqual(["VOICE"]);
  });
});

describe("posts", () => {
  let remark: string;
  it("are added by members and counted in their share", async () => {
    remark = (await R.addEntry(await as("Rafi"), id, { kind: "REMARK", title: "Shops won't pay per order", body: "Asked **12** shops.", points: "5" })).id;
    await R.addEntry(await as("Mina"), id, { kind: "MATH", title: "Break-even", formulas: "x^2 >= 4*a", points: "5" });
    const shares = (await contributionsFor([id])).get(id)!;
    expect(Object.fromEntries(shares.people.map((p) => [p.name, p.percent]))).toEqual({ Lead: 0, Rafi: 50, Mina: 50 });
  });

  it("can only take files the same person uploaded to this research", async () => {
    const file = (uploadedById: string, projectId = id, mime = "image/png") => db.storedFile.create({ data: { key: `k/${randomUUID()}`, name: "a.png", mime, size: 10, purpose: "research", projectId, uploadedById } });
    const mine = await file(people.get("Rafi")!.user.id);
    const hers = await file(people.get("Mina")!.user.id);
    const rafi = await as("Rafi");
    await expect(R.addEntry(rafi, id, { kind: "PICTURE", title: "P", fileIds: hers.id })).rejects.toThrow(/no longer available/);
    await expect(R.addEntry(rafi, id, { kind: "VIDEO", title: "P", fileIds: mine.id })).rejects.toThrow(/Only videos/);
    const { id: entry } = await R.addEntry(rafi, id, { kind: "PICTURE", title: "P", fileIds: mine.id });
    expect((await db.storedFile.findUniqueOrThrow({ where: { id: mine.id } })).researchEntryId).toBe(entry);
    await expect(R.addEntry(rafi, id, { kind: "PICTURE", title: "Again", fileIds: mine.id })).rejects.toThrow(/no longer available/);
    // Nothing half-saved by the refused posts.
    expect(await db.researchEntry.count({ where: { projectId: id, title: { in: ["Again"] } } })).toBe(0);
    // Only the upload that never became a post is cleaned up.
    expect(await R.removeUnusedUploads(new Date(Date.now() + 1000))).toBe(1);
    expect(await db.storedFile.count({ where: { id: mine.id } })).toBe(1);
    await R.removeEntry(rafi, entry);
  });

  it("are edited only by their author; a lead can size and remove them", async () => {
    const edit = { kind: "REMARK", title: "Changed", body: "y", points: "10" };
    await expect(R.updateEntry(await as("Lead"), remark, edit)).rejects.toThrow(/Only the person who posted/);
    await expect(R.setEntrySize(await as("Mina"), remark, 2)).rejects.toThrow(/Only a lead/);
    await R.updateEntry(await as("Rafi"), remark, edit);
    await R.setEntrySize(await as("Lead"), remark, 5);
    expect(await db.researchEntry.findUniqueOrThrow({ where: { id: remark } })).toMatchObject({ title: "Changed", points: 5 });
    await expect(R.removeEntry(await as("Mina"), remark)).rejects.toThrow(/or a lead/);
  });

  it("are discussed: comments, replies in one thread, and the right people told", async () => {
    await R.addComment(await as("Mina"), remark, { body: "Which shops?" });
    const [first] = await db.researchComment.findMany({ where: { entryId: remark } });
    await R.addComment(await as("Rafi"), remark, { body: "In Mirpur.", parentId: first.id });
    const reply = await db.researchComment.findFirstOrThrow({ where: { entryId: remark, parentId: first.id } });
    await R.addComment(await as("Lead"), remark, { body: "Try Uttara too.", parentId: reply.id });
    const feed = (await feedOf("Rafi", { q: "Changed" }))!;
    expect(feed.entries[0].threads).toHaveLength(1);
    expect(feed.entries[0].threads[0].replies.map((r) => r.body)).toEqual(["In Mirpur.", "Try Uttara too."]);
    await dispatchOutbox(200);
    const told = await db.notification.findMany({ where: { type: "research.update", title: { contains: "replied" } }, select: { userId: true, title: true } });
    const to = (who: string) => told.filter((n) => n.userId === people.get(who)!.user.id).map((n) => n.title.split(" ")[0]);
    expect(to("Mina").sort()).toEqual(["Lead", "Rafi"]);
    expect(to("Rafi")).toEqual(["Lead"]);
    expect(to("Lead")).toEqual([]);
    // Removing the first comment keeps the replies readable.
    await expect(R.removeComment(await as("Rafi"), first.id)).rejects.toThrow(/or a lead/);
    await R.removeComment(await as("Mina"), first.id);
    const after = (await feedOf("Rafi", { post: remark }))!;
    expect(after.entries[0].threads[0]).toMatchObject({ body: "" });
    expect(after.entries[0].threads[0].replies).toHaveLength(2);
  });
});

describe("finishing", () => {
  it("gives a working-copy report while it is open", async () => {
    const r = await buildReport(await as("Rafi"), id);
    expect(r).toMatchObject({ final: false, outcome: null });
    expect(r.sections.map((s) => s.kind)).toEqual(["REMARK", "MATH"]);
    expect(reportFileName(r, "pdf")).toMatch(/_Research_Voice-ordering_working-copy\.pdf$/);
  });

  it("is for a lead, locks the findings, and makes the report final", async () => {
    const decision = { decision: "GO", conclusion: "Shops want it.\n- Start in Mirpur", nextSteps: "- Build a prototype" };
    await expect(R.finishResearch(await as("Rafi"), id, decision)).rejects.toThrow(/Only a lead/);
    await expect(R.startExecution(await as("Lead"), id)).rejects.toThrow(/Go ahead/);
    await R.finishResearch(await as("Lead"), id, decision);
    expect((await project()).status).toBe("DELIVERED");
    await expect(R.addEntry(await as("Rafi"), id, { kind: "REMARK", title: "Late", body: "x" })).rejects.toThrow(/finished/);
    await expect(R.assertCanUpload(await as("Rafi"), id)).rejects.toThrow(/finished/);
    const r = await buildReport(await as("Rafi"), id);
    expect(r).toMatchObject({ final: true, outcome: { decision: "GO", by: "Lead" } });
    const pdf = await renderReportPdf(r);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const docx = await renderReportDocx(r);
    expect(docx.subarray(0, 2).toString()).toBe("PK");
    expect((await buildReport(await as("Rafi"), id, { discussion: false })).sections.every((s) => s.entries.every((e) => !e.discussion.length))).toBe(true);
  });

  it("can be reopened, finished again, and turned into an in-house product that keeps the findings", async () => {
    await R.reopenResearch(await as("Lead"), id);
    expect((await feedOf("Rafi"))!.can.post).toBe(true);
    await R.finishResearch(await as("Lead"), id, { decision: "GO", conclusion: "Still yes." });
    await R.startExecution(await as("Lead"), id);
    expect(await project()).toMatchObject({ kind: "INTERNAL", status: "ACTIVE" });
    const feed = (await feedOf("Rafi"))!;
    expect(feed).toMatchObject({ count: 2, can: { post: false } });
    expect((await buildReport(await as("Rafi"), id)).final).toBe(true);
  });
});
