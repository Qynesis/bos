import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/platform/db";
import { appendLedgerEntry, verifyLedger, type LedgerWrite } from "@/modules/finance/ledger";
import { nextNumber, type SequenceKey } from "@/platform/numbering";
import { resolveRoute } from "@/modules/work/tickets-service";
import { findLock, lockSession, recordFailure, sessionTokenFromCookie, unlockSession } from "@/platform/kiosk/lock";
import { makeProject, makeUser, wipe } from "./helpers";

beforeAll(wipe);
afterAll(() => db.$disconnect());

describe("ledger", () => {
  let entry: (amount: number, description: string) => LedgerWrite;

  beforeAll(async () => {
    const [user, category] = await Promise.all([makeUser("Ledger writer"), db.ledgerCategory.create({ data: { key: "test_income", name: "Test income" } })]);
    entry = (amount, description) => ({
      kind: "INCOME",
      direction: "IN",
      amountMinor: BigInt(amount),
      currency: "BDT",
      categoryId: category.id,
      occurredOn: new Date("2026-12-09T00:00:00Z"),
      description,
      createdById: user.id,
    });
  });

  it("keeps one unbroken hash chain when many people record money at once", async () => {
    await Promise.all(Array.from({ length: 12 }, (_, i) => db.$transaction((tx) => appendLedgerEntry(tx, entry(1000 + i, `Payment ${i}`)))));
    const rows = await db.ledgerEntry.findMany({ orderBy: { entryNo: "asc" } });
    expect(rows).toHaveLength(12);
    for (let i = 1; i < rows.length; i++) expect(rows[i].prevHash).toBe(rows[i - 1].hash);
    expect(await verifyLedger()).toEqual({ ok: true, count: 12 });
  });

  it("refuses zero and negative amounts", async () => {
    await expect(db.$transaction((tx) => appendLedgerEntry(tx, entry(0, "Nothing")))).rejects.toThrow(/greater than zero/);
  });

  it("refuses UPDATE and DELETE at the database, whoever asks", async () => {
    const first = await db.ledgerEntry.findFirstOrThrow({ orderBy: { entryNo: "asc" } });
    await expect(db.$executeRaw`UPDATE ledger_entries SET amount_minor = 1 WHERE id = ${first.id}::uuid`).rejects.toThrow(/BOS_IMMUTABLE/);
    await expect(db.$executeRaw`DELETE FROM ledger_entries WHERE id = ${first.id}::uuid`).rejects.toThrow(/BOS_IMMUTABLE/);
    await expect(db.ledgerEntry.update({ where: { id: first.id }, data: { description: "edited" } })).rejects.toThrow(/BOS_IMMUTABLE/);
  });

  it("also protects audit rows and ticket history", async () => {
    const user = await makeUser("Auditor");
    const a = await db.auditLog.create({ data: { actorId: user.id, action: "test.done", entity: "test", entityId: "1", summary: "Test" } });
    await expect(db.$executeRaw`UPDATE audit_logs SET summary = 'changed' WHERE id = ${a.id}`).rejects.toThrow(/BOS_IMMUTABLE/);
    await expect(db.$executeRaw`DELETE FROM audit_logs WHERE id = ${a.id}`).rejects.toThrow(/BOS_IMMUTABLE/);
  });

  it("finds a row changed behind the app's back", async () => {
    const target = await db.ledgerEntry.findFirstOrThrow({ orderBy: { entryNo: "asc" }, skip: 4 });
    // Simulate someone with database access switching the guard off and editing an amount.
    await db.$executeRawUnsafe("ALTER TABLE ledger_entries DISABLE TRIGGER ledger_entries_append_only");
    try {
      await db.$executeRaw`UPDATE ledger_entries SET amount_minor = amount_minor + 100000 WHERE id = ${target.id}::uuid`;
    } finally {
      await db.$executeRawUnsafe("ALTER TABLE ledger_entries ENABLE TRIGGER ledger_entries_append_only");
    }
    expect(await verifyLedger()).toEqual({ ok: false, entryNo: target.entryNo, count: 5 });
  });
});

describe("numbering", () => {
  const key = "TEST_SEQ" as SequenceKey;
  beforeAll(() => db.sequence.create({ data: { key, format: "T-{N}", padding: 3, nextValue: 1 } }));

  it("hands out distinct, gap-free numbers to concurrent issues", async () => {
    const got = await Promise.all(Array.from({ length: 20 }, () => db.$transaction((tx) => nextNumber(tx, key))));
    expect(new Set(got).size).toBe(20);
    expect([...got].sort()).toEqual(Array.from({ length: 20 }, (_, i) => `T-${String(i + 1).padStart(3, "0")}`));
  });

  it("gives a failed issue's number back", async () => {
    await expect(
      db.$transaction(async (tx) => {
        await nextNumber(tx, key);
        throw new Error("render failed");
      }),
    ).rejects.toThrow("render failed");
    expect(await db.$transaction((tx) => nextNumber(tx, key))).toBe("T-021");
  });

  it("says what to do when a sequence is missing", async () => {
    await expect(db.$transaction((tx) => nextNumber(tx, "NOPE" as SequenceKey))).rejects.toThrow(/Run the seed/);
  });
});

describe("milestones stay inside their project", () => {
  it("refuses tickets and requirements linked to another project's milestone", async () => {
    const user = await makeUser("PM");
    const [a, b] = [await makeProject(), await makeProject()];
    const [msA, msB] = await Promise.all([db.projectMilestone.create({ data: { projectId: a.id, title: "A1" } }), db.projectMilestone.create({ data: { projectId: b.id, title: "B1" } })]);

    await expect(db.ticket.create({ data: { projectId: a.id, number: 1, title: "Wrong milestone", openedById: user.id, milestoneId: msB.id } })).rejects.toThrow(/another project/);

    const t = await db.ticket.create({ data: { projectId: a.id, number: 1, title: "Right milestone", openedById: user.id, milestoneId: msA.id } });
    await expect(db.ticket.update({ where: { id: t.id }, data: { milestoneId: msB.id } })).rejects.toThrow(/another project/);
    // Moving the ticket to another project while it still points at this project's milestone is refused too.
    await expect(db.ticket.update({ where: { id: t.id }, data: { projectId: b.id, number: 99 } })).rejects.toThrow(/another project/);
    await expect(db.ticket.update({ where: { id: t.id }, data: { milestoneId: null } })).resolves.toMatchObject({ milestoneId: null });

    await expect(db.projectRequirement.create({ data: { projectId: a.id, title: "Login", milestoneId: msB.id } })).rejects.toThrow(/another project/);
    await expect(db.projectRequirement.create({ data: { projectId: a.id, title: "Login", milestoneId: msA.id } })).resolves.toMatchObject({ milestoneId: msA.id });
  });
});

describe("ticket routing", () => {
  it("uses the most specific active rule: project and kind, then project, then company and kind, then company", async () => {
    const owner = await makeUser("Approver");
    const [a, b] = [await makeProject(), await makeProject()];
    const route = (name: string, projectId: string | null, kind: "ISSUE" | null, active = true) =>
      db.ticketRoute.create({ data: { note: name, projectId, kind, active, ownerUserId: owner.id, createdById: owner.id } });

    expect(await resolveRoute(db, a.id, "ISSUE")).toBeNull();
    await route("Company", null, null);
    expect((await resolveRoute(db, a.id, "ISSUE"))?.note).toBe("Company");
    await route("Company issues", null, "ISSUE");
    expect((await resolveRoute(db, a.id, "ISSUE"))?.note).toBe("Company issues");
    expect((await resolveRoute(db, a.id, "TASK"))?.note).toBe("Company");
    await route("Project A", a.id, null);
    expect((await resolveRoute(db, a.id, "ISSUE"))?.note).toBe("Project A");
    expect((await resolveRoute(db, b.id, "ISSUE"))?.note).toBe("Company issues");
    const specific = await route("Project A issues", a.id, "ISSUE", false);
    expect((await resolveRoute(db, a.id, "ISSUE"))?.note).toBe("Project A");
    await db.ticketRoute.update({ where: { id: specific.id }, data: { active: true } });
    expect((await resolveRoute(db, a.id, "ISSUE"))?.note).toBe("Project A issues");
    expect((await resolveRoute(db, a.id, "TASK"))?.note).toBe("Project A");
  });
});

describe("malformed ids", () => {
  it("find nothing instead of failing, like any unknown id", async () => {
    expect(await db.project.findUnique({ where: { id: "not-a-uuid" } })).toBeNull();
    expect(await db.ticket.findFirst({ where: { id: "123" } })).toBeNull();
    expect(await db.document.findMany({ where: { id: "x" } })).toEqual([]);
    expect(await db.client.count({ where: { id: "x" } })).toBe(0);
    await expect(db.project.update({ where: { id: "not-a-uuid" }, data: { name: "x" } })).rejects.toThrow();
  });
});

describe("client mode lock", () => {
  async function signIn(expiresInMs = 60 * 60 * 1000) {
    const user = await makeUser("Kiosk staff");
    const token = randomUUID().replace(/-/g, "");
    const session = await db.session.create({ data: { id: randomUUID(), token, userId: user.id, expiresAt: new Date(Date.now() + expiresInMs) } });
    return { session, token, cookie: `${token}.c2lnbmF0dXJl` };
  }

  it("reads the session token out of the signed session cookie", () => {
    expect(sessionTokenFromCookie("abcdefghijklmnop1234.sig+/=")).toBe("abcdefghijklmnop1234");
    for (const v of [undefined, null, "", ".sig", "short.sig", "bad token with spaces.sig"]) expect(sessionTokenFromCookie(v)).toBeNull();
  });

  it("lives on the server, so the browser's cookie doesn't decide whether it is on", async () => {
    const { session, token, cookie } = await signIn();
    expect(await findLock(token)).toBeNull();
    expect(await lockSession(sessionTokenFromCookie(cookie))).toBe(true);
    // Locking again (every client-mode page visit) keeps one lock and its count.
    await recordFailure(session.id);
    expect(await lockSession(token)).toBe(true);
    expect(await findLock(token)).toEqual({ sessionId: session.id, failures: 1 });
    // Only the session's own browser is locked: another sign-in by the same person is not.
    const other = await db.session.create({ data: { id: randomUUID(), token: randomUUID().replace(/-/g, ""), userId: session.userId, expiresAt: session.expiresAt } });
    expect(await findLock(other.token)).toBeNull();
    await unlockSession(session.id);
    expect(await findLock(token)).toBeNull();
  });

  it("counts wrong passwords on the server", async () => {
    const { session, token } = await signIn();
    await lockSession(token);
    for (let i = 1; i <= 3; i++) expect(await recordFailure(session.id)).toBe(i);
  });

  it("ends with the session, and never locks an unknown or expired one", async () => {
    const { session, token } = await signIn();
    await lockSession(token);
    await db.session.delete({ where: { id: session.id } });
    expect(await db.clientModeLock.count({ where: { sessionId: session.id } })).toBe(0);

    expect(await lockSession("nosuchtoken0000000000")).toBe(false);
    expect(await lockSession(null)).toBe(false);
    const expired = await signIn(-1000);
    expect(await lockSession(expired.token)).toBe(false);
    expect(await findLock(expired.token)).toBeNull();
  });
});
