import "server-only";
import { db, type Tx } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { audit } from "@/platform/audit";
import { emit, dispatchSoon } from "@/platform/events/outbox";
import { AppError, NotFoundError } from "@/platform/errors";
import { assertUploadAllowed, newKey, putObject } from "@/platform/storage";
import { dateOnly, todayISO } from "@/platform/lib/dates";
import { formatMoney } from "@/platform/money";
import type { LedgerEntry } from "@/generated/prisma/client";
import { appendLedgerEntry, categoryIdByKey, receivedFor, verifyLedger, type LedgerWrite } from "./ledger";
import { adjustInput, budgetInput, categoryInput, entryInput, payoutInput, reasonInput, staffAllocationInput, type EntryInput } from "./schema";

export const MAX_ENTRY_FILES = 5;

type Upload = { name: string; mime: string; size: number; bytes: Uint8Array };

/** Receipts, bills and bank slips attached to an entry. Checked and stored before the ledger row is written. */
export async function readUploads(files: File[]): Promise<Upload[]> {
  const real = files.filter((f) => f && f.size > 0);
  if (real.length > MAX_ENTRY_FILES) throw new AppError(`Attach at most ${MAX_ENTRY_FILES} files.`, "INVALID", { files: `At most ${MAX_ENTRY_FILES} files.` });
  const out: Upload[] = [];
  for (const f of real) {
    try {
      assertUploadAllowed("document", f.type, f.size);
    } catch (e) {
      throw new AppError(`${f.name}: ${(e as Error).message} Attach PDF, image, Word, Excel or text files.`, "INVALID", { files: (e as Error).message });
    }
    out.push({ name: f.name.slice(0, 200), mime: f.type, size: f.size, bytes: new Uint8Array(await f.arrayBuffer()) });
  }
  return out;
}

async function storeUploads(files: Upload[]) {
  const stored: { key: string; name: string; mime: string; size: number }[] = [];
  for (const f of files) {
    const key = newKey("finance/attachments", f.name);
    await putObject(key, f.bytes, f.mime);
    stored.push({ key, name: f.name, mime: f.mime, size: f.size });
  }
  return stored;
}

function signedOf(e: { direction: "IN" | "OUT"; amountMinor: bigint }) {
  return e.direction === "IN" ? Number(e.amountMinor) : -Number(e.amountMinor);
}

/** What an entry currently amounts to after its adjustments, in its own direction. */
async function effectiveAmount(tx: Tx, e: LedgerEntry): Promise<number> {
  const adj = await tx.ledgerEntry.findMany({ where: { correctsEntryId: e.id, kind: "ADJUSTMENT" }, select: { direction: true, amountMinor: true } });
  return adj.reduce((sum, a) => sum + (a.direction === e.direction ? Number(a.amountMinor) : -Number(a.amountMinor)), Number(e.amountMinor));
}

/** Validates links and category for a new income/expense and returns the row to write. */
async function prepareEntry(tx: Tx, actor: Actor, input: ReturnType<typeof entryInput.parse>, opts: { creditBack?: { documentId: string; amount: number } } = {}): Promise<LedgerWrite> {
  if (input.occurredOn > todayISO()) throw new AppError("The date can't be in the future.", "INVALID", { occurredOn: "Pick today or an earlier date." });
  const cat = await tx.ledgerCategory.findUnique({ where: { id: input.categoryId } });
  if (!cat || cat.archived) throw new AppError("That category is no longer available. Pick another.", "INVALID", { categoryId: "Pick another category." });
  const want = input.kind === "INCOME" ? "IN" : "OUT";
  if (cat.direction && cat.direction !== want)
    throw new AppError(`"${cat.name}" is an ${cat.direction === "IN" ? "income" : "expense"} category.`, "INVALID", { categoryId: `Pick an ${input.kind === "INCOME" ? "income" : "expense"} category.` });

  let projectId = input.projectId ?? null;
  let clientId = input.clientId ?? null;
  if (projectId) {
    const p = await tx.project.findUnique({ where: { id: projectId }, select: { clientId: true } });
    if (!p) throw new AppError("That project no longer exists.", "INVALID", { projectId: "Pick another project." });
    clientId ??= p.clientId;
  }
  if (clientId && !(await tx.client.findUnique({ where: { id: clientId }, select: { id: true } }))) throw new AppError("That client no longer exists.", "INVALID", { clientId: "Pick another client." });
  if (input.employeeId && !(await tx.employee.findUnique({ where: { id: input.employeeId }, select: { id: true } }))) throw new AppError("That person no longer exists.", "INVALID", { employeeId: "Pick another person." });

  if (input.documentId) {
    if (input.kind !== "INCOME") throw new AppError("Only income can be linked to an invoice.", "INVALID", { documentId: "Remove the invoice, or record this as income." });
    const doc = await tx.document.findUnique({ where: { id: input.documentId } });
    if (!doc || doc.kind !== "INVOICE") throw new AppError("That invoice no longer exists.", "INVALID", { documentId: "Pick another invoice." });
    if (doc.status !== "ISSUED" && doc.status !== "ACCEPTED") throw new AppError(doc.status === "DRAFT" ? "That invoice isn't issued yet." : "That invoice is void.", "INVALID", { documentId: "Pick an issued invoice." });
    if (doc.currency !== input.currency) throw new AppError(`That invoice is in ${doc.currency}. Record the payment in ${doc.currency}.`, "INVALID", { currency: `Use ${doc.currency}.` });
    let received = (await receivedFor([doc.id])).get(doc.id) ?? 0;
    if (opts.creditBack?.documentId === doc.id) received -= opts.creditBack.amount;
    const due = Number(doc.totalMinor) - received;
    if (input.amountMinor > due) throw new AppError(`That is more than the ${formatMoney(due, doc.currency)} still due on ${doc.number}.`, "INVALID", { amount: `At most ${formatMoney(due, doc.currency)}.` });
    projectId ??= doc.projectId;
    clientId ??= doc.clientId;
  }

  return {
    kind: input.kind,
    direction: want,
    amountMinor: BigInt(input.amountMinor),
    currency: input.currency,
    categoryId: cat.id,
    occurredOn: dateOnly(input.occurredOn),
    projectId,
    clientId,
    employeeId: input.employeeId ?? null,
    documentId: input.documentId ?? null,
    method: input.method ?? null,
    reference: input.reference ?? null,
    description: input.description,
    createdById: actor.userId,
  };
}

async function attach(tx: Tx, actor: Actor, entryId: string, projectId: string | null, stored: Awaited<ReturnType<typeof storeUploads>>) {
  for (const f of stored) await tx.storedFile.create({ data: { ...f, purpose: "ledger_attachment", ledgerEntryId: entryId, projectId, uploadedById: actor.userId } });
}

// ───────── income and expenses ─────────

export async function recordEntry(actor: Actor, raw: EntryInput, files: Upload[] = []): Promise<{ id: string; entryNo: number }> {
  actor.require("finance.entry.create");
  const input = entryInput.parse(raw);
  const stored = await storeUploads(files);
  const e = await db.$transaction(async (tx) => {
    const row = await appendLedgerEntry(tx, await prepareEntry(tx, actor, input));
    await attach(tx, actor, row.id, row.projectId, stored);
    await audit(tx, actor.userId, {
      action: "ledger.record",
      entity: "ledger_entry",
      entityId: row.id,
      summary: `Recorded ${input.kind === "INCOME" ? "income" : "expense"} #${row.entryNo}: ${formatMoney(input.amountMinor, input.currency)} (${input.description})`,
    });
    await emit(tx, "ledger.recorded", { entryId: row.id });
    return row;
  });
  dispatchSoon();
  return { id: e.id, entryNo: e.entryNo };
}

async function loadCorrectable(tx: Tx, id: string) {
  const e = await tx.ledgerEntry.findUnique({ where: { id }, include: { reversedBy: { select: { entryNo: true } } } });
  if (!e) throw new NotFoundError("Entry");
  if (e.kind === "REVERSAL") throw new AppError("A reversal can't be corrected. Record a new entry if money moved again.", "CONFLICT");
  if (e.kind === "ADJUSTMENT") throw new AppError("Correct the original entry instead of its adjustment.", "CONFLICT");
  if (e.reversedBy) throw new AppError(`This entry was already reversed by #${e.reversedBy.entryNo}.`, "CONFLICT");
  return e;
}

async function writeReversal(tx: Tx, actor: Actor, e: LedgerEntry, reason: string, replaced: boolean) {
  // Reverse the entry as it stands now: the original plus any adjustments.
  const effective = await effectiveAmount(tx, e);
  if (effective <= 0) throw new AppError("Adjustments already bring this entry to zero; nothing is left to reverse.", "CONFLICT");
  return appendLedgerEntry(tx, {
    kind: "REVERSAL",
    direction: e.direction === "IN" ? "OUT" : "IN",
    amountMinor: BigInt(effective),
    currency: e.currency,
    categoryId: e.categoryId,
    occurredOn: dateOnly(todayISO()),
    projectId: e.projectId,
    clientId: e.clientId,
    employeeId: e.employeeId,
    documentId: e.documentId,
    method: e.method,
    reference: e.reference,
    description: `${replaced ? "Replaced" : "Reversed"} #${e.entryNo}: ${e.description}`.slice(0, 500),
    reason,
    reversesEntryId: e.id,
    createdById: actor.userId,
  });
}

/** Cancels an entry with an equal and opposite REVERSAL row. The original stays in the ledger. */
export async function reverseEntry(actor: Actor, id: string, raw: Record<string, unknown>) {
  actor.require("finance.entry.correct");
  const { reason } = reasonInput.parse(raw);
  const r = await db.$transaction(async (tx) => {
    const e = await loadCorrectable(tx, id);
    const rev = await writeReversal(tx, actor, e, reason, false);
    await audit(tx, actor.userId, { action: "ledger.reverse", entity: "ledger_entry", entityId: e.id, summary: `Reversed #${e.entryNo} with #${rev.entryNo}: ${reason}` });
    return rev;
  });
  return { id: r.id, entryNo: r.entryNo };
}

/** Reversal of the original plus a new, correct entry that points back to it. */
export async function replaceEntry(actor: Actor, id: string, rawReason: Record<string, unknown>, raw: EntryInput, files: Upload[] = []) {
  actor.require("finance.entry.correct");
  const { reason } = reasonInput.parse(rawReason);
  const input = entryInput.parse(raw);
  const stored = await storeUploads(files);
  const r = await db.$transaction(async (tx) => {
    const e = await loadCorrectable(tx, id);
    const effective = await effectiveAmount(tx, e);
    const next = await prepareEntry(tx, actor, input, e.documentId && e.direction === "IN" ? { creditBack: { documentId: e.documentId, amount: effective } } : {});
    const rev = await writeReversal(tx, actor, e, reason, true);
    const row = await appendLedgerEntry(tx, { ...next, reason, correctsEntryId: e.id });
    await attach(tx, actor, row.id, row.projectId, stored);
    // Attachments of the original stay with it; the replacement gets its own.
    await audit(tx, actor.userId, {
      action: "ledger.replace",
      entity: "ledger_entry",
      entityId: e.id,
      summary: `Replaced #${e.entryNo} (reversal #${rev.entryNo}, new #${row.entryNo} ${formatMoney(input.amountMinor, input.currency)}): ${reason}`,
    });
    return row;
  });
  return { id: r.id, entryNo: r.entryNo };
}

/** Books the difference between what an entry says and what it should have said, as one ADJUSTMENT row. */
export async function adjustEntry(actor: Actor, id: string, raw: Record<string, unknown>) {
  actor.require("finance.entry.correct");
  const input = adjustInput.parse(raw);
  const r = await db.$transaction(async (tx) => {
    const e = await loadCorrectable(tx, id);
    const current = await effectiveAmount(tx, e);
    const delta = input.newAmountMinor - current;
    if (delta === 0) throw new AppError(`The entry already amounts to ${formatMoney(current, e.currency)}.`, "INVALID", { amount: "Enter a different amount." });
    if (e.documentId && e.direction === "IN" && delta > 0) {
      const doc = await tx.document.findUnique({ where: { id: e.documentId }, select: { totalMinor: true, number: true } });
      const received = (await receivedFor([e.documentId])).get(e.documentId) ?? 0;
      const room = Number(doc?.totalMinor ?? 0) - received;
      if (delta > room) throw new AppError(`That would take ${doc?.number ?? "the invoice"} past its total; at most ${formatMoney(current + room, e.currency)}.`, "INVALID", { amount: `At most ${formatMoney(current + room, e.currency)}.` });
    }
    const adj = await appendLedgerEntry(tx, {
      kind: "ADJUSTMENT",
      direction: delta > 0 ? e.direction : e.direction === "IN" ? "OUT" : "IN",
      amountMinor: BigInt(Math.abs(delta)),
      currency: e.currency,
      categoryId: e.categoryId,
      occurredOn: dateOnly(todayISO()),
      projectId: e.projectId,
      clientId: e.clientId,
      employeeId: e.employeeId,
      documentId: e.documentId,
      method: e.method,
      reference: e.reference,
      description: `Adjusted #${e.entryNo} from ${formatMoney(current, e.currency)} to ${formatMoney(input.newAmountMinor, e.currency)}`,
      reason: input.reason,
      correctsEntryId: e.id,
      createdById: actor.userId,
    });
    await audit(tx, actor.userId, { action: "ledger.adjust", entity: "ledger_entry", entityId: e.id, summary: `Adjusted #${e.entryNo} to ${formatMoney(input.newAmountMinor, e.currency)} with #${adj.entryNo}: ${input.reason}` });
    return adj;
  });
  return { id: r.id, entryNo: r.entryNo };
}

/** Adds files to an existing entry (a bill that arrived later). Files never change the hashed row. */
export async function attachFiles(actor: Actor, id: string, files: Upload[]) {
  actor.require("finance.entry.create");
  if (!files.length) throw new AppError("Choose at least one file.", "INVALID", { files: "Choose a file." });
  const e = await db.ledgerEntry.findUnique({ where: { id }, select: { id: true, entryNo: true, projectId: true, _count: { select: { files: true } } } });
  if (!e) throw new NotFoundError("Entry");
  if (e._count.files + files.length > 10) throw new AppError("An entry can hold at most 10 files.", "INVALID", { files: "Too many files." });
  const stored = await storeUploads(files);
  await db.$transaction(async (tx) => {
    await attach(tx, actor, e.id, e.projectId, stored);
    await audit(tx, actor.userId, { action: "ledger.attach", entity: "ledger_entry", entityId: e.id, summary: `Attached ${stored.map((f) => f.name).join(", ")} to #${e.entryNo}` });
  });
}

export async function checkIntegrity(actor: Actor) {
  actor.require("finance.view");
  const res = await verifyLedger();
  await db.$transaction((tx) =>
    audit(tx, actor.userId, {
      action: "ledger.verify",
      entity: "ledger",
      summary: res.ok ? `Ledger check passed (${res.count} entries)` : `Ledger check failed at entry #${res.entryNo}`,
    }),
  );
  return res;
}

// ───────── budgets, staff allocations, payouts ─────────

async function projectFor(tx: Tx, projectId: string) {
  const p = await tx.project.findUnique({ where: { id: projectId }, select: { id: true, code: true, name: true, currency: true } });
  if (!p) throw new NotFoundError("Project");
  return p;
}

export async function addBudget(actor: Actor, raw: Record<string, unknown>) {
  const input = budgetInput.parse(raw);
  actor.require("finance.budget.manage", input.projectId);
  return db.$transaction(async (tx) => {
    const p = await projectFor(tx, input.projectId);
    if (input.categoryId) {
      const c = await tx.ledgerCategory.findUnique({ where: { id: input.categoryId } });
      if (!c || c.direction === "IN") throw new AppError("Budgets are for expense categories.", "INVALID", { categoryId: "Pick an expense category." });
    }
    if (input.amountMinor < 0) {
      const sum = await tx.budgetAllocation.aggregate({ where: { projectId: p.id, categoryId: input.categoryId ?? null }, _sum: { amountMinor: true } });
      const now = Number(sum._sum.amountMinor ?? 0n);
      if (now + input.amountMinor < 0) throw new AppError(`That would take this budget below zero (it is ${formatMoney(now, p.currency)}).`, "INVALID", { amount: `Reduce by at most ${formatMoney(now, p.currency)}.` });
    }
    const row = await tx.budgetAllocation.create({
      data: { projectId: p.id, categoryId: input.categoryId ?? null, amountMinor: BigInt(input.amountMinor), currency: p.currency, reason: input.reason, createdById: actor.userId },
    });
    await audit(tx, actor.userId, {
      action: "budget.allocate",
      entity: "project",
      entityId: p.id,
      summary: `${input.amountMinor > 0 ? "Added" : "Reduced"} budget by ${formatMoney(Math.abs(input.amountMinor), p.currency)}: ${input.reason}`,
    });
    return { id: row.id };
  });
}

async function staffTotals(tx: Tx, projectId: string, employeeId: string) {
  const [alloc, paid] = await Promise.all([
    tx.staffAllocation.aggregate({ where: { projectId, employeeId }, _sum: { amountMinor: true } }),
    tx.ledgerEntry.groupBy({ by: ["direction"], where: { projectId, employeeId, category: { direction: "OUT" } }, _sum: { amountMinor: true } }),
  ]);
  const paidNet = paid.reduce((s, r) => s + (r.direction === "OUT" ? 1 : -1) * Number(r._sum.amountMinor ?? 0n), 0);
  return { allocated: Number(alloc._sum.amountMinor ?? 0n), paid: paidNet };
}

export async function addStaffAllocation(actor: Actor, raw: Record<string, unknown>) {
  const input = staffAllocationInput.parse(raw);
  actor.require("finance.budget.manage", input.projectId);
  return db.$transaction(async (tx) => {
    const p = await projectFor(tx, input.projectId);
    const emp = await tx.employee.findUnique({ where: { id: input.employeeId }, select: { id: true, fullName: true } });
    if (!emp) throw new AppError("That person no longer exists.", "INVALID", { employeeId: "Pick another person." });
    const t = await staffTotals(tx, p.id, emp.id);
    if (t.allocated + input.amountMinor < t.paid)
      throw new AppError(`${emp.fullName} has already been paid ${formatMoney(t.paid, p.currency)} on this project; the agreed amount can't go below that.`, "INVALID", {
        amount: `Reduce by at most ${formatMoney(t.allocated - t.paid, p.currency)}.`,
      });
    const row = await tx.staffAllocation.create({
      data: { projectId: p.id, employeeId: emp.id, amountMinor: BigInt(input.amountMinor), currency: p.currency, reason: input.reason, createdById: actor.userId },
    });
    await audit(tx, actor.userId, {
      action: "staff_allocation.add",
      entity: "project",
      entityId: p.id,
      summary: `${input.amountMinor > 0 ? "Allocated" : "Reduced allocation"} ${formatMoney(Math.abs(input.amountMinor), p.currency)} for ${emp.fullName}: ${input.reason}`,
    });
    return { id: row.id };
  });
}

/** Pays a project-basis person: an EXPENSE in "Project-basis payout", limited to what is still due. */
export async function recordPayout(actor: Actor, raw: Record<string, unknown>, files: Upload[] = []) {
  actor.require("finance.entry.create");
  const input = payoutInput.parse(raw);
  if (input.occurredOn > todayISO()) throw new AppError("The date can't be in the future.", "INVALID", { occurredOn: "Pick today or an earlier date." });
  const stored = await storeUploads(files);
  const e = await db.$transaction(async (tx) => {
    const p = await projectFor(tx, input.projectId);
    const emp = await tx.employee.findUnique({ where: { id: input.employeeId }, select: { id: true, fullName: true } });
    if (!emp) throw new AppError("That person no longer exists.", "INVALID", { employeeId: "Pick another person." });
    const t = await staffTotals(tx, p.id, emp.id);
    const due = t.allocated - t.paid;
    if (t.allocated <= 0) throw new AppError(`Nothing is agreed for ${emp.fullName} on ${p.name} yet. Add their amount first.`, "INVALID", { employeeId: "Add an agreed amount first." });
    if (input.amountMinor > due) throw new AppError(`That is more than the ${formatMoney(due, p.currency)} still due to ${emp.fullName}.`, "INVALID", { amount: `At most ${formatMoney(due, p.currency)}.` });
    const row = await appendLedgerEntry(tx, {
      kind: "EXPENSE",
      direction: "OUT",
      amountMinor: BigInt(input.amountMinor),
      currency: p.currency,
      categoryId: await categoryIdByKey(tx, "project_payout"),
      occurredOn: dateOnly(input.occurredOn),
      projectId: p.id,
      clientId: null,
      employeeId: emp.id,
      documentId: null,
      method: input.method ?? null,
      reference: input.reference ?? null,
      description: `Payout to ${emp.fullName} for ${p.name}${input.note ? `: ${input.note}` : ""}`.slice(0, 500),
      createdById: actor.userId,
    });
    await attach(tx, actor, row.id, p.id, stored);
    await audit(tx, actor.userId, { action: "payout.record", entity: "ledger_entry", entityId: row.id, summary: `Paid ${emp.fullName} ${formatMoney(input.amountMinor, p.currency)} for ${p.code}` });
    await emit(tx, "ledger.recorded", { entryId: row.id });
    return row;
  });
  dispatchSoon();
  return { id: e.id, entryNo: e.entryNo };
}

// ───────── categories ─────────

function slug(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 40);
}

export async function createCategory(actor: Actor, raw: Record<string, unknown>) {
  actor.require("finance.categories.manage");
  const input = categoryInput.parse(raw);
  return db.$transaction(async (tx) => {
    if (await tx.ledgerCategory.findFirst({ where: { name: { equals: input.name, mode: "insensitive" } } })) throw new AppError("A category with that name exists.", "INVALID", { name: "Use another name." });
    let key = slug(input.name) || "category";
    if (await tx.ledgerCategory.findUnique({ where: { key } })) key = `${key}_${Date.now().toString(36)}`;
    const c = await tx.ledgerCategory.create({ data: { key, name: input.name, direction: input.direction, sortOrder: 500 } });
    await audit(tx, actor.userId, { action: "ledger_category.create", entity: "ledger_category", entityId: c.id, summary: `Added category ${c.name}` });
    return { id: c.id };
  });
}

export async function renameCategory(actor: Actor, id: string, raw: Record<string, unknown>) {
  actor.require("finance.categories.manage");
  const { name } = categoryInput.pick({ name: true }).parse(raw);
  await db.$transaction(async (tx) => {
    const c = await tx.ledgerCategory.findUnique({ where: { id } });
    if (!c) throw new NotFoundError("Category");
    if (await tx.ledgerCategory.findFirst({ where: { id: { not: id }, name: { equals: name, mode: "insensitive" } } })) throw new AppError("A category with that name exists.", "INVALID", { name: "Use another name." });
    await tx.ledgerCategory.update({ where: { id }, data: { name } });
    await audit(tx, actor.userId, { action: "ledger_category.rename", entity: "ledger_category", entityId: id, summary: `Renamed category ${c.name} to ${name}` });
  });
}

/** System categories used by BOS itself (payments, payouts) can't be archived. */
const SYSTEM_CATEGORIES = new Set(["client_payment", "advance", "project_payout", "adjustment"]);

export async function setCategoryArchived(actor: Actor, id: string, archived: boolean) {
  actor.require("finance.categories.manage");
  await db.$transaction(async (tx) => {
    const c = await tx.ledgerCategory.findUnique({ where: { id } });
    if (!c) throw new NotFoundError("Category");
    if (archived && SYSTEM_CATEGORIES.has(c.key)) throw new AppError(`"${c.name}" is used by BOS itself and can't be archived.`, "CONFLICT");
    await tx.ledgerCategory.update({ where: { id }, data: { archived } });
    await audit(tx, actor.userId, { action: archived ? "ledger_category.archive" : "ledger_category.restore", entity: "ledger_category", entityId: id, summary: `${archived ? "Archived" : "Restored"} category ${c.name}` });
  });
}

export { signedOf };
export type { EntryInput as EntryFormInput } from "./schema";
