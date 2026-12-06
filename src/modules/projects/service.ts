import "server-only";
import { db, type Tx } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { audit, diff } from "@/platform/audit";
import { dispatchSoon, emit } from "@/platform/events/outbox";
import { nextNumber } from "@/platform/numbering";
import { AppError, ForbiddenError, NotFoundError } from "@/platform/errors";
import { dateOnly, todayISO } from "@/platform/lib/dates";
import { memberInput, milestoneInput, projectInput, projectStatusLabel, requirementInput, statusChangeInput, type ProjectInput } from "./schema";

function toData(input: ReturnType<typeof projectInput.parse>) {
  return {
    name: input.name,
    clientId: input.clientId,
    summary: input.summary ?? null,
    status: input.status,
    priority: input.priority,
    startOn: input.startOn ? dateOnly(input.startOn) : null,
    clientDeliveryOn: input.clientDeliveryOn ? dateOnly(input.clientDeliveryOn) : null,
    internalDeliveryOn: input.internalDeliveryOn ? dateOnly(input.internalDeliveryOn) : null,
    driveUrl: input.driveUrl ?? null,
    repoUrl: input.repoUrl ?? null,
    currency: input.currency,
  };
}

/** Requirements captured from the client ("features", one per line) become the project's checklist. */
export function splitFeatures(text: string | null | undefined): string[] {
  return (text ?? "")
    .split(/\r?\n|;/)
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter((l) => l.length > 1)
    .slice(0, 100);
}

async function ensureProjectChannel(tx: Tx, project: { id: string; name: string; code: string }, actorId: string) {
  const existing = await tx.channel.findUnique({ where: { projectId: project.id } });
  if (existing) return existing;
  return tx.channel.create({
    data: {
      kind: "PROJECT",
      projectId: project.id,
      name: project.name,
      description: `Official communication for ${project.code}. Messages here are kept as the project record.`,
      formal: true,
      createdById: actorId,
    },
  });
}

/**
 * Creates a project (optionally from a client's requirements). Also creates the formal project channel,
 * imports the requirement checklist and can put a project manager on it straight away.
 */
export type CreateProjectInput = ProjectInput & { intakeId?: string | null; managerEmployeeId?: string | null; importRequirements?: boolean };

export async function createProject(actor: Actor, raw: CreateProjectInput) {
  actor.require("projects.create");
  const input = projectInput.parse(raw);
  const client = await db.client.findUnique({ where: { id: input.clientId }, select: { id: true, name: true, status: true } });
  if (!client) throw new AppError("Choose a client.", "INVALID", { clientId: "Choose a client." });
  const intake = raw.intakeId ? await db.intake.findUnique({ where: { id: raw.intakeId } }) : null;
  if (raw.intakeId && !intake) throw new NotFoundError("Requirements");
  if (intake) actor.require("intake.review");
  if (raw.managerEmployeeId) actor.require("projects.members.manage");
  const pmRole = raw.managerEmployeeId ? await db.role.findUnique({ where: { key: "project_manager" } }) : null;

  const project = await db.$transaction(async (tx) => {
    const code = await nextNumber(tx, "PROJECT");
    const p = await tx.project.create({ data: { ...toData(input), code, intakeId: intake?.id ?? null, createdById: actor.userId } });
    await ensureProjectChannel(tx, p, actor.userId);
    if (intake && raw.importRequirements !== false) {
      const lines = splitFeatures(intake.features);
      if (lines.length) await tx.projectRequirement.createMany({ data: lines.map((title, i) => ({ projectId: p.id, title, sortOrder: i })) });
      await tx.intake.update({ where: { id: intake.id }, data: { status: "CONVERTED", reviewedById: actor.userId } });
    }
    if (raw.managerEmployeeId && pmRole) {
      await tx.projectMember.create({ data: { projectId: p.id, employeeId: raw.managerEmployeeId, roleId: pmRole.id, createdById: actor.userId } });
    }
    if (client.status === "LEAD" && (input.status === "ACTIVE" || input.status === "QUOTED")) {
      await tx.client.update({ where: { id: client.id }, data: { status: "ACTIVE" } });
    }
    await audit(tx, actor.userId, { action: "project.create", entity: "project", entityId: p.id, summary: `Created ${code} “${p.name}” for ${client.name}${intake ? " from requirements" : ""}` });
    await emit(tx, "project.created", { projectId: p.id });
    return p;
  });
  dispatchSoon();
  return project;
}

async function getOrThrow(id: string) {
  const p = await db.project.findUnique({ where: { id } });
  if (!p) throw new NotFoundError("Project");
  return p;
}

export async function updateProject(actor: Actor, id: string, raw: ProjectInput) {
  actor.require("projects.update", id);
  const before = await getOrThrow(id);
  const input = projectInput.parse(raw);
  const data = toData(input);
  return db.$transaction(async (tx) => {
    const p = await tx.project.update({ where: { id }, data });
    if (before.name !== p.name) await tx.channel.updateMany({ where: { projectId: id }, data: { name: p.name } });
    await audit(tx, actor.userId, { action: "project.update", entity: "project", entityId: id, summary: `Updated ${p.code}`, data: diff(before, data) });
    return p;
  });
}

export async function changeProjectStatus(actor: Actor, id: string, raw: Record<string, unknown>) {
  actor.require("projects.update", id);
  const before = await getOrThrow(id);
  const input = statusChangeInput.parse(raw);
  if (before.status === input.status) return before;
  if ((input.status === "CANCELLED" || input.status === "ON_HOLD") && !input.note)
    throw new AppError("Add a short reason so the team knows why.", "INVALID", { note: "Required for this status." });
  return db.$transaction(async (tx) => {
    const p = await tx.project.update({ where: { id }, data: { status: input.status } });
    await audit(tx, actor.userId, {
      action: "project.status",
      entity: "project",
      entityId: id,
      summary: `${p.code}: ${projectStatusLabel[before.status]} → ${projectStatusLabel[input.status]}${input.note ? ` (${input.note})` : ""}`,
      data: { from: before.status, to: input.status, note: input.note ?? null },
    });
    return p;
  });
}

// ── Members ────────────────────────────────────────────────────────────────

export async function addMember(actor: Actor, projectId: string, raw: Record<string, unknown>) {
  actor.require("projects.members.manage", projectId);
  const input = memberInput.parse(raw);
  const [project, role, employee] = await Promise.all([
    getOrThrow(projectId),
    db.role.findUnique({ where: { id: input.roleId } }),
    db.employee.findUnique({ where: { id: input.employeeId }, select: { id: true, fullName: true, status: true } }),
  ]);
  if (!role || role.scope !== "PROJECT") throw new AppError("Choose a project role.", "INVALID", { roleId: "Choose a project role." });
  if (!employee || employee.status === "EXITED") throw new AppError("Choose an active person.", "INVALID", { employeeId: "Choose an active person." });
  // Project roles carry permissions; nobody may hand out permissions they don't hold on this project.
  if (!actor.access.isCeo) {
    const perms = await db.rolePermission.findMany({ where: { roleId: role.id }, select: { permissionKey: true } });
    const missing = perms.filter((p) => !actor.can(p.permissionKey as never, projectId));
    if (missing.length) throw new ForbiddenError(`You can't give the ${role.name} role here: it includes access you don't have on this project.`);
  }
  const dup = await db.projectMember.findFirst({ where: { projectId, employeeId: employee.id, roleId: role.id, removedAt: null } });
  if (dup) throw new AppError(`${employee.fullName} is already ${role.name} on this project.`, "CONFLICT");
  const m = await db.$transaction(async (tx) => {
    const m = await tx.projectMember.create({
      data: { projectId, employeeId: employee.id, roleId: role.id, payBasis: input.payBasis, fromOn: input.fromOn ? dateOnly(input.fromOn) : null, createdById: actor.userId },
    });
    await audit(tx, actor.userId, { action: "project.member.add", entity: "project", entityId: projectId, summary: `${employee.fullName} joined ${project.code} as ${role.name}` });
    await emit(tx, "project.member_assigned", { projectId, employeeId: employee.id, roleName: role.name });
    return m;
  });
  dispatchSoon();
  return m;
}

export async function removeMember(actor: Actor, memberId: string, reason?: string) {
  const m = await db.projectMember.findUnique({ where: { id: memberId }, include: { employee: { select: { fullName: true } }, role: { select: { name: true } }, project: { select: { code: true } } } });
  if (!m || m.removedAt) throw new NotFoundError("Project member");
  actor.require("projects.members.manage", m.projectId);
  await db.$transaction(async (tx) => {
    await tx.projectMember.update({ where: { id: memberId }, data: { removedAt: new Date(), toOn: dateOnly(todayISO()) } });
    await audit(tx, actor.userId, { action: "project.member.remove", entity: "project", entityId: m.projectId, summary: `${m.employee.fullName} left ${m.project.code} (${m.role.name})${reason ? `: ${reason}` : ""}` });
  });
}

// ── Requirements ───────────────────────────────────────────────────────────

export async function addRequirement(actor: Actor, projectId: string, raw: Record<string, unknown>) {
  actor.require("projects.update", projectId);
  const input = requirementInput.parse(raw);
  const last = await db.projectRequirement.findFirst({ where: { projectId }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  await db.$transaction(async (tx) => {
    const r = await tx.projectRequirement.create({ data: { projectId, title: input.title, detail: input.detail ?? null, acceptance: input.acceptance ?? null, sortOrder: (last?.sortOrder ?? -1) + 1 } });
    await audit(tx, actor.userId, { action: "project.requirement.add", entity: "project", entityId: projectId, summary: `Requirement added: ${r.title}` });
  });
}

export async function updateRequirement(actor: Actor, id: string, raw: Record<string, unknown>) {
  const r = await db.projectRequirement.findUnique({ where: { id } });
  if (!r) throw new NotFoundError("Requirement");
  actor.require("projects.update", r.projectId);
  const input = requirementInput.parse(raw);
  const data = { title: input.title, detail: input.detail ?? null, acceptance: input.acceptance ?? null };
  await db.$transaction(async (tx) => {
    await tx.projectRequirement.update({ where: { id }, data });
    await audit(tx, actor.userId, { action: "project.requirement.update", entity: "project", entityId: r.projectId, summary: `Requirement edited: ${input.title}`, data: diff(r, data) });
  });
}

export async function toggleRequirement(actor: Actor, id: string, done: boolean) {
  const r = await db.projectRequirement.findUnique({ where: { id } });
  if (!r) throw new NotFoundError("Requirement");
  // Members working on the project can tick requirements; editing them needs projects.update.
  if (!actor.can("projects.update", r.projectId) && !actor.access.memberProjectIds.has(r.projectId)) throw new ForbiddenError();
  await db.$transaction(async (tx) => {
    await tx.projectRequirement.update({ where: { id }, data: { done } });
    await audit(tx, actor.userId, { action: done ? "project.requirement.done" : "project.requirement.reopen", entity: "project", entityId: r.projectId, summary: `${done ? "Done" : "Reopened"}: ${r.title}` });
  });
}

export async function removeRequirement(actor: Actor, id: string) {
  const r = await db.projectRequirement.findUnique({ where: { id } });
  if (!r) throw new NotFoundError("Requirement");
  actor.require("projects.update", r.projectId);
  await db.$transaction(async (tx) => {
    await tx.projectRequirement.delete({ where: { id } });
    await audit(tx, actor.userId, { action: "project.requirement.remove", entity: "project", entityId: r.projectId, summary: `Requirement removed: ${r.title}`, data: { title: r.title, detail: r.detail } });
  });
}

export async function reorderRequirements(actor: Actor, projectId: string, ids: string[]) {
  actor.require("projects.update", projectId);
  await db.$transaction(ids.map((id, i) => db.projectRequirement.updateMany({ where: { id, projectId }, data: { sortOrder: i } })));
}

// ── Milestones ─────────────────────────────────────────────────────────────

export async function addMilestone(actor: Actor, projectId: string, raw: Record<string, unknown>) {
  actor.require("projects.update", projectId);
  const input = milestoneInput.parse(raw);
  const last = await db.projectMilestone.findFirst({ where: { projectId }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  await db.$transaction(async (tx) => {
    await tx.projectMilestone.create({ data: { projectId, title: input.title, dueOn: input.dueOn ? dateOnly(input.dueOn) : null, sortOrder: (last?.sortOrder ?? -1) + 1 } });
    await audit(tx, actor.userId, { action: "project.milestone.add", entity: "project", entityId: projectId, summary: `Milestone added: ${input.title}${input.dueOn ? ` (due ${input.dueOn})` : ""}` });
  });
}

export async function updateMilestone(actor: Actor, id: string, raw: Record<string, unknown>) {
  const m = await db.projectMilestone.findUnique({ where: { id } });
  if (!m) throw new NotFoundError("Milestone");
  actor.require("projects.update", m.projectId);
  const input = milestoneInput.parse(raw);
  const data = { title: input.title, dueOn: input.dueOn ? dateOnly(input.dueOn) : null };
  await db.$transaction(async (tx) => {
    await tx.projectMilestone.update({ where: { id }, data });
    await audit(tx, actor.userId, { action: "project.milestone.update", entity: "project", entityId: m.projectId, summary: `Milestone edited: ${input.title}`, data: diff(m, data) });
  });
}

export async function toggleMilestone(actor: Actor, id: string, done: boolean) {
  const m = await db.projectMilestone.findUnique({ where: { id } });
  if (!m) throw new NotFoundError("Milestone");
  actor.require("projects.update", m.projectId);
  await db.$transaction(async (tx) => {
    await tx.projectMilestone.update({ where: { id }, data: { doneAt: done ? new Date() : null } });
    await audit(tx, actor.userId, { action: done ? "project.milestone.done" : "project.milestone.reopen", entity: "project", entityId: m.projectId, summary: `${done ? "Reached" : "Reopened"}: ${m.title}` });
  });
}

export async function removeMilestone(actor: Actor, id: string) {
  const m = await db.projectMilestone.findUnique({ where: { id } });
  if (!m) throw new NotFoundError("Milestone");
  actor.require("projects.update", m.projectId);
  await db.$transaction(async (tx) => {
    await tx.projectMilestone.delete({ where: { id } });
    await audit(tx, actor.userId, { action: "project.milestone.remove", entity: "project", entityId: m.projectId, summary: `Milestone removed: ${m.title}` });
  });
}
