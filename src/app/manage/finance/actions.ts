"use server";
import { requireActor } from "@/platform/auth/actor";
import { runAction } from "@/platform/action";
import { AppError } from "@/platform/errors";
import { formToObject } from "@/platform/lib/zod";
import { formatMoney, parseMoney } from "@/platform/money";
import { db } from "@/platform/db";
import * as F from "@/modules/finance/service";

function amount(form: FormData, currency: string, field = "amount", label = "Enter the amount."): number {
  const v = parseMoney(String(form.get(field) ?? ""), currency);
  if (v === null || v <= 0) throw new AppError(label, "INVALID", { [field]: label });
  return v;
}

function files(form: FormData): File[] {
  return form.getAll("files").filter((f): f is File => typeof f !== "string");
}

function entryFields(form: FormData) {
  const o = formToObject(form);
  const currency = String(o.currency ?? "BDT").toUpperCase();
  return { ...o, currency, amountMinor: amount(form, currency, "amount", "Enter an amount greater than zero.") } as F.EntryFormInput;
}

export async function recordEntryAction(form: FormData) {
  return runAction(async () => {
    const actor = await requireActor();
    const uploads = await F.readUploads(files(form));
    const r = await F.recordEntry(actor, entryFields(form), uploads);
    return r;
  }, "Entry recorded");
}

export async function reverseEntryAction(id: string, form: FormData) {
  return runAction(async () => F.reverseEntry(await requireActor(), id, formToObject(form)), "Entry reversed");
}

export async function replaceEntryAction(id: string, form: FormData) {
  return runAction(async () => {
    const actor = await requireActor();
    const uploads = await F.readUploads(files(form));
    return F.replaceEntry(actor, id, { reason: form.get("reason") }, entryFields(form), uploads);
  }, "Entry replaced");
}

export async function adjustEntryAction(id: string, currency: string, form: FormData) {
  return runAction(async () => {
    const newAmountMinor = amount(form, currency, "amount", "Enter the correct amount.");
    return F.adjustEntry(await requireActor(), id, { reason: form.get("reason"), newAmountMinor });
  }, "Adjustment recorded");
}

export async function attachFilesAction(id: string, form: FormData) {
  return runAction(async () => {
    const actor = await requireActor();
    await F.attachFiles(actor, id, await F.readUploads(files(form)));
  }, "Files attached");
}

export async function checkIntegrityAction() {
  const res = await runAction(async () => F.checkIntegrity(await requireActor()));
  if (res.ok && res.data && !res.data.ok) return { ok: false as const, error: `The ledger check found a broken link at entry #${res.data.entryNo}. Rows were changed outside BOS; tell the CEO and don't record more until it is looked at.` };
  return res.ok ? { ...res, message: `Ledger check passed: all ${res.data.count} entries are intact.` } : res;
}

/** Signed change from "add"/"reduce" plus a positive amount, in the project's currency. */
async function signedForProject(form: FormData, projectId: string) {
  const p = await db.project.findUnique({ where: { id: projectId }, select: { currency: true } });
  if (!p) throw new AppError("That project no longer exists.");
  const v = amount(form, p.currency);
  return { value: form.get("change") === "reduce" ? -v : v, currency: p.currency };
}

export async function addBudgetAction(projectId: string, form: FormData) {
  return runAction(async () => {
    const { value, currency } = await signedForProject(form, projectId);
    await F.addBudget(await requireActor(), { ...formToObject(form), projectId, amountMinor: value });
    return { label: formatMoney(Math.abs(value), currency) };
  }, "Budget updated");
}

export async function addStaffAllocationAction(projectId: string, form: FormData) {
  return runAction(async () => {
    const { value } = await signedForProject(form, projectId);
    await F.addStaffAllocation(await requireActor(), { ...formToObject(form), projectId, amountMinor: value });
  }, "Agreed amount saved");
}

export async function recordPayoutAction(form: FormData) {
  return runAction(async () => {
    const actor = await requireActor();
    const o = formToObject(form);
    const p = await db.project.findUnique({ where: { id: String(o.projectId ?? "") }, select: { currency: true } });
    if (!p) throw new AppError("Choose the project.", "INVALID", { projectId: "Choose the project." });
    const uploads = await F.readUploads(files(form));
    return F.recordPayout(actor, { ...o, amountMinor: amount(form, p.currency, "amount", "Enter the amount paid.") }, uploads);
  }, "Payout recorded");
}

export async function createCategoryAction(form: FormData) {
  return runAction(async () => F.createCategory(await requireActor(), formToObject(form)), "Category added");
}

export async function renameCategoryAction(id: string, form: FormData) {
  return runAction(async () => F.renameCategory(await requireActor(), id, formToObject(form)), "Category renamed");
}

export async function setCategoryArchivedAction(id: string, archived: boolean) {
  return runAction(async () => F.setCategoryArchived(await requireActor(), id, archived), archived ? "Category archived" : "Category restored");
}
