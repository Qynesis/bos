import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { createCredentialUser } from "@/platform/auth/auth";
import { audit, diff } from "@/platform/audit";
import { emit, dispatchSoon } from "@/platform/events/outbox";
import { nextNumber } from "@/platform/numbering";
import { AppError, NotFoundError } from "@/platform/errors";
import { appUrl, hashToken, newToken } from "@/platform/lib/tokens";
import { dateOnly } from "@/platform/lib/dates";
import { isCurrencyCode, parseMoney } from "@/platform/money";
import { reqStr } from "@/platform/lib/zod";
import { acceptInviteInput, compensationInput, employeeInput, SENSITIVE_EMPLOYEE_FIELDS, type EmployeeInput } from "./schema";

const INVITE_DAYS = 7;

function toData(input: ReturnType<typeof employeeInput.parse>, includeSensitive: boolean) {
  const base = {
    fullName: input.fullName,
    workEmail: input.workEmail,
    phone: input.phone ?? null,
    designationId: input.designationId ?? null,
    departmentId: input.departmentId ?? null,
    employmentType: input.employmentType,
    payBasis: input.payBasis,
    status: input.status,
    joinedOn: input.joinedOn ? dateOnly(input.joinedOn) : null,
    exitedOn: input.exitedOn ? dateOnly(input.exitedOn) : null,
    managerId: input.managerId ?? null,
    skills: (input.skills ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  };
  if (!includeSensitive) return base;
  return {
    ...base,
    personalEmail: input.personalEmail ?? null,
    dateOfBirth: input.dateOfBirth ? dateOnly(input.dateOfBirth) : null,
    nationalId: input.nationalId ?? null,
    address: input.address ?? null,
    emergencyContact: input.emergencyContact ?? null,
    bankDetails: input.bankDetails ?? null,
    notes: input.notes ?? null,
  };
}

export async function createEmployee(actor: Actor, raw: EmployeeInput) {
  actor.require("employees.manage");
  const input = employeeInput.parse(raw);
  const exists = await db.employee.findUnique({ where: { workEmail: input.workEmail } });
  if (exists) throw new AppError("Someone already uses this work email.", "CONFLICT", { workEmail: "Already in use." });
  return db.$transaction(async (tx) => {
    const code = await nextNumber(tx, "EMPLOYEE");
    const e = await tx.employee.create({ data: { code, ...toData(input, actor.can("employees.sensitive.view")) } });
    await audit(tx, actor.userId, { action: "employee.create", entity: "employee", entityId: e.id, summary: `Added ${e.fullName} (${code})` });
    return e;
  });
}

export async function updateEmployee(actor: Actor, id: string, raw: EmployeeInput) {
  actor.require("employees.manage");
  const input = employeeInput.parse(raw);
  const before = await db.employee.findUnique({ where: { id } });
  if (!before) throw new NotFoundError("Employee");
  if (input.managerId === id) throw new AppError("A person can't report to themselves.", "INVALID", { managerId: "Choose someone else." });
  const data = toData(input, actor.can("employees.sensitive.view"));
  return db.$transaction(async (tx) => {
    const e = await tx.employee.update({ where: { id }, data });
    // Sensitive values are never written to the audit trail in clear text.
    const changes = diff(before as unknown as Record<string, unknown>, data) as Record<string, unknown>;
    for (const k of SENSITIVE_EMPLOYEE_FIELDS) if (k in changes) changes[k] = { changed: true };
    await audit(tx, actor.userId, { action: "employee.update", entity: "employee", entityId: id, summary: `Updated ${e.fullName}`, data: changes as never });
    if (before.status !== "EXITED" && e.status === "EXITED" && e.userId) {
      // Leaving the company turns sign-in off; history stays attributed.
      await tx.user.update({ where: { id: e.userId }, data: { disabledAt: new Date() } });
      await tx.session.deleteMany({ where: { userId: e.userId } });
      await audit(tx, actor.userId, { action: "user.disable", entity: "user", entityId: e.userId, summary: `Sign-in turned off: ${e.fullName} left` });
    }
    return e;
  });
}

/** Creates an invitation link (emailed, and returned so it can be copied or shared on WhatsApp). */
export async function inviteEmployee(actor: Actor, employeeId: string) {
  actor.require("employees.manage");
  const e = await db.employee.findUnique({ where: { id: employeeId } });
  if (!e) throw new NotFoundError("Employee");
  if (e.userId) throw new AppError(`${e.fullName} already has an account.`, "CONFLICT");
  if (e.status === "EXITED") throw new AppError("This person has left the company.", "CONFLICT");
  const { token, hash } = newToken();
  const url = appUrl(`/invite/${token}`);
  await db.$transaction(async (tx) => {
    await tx.invitation.updateMany({ where: { employeeId, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    const inv = await tx.invitation.create({
      data: { email: e.workEmail, employeeId, tokenHash: hash, expiresAt: new Date(Date.now() + INVITE_DAYS * 86400_000), invitedById: actor.userId },
    });
    await audit(tx, actor.userId, { action: "employee.invite", entity: "employee", entityId: employeeId, summary: `Invited ${e.workEmail}` });
    await emit(tx, "employee.invited", { invitationId: inv.id, url });
  });
  dispatchSoon();
  return { url, email: e.workEmail, phone: e.phone };
}

export async function getInvitation(token: string) {
  const inv = await db.invitation.findUnique({ where: { tokenHash: hashToken(token) }, include: { employee: true } });
  if (!inv || inv.revokedAt || inv.acceptedAt || inv.expiresAt < new Date()) return null;
  return { email: inv.email, name: inv.employee.fullName };
}

export async function acceptInvitation(raw: { token: string; name: string; password: string }) {
  const input = acceptInviteInput.parse(raw);
  const inv = await db.invitation.findUnique({ where: { tokenHash: hashToken(input.token) }, include: { employee: true } });
  if (!inv || inv.revokedAt || inv.acceptedAt || inv.expiresAt < new Date())
    throw new AppError("This invitation has expired or was already used. Ask HR to send a new one.", "CONFLICT");
  if (inv.employee.userId) throw new AppError("This person already has an account. Sign in instead.", "CONFLICT");
  const existing = await db.user.findUnique({ where: { email: inv.email.toLowerCase() } });
  if (existing) throw new AppError("An account with this email already exists. Sign in instead.", "CONFLICT");

  const user = await createCredentialUser({ email: inv.email, name: input.name, password: input.password });
  await db.$transaction(async (tx) => {
    await tx.invitation.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } });
    await tx.employee.update({ where: { id: inv.employeeId }, data: { userId: user.id } });
    const staff = await tx.role.findUnique({ where: { key: "staff" } });
    if (staff) await tx.roleAssignment.create({ data: { userId: user.id, roleId: staff.id, assignedById: inv.invitedById } });
    await audit(tx, user.id, { action: "employee.join", entity: "employee", entityId: inv.employeeId, summary: `${input.name} accepted the invitation` });
  });
  return { email: inv.email };
}

export async function recordCompensation(actor: Actor, employeeId: string, raw: Record<string, unknown>) {
  actor.require("employees.compensation.manage");
  const input = compensationInput.parse(raw);
  if (!isCurrencyCode(input.currency)) throw new AppError("Choose a valid currency.", "INVALID", { currency: "Invalid currency." });
  const minor = parseMoney(input.monthly, input.currency);
  if (minor === null || minor < 0) throw new AppError("Enter a valid amount.", "INVALID", { monthly: "Enter a number." });
  const e = await db.employee.findUnique({ where: { id: employeeId } });
  if (!e) throw new NotFoundError("Employee");
  return db.$transaction(async (tx) => {
    const rec = await tx.compensationRecord.create({
      data: { employeeId, effectiveFrom: dateOnly(input.effectiveFrom), monthlyMinor: BigInt(minor), currency: input.currency, reason: input.reason, createdById: actor.userId },
    });
    await audit(tx, actor.userId, { action: "compensation.record", entity: "employee", entityId: employeeId, summary: `Salary record for ${e.fullName}` });
    return rec;
  });
}

export async function setSignInEnabled(actor: Actor, employeeId: string, enabled: boolean) {
  actor.require("access.assign");
  const e = await db.employee.findUnique({ where: { id: employeeId } });
  if (!e?.userId) throw new NotFoundError("Account");
  if (e.userId === actor.userId && !enabled) throw new AppError("You can't turn off your own sign-in.");
  if (!enabled && !actor.access.isSuperAdmin) {
    const owner = await db.roleAssignment.findFirst({ where: { userId: e.userId, role: { key: { in: ["superadmin", "ceo"] } } }, select: { role: { select: { name: true } } } });
    if (owner) throw new AppError(`You can't turn off a ${owner.role.name}'s sign-in.`, "FORBIDDEN");
  }
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: e.userId! }, data: { disabledAt: enabled ? null : new Date() } });
    if (!enabled) await tx.session.deleteMany({ where: { userId: e.userId! } });
    await audit(tx, actor.userId, { action: enabled ? "user.enable" : "user.disable", entity: "user", entityId: e.userId, summary: `${enabled ? "Turned on" : "Turned off"} sign-in for ${e.fullName}` });
  });
}

export async function revokeInvitation(actor: Actor, invitationId: string) {
  actor.require("employees.manage");
  const inv = await db.invitation.findUnique({ where: { id: invitationId }, include: { employee: { select: { fullName: true } } } });
  if (!inv) throw new NotFoundError("Invitation");
  if (inv.acceptedAt) throw new AppError("This invitation was already used to create an account.", "CONFLICT");
  if (inv.revokedAt) return;
  await db.$transaction(async (tx) => {
    await tx.invitation.update({ where: { id: invitationId }, data: { revokedAt: new Date() } });
    await audit(tx, actor.userId, { action: "employee.invite.revoke", entity: "employee", entityId: inv.employeeId, summary: `Cancelled the invitation for ${inv.employee.fullName}` });
  });
}

const orgName = (label: string) => reqStr(label, 80);

/** Departments and job titles are small lists kept in People; archived ones stay on past records. */
export async function createOrgItem(actor: Actor, kind: "department" | "designation", raw: unknown) {
  actor.require("employees.manage");
  const name = orgName(kind === "department" ? "Department" : "Job title").parse(raw);
  const existing = kind === "department" ? await db.department.findUnique({ where: { name } }) : await db.designation.findUnique({ where: { name } });
  if (existing && !existing.archived) throw new AppError(`“${name}” already exists.`, "CONFLICT", { name: "Already exists." });
  return db.$transaction(async (tx) => {
    const row = existing
      ? kind === "department"
        ? await tx.department.update({ where: { id: existing.id }, data: { archived: false } })
        : await tx.designation.update({ where: { id: existing.id }, data: { archived: false } })
      : kind === "department"
        ? await tx.department.create({ data: { name } })
        : await tx.designation.create({ data: { name } });
    await audit(tx, actor.userId, { action: `${kind}.create`, entity: kind, entityId: row.id, summary: `Added ${kind === "department" ? "department" : "job title"} ${name}` });
    return { id: row.id, name: row.name };
  });
}

export async function renameOrgItem(actor: Actor, kind: "department" | "designation", id: string, raw: unknown) {
  actor.require("employees.manage");
  const name = orgName(kind === "department" ? "Department" : "Job title").parse(raw);
  const clash = kind === "department" ? await db.department.findUnique({ where: { name } }) : await db.designation.findUnique({ where: { name } });
  if (clash && clash.id !== id) throw new AppError(`“${name}” already exists.`, "CONFLICT", { name: "Already exists." });
  await db.$transaction(async (tx) => {
    if (kind === "department") await tx.department.update({ where: { id }, data: { name } });
    else await tx.designation.update({ where: { id }, data: { name } });
    await audit(tx, actor.userId, { action: `${kind}.rename`, entity: kind, entityId: id, summary: `Renamed to ${name}` });
  });
}

export async function setOrgItemArchived(actor: Actor, kind: "department" | "designation", id: string, archived: boolean) {
  actor.require("employees.manage");
  await db.$transaction(async (tx) => {
    const row = kind === "department" ? await tx.department.update({ where: { id }, data: { archived } }) : await tx.designation.update({ where: { id }, data: { archived } });
    await audit(tx, actor.userId, { action: `${kind}.${archived ? "archive" : "restore"}`, entity: kind, entityId: id, summary: `${archived ? "Archived" : "Restored"} ${row.name}` });
  });
}
