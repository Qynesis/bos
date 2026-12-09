import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "@/platform/audit";
import { dispatchSoon, emit } from "@/platform/events/outbox";
import { AppError, ForbiddenError, NotFoundError } from "@/platform/errors";
import { dateOnly, todayISO } from "@/platform/lib/dates";
import { MAX_PIN_DAYS, announcementInput, audienceLabel, type Audience } from "./schema";

type Scoped = { audience: Audience; projectId: string | null };

/** Company-wide and department announcements need the permission company-wide; project ones, on that project. */
export function canPostTo(actor: Actor, a: Scoped) {
  return a.audience === "PROJECT" ? actor.can("announcements.post", a.projectId) : actor.can("announcements.post");
}

/** Who may see read receipts and withdraw: the author and whoever could have posted it. */
export function canManageAnnouncement(actor: Actor, a: Scoped & { authorId: string }) {
  return a.authorId === actor.userId || canPostTo(actor, a);
}

/** The people an announcement is for (active accounts), computed live so newcomers see it too. */
export function audienceWhere(a: { audience: Audience; departmentId: string | null; projectId: string | null }): Prisma.UserWhereInput {
  const employee: Prisma.EmployeeWhereInput = { status: { not: "EXITED" } };
  if (a.audience === "DEPARTMENT") employee.departmentId = a.departmentId;
  if (a.audience === "PROJECT") employee.projectMembers = { some: { projectId: a.projectId!, removedAt: null } };
  return { disabledAt: null, employee: { is: employee } };
}

export async function audienceUserIds(a: { audience: Audience; departmentId: string | null; projectId: string | null }) {
  const users = await db.user.findMany({ where: audienceWhere(a), select: { id: true } });
  return users.map((u) => u.id);
}

export async function postAnnouncement(actor: Actor, raw: Record<string, unknown>) {
  const input = announcementInput.parse({ ...raw, requireAck: raw.requireAck === "on" || raw.requireAck === true });
  const scope = { audience: input.audience, projectId: input.audience === "PROJECT" ? input.projectId : null };
  if (!canPostTo(actor, scope))
    throw new ForbiddenError(input.audience === "PROJECT" ? "You can't post announcements to this project's team." : "You can post announcements to your projects' teams only.");
  const departmentId = input.audience === "DEPARTMENT" ? input.departmentId : null;
  const projectId = scope.projectId;
  const [department, project] = await Promise.all([
    departmentId ? db.department.findUnique({ where: { id: departmentId }, select: { id: true, name: true, archived: true } }) : null,
    projectId ? db.project.findUnique({ where: { id: projectId }, select: { id: true, name: true } }) : null,
  ]);
  if (departmentId && (!department || department.archived)) throw new AppError("Choose an active department.", "INVALID", { departmentId: "Choose an active department." });
  if (projectId && !project) throw new AppError("Choose a project.", "INVALID", { projectId: "Choose a project." });
  const today = todayISO();
  if (input.pinnedUntil) {
    if (input.pinnedUntil < today) throw new AppError("The pin date has passed. Choose today or later.", "INVALID", { pinnedUntil: "Choose today or later." });
    const max = new Date(Date.parse(`${today}T00:00:00Z`) + MAX_PIN_DAYS * 86_400_000).toISOString().slice(0, 10);
    if (input.pinnedUntil > max) throw new AppError(`Pin it for at most ${MAX_PIN_DAYS} days.`, "INVALID", { pinnedUntil: `At most ${MAX_PIN_DAYS} days.` });
  }
  const audienceSize = await db.user.count({ where: audienceWhere({ audience: input.audience, departmentId, projectId }) });
  if (!audienceSize) throw new AppError("Nobody with an account is in this audience yet.", "INVALID", { audience: "Nobody to tell yet." });

  const a = await db.$transaction(async (tx) => {
    const a = await tx.announcement.create({
      data: {
        title: input.title,
        body: input.body,
        audience: input.audience,
        departmentId,
        projectId,
        pinnedUntil: input.pinnedUntil ? dateOnly(input.pinnedUntil) : null,
        requireAck: input.requireAck,
        authorId: actor.userId,
      },
    });
    // The author has obviously read it.
    await tx.announcementRead.create({ data: { announcementId: a.id, userId: actor.userId, ackAt: input.requireAck ? new Date() : null } });
    await audit(tx, actor.userId, {
      action: "announcement.post",
      entity: "announcement",
      entityId: a.id,
      summary: `Announcement to ${audienceLabel({ audience: input.audience, department, project })}: ${input.title}`,
      data: { audience: input.audience, departmentId, projectId, requireAck: input.requireAck, pinnedUntil: input.pinnedUntil ?? null },
    });
    await emit(tx, "announcement.posted", { announcementId: a.id });
    return a;
  });
  dispatchSoon();
  return a;
}

async function load(id: string) {
  const a = await db.announcement.findUnique({ where: { id } });
  if (!a) throw new NotFoundError("Announcement");
  return a;
}

/** Is this person in the announcement's audience (or managing it)? */
export async function canSeeAnnouncement(actor: Actor, a: { id: string; audience: Audience; departmentId: string | null; projectId: string | null; authorId: string }) {
  if (canManageAnnouncement(actor, a)) return true;
  return (await db.user.count({ where: { AND: [{ id: actor.userId }, audienceWhere(a)] } })) > 0;
}

export async function markSeen(actor: Actor, id: string) {
  const a = await load(id);
  if (!(await canSeeAnnouncement(actor, a))) return;
  await db.announcementRead.upsert({
    where: { announcementId_userId: { announcementId: id, userId: actor.userId } },
    create: { announcementId: id, userId: actor.userId },
    update: {},
  });
}

export async function acknowledge(actor: Actor, id: string) {
  const a = await load(id);
  if (a.withdrawnAt) throw new AppError("This announcement was withdrawn.", "CONFLICT");
  if (!(await canSeeAnnouncement(actor, a))) throw new NotFoundError("Announcement");
  const now = new Date();
  await db.announcementRead.upsert({
    where: { announcementId_userId: { announcementId: id, userId: actor.userId } },
    create: { announcementId: id, userId: actor.userId, seenAt: now, ackAt: now },
    update: { ackAt: now },
  });
}

export async function withdrawAnnouncement(actor: Actor, id: string, reason?: string) {
  const a = await load(id);
  if (!canManageAnnouncement(actor, a)) throw new ForbiddenError();
  if (a.withdrawnAt) return;
  await db.$transaction(async (tx) => {
    await tx.announcement.update({ where: { id }, data: { withdrawnAt: new Date(), withdrawnById: actor.userId, pinnedUntil: null } });
    await audit(tx, actor.userId, { action: "announcement.withdraw", entity: "announcement", entityId: id, summary: `Announcement withdrawn: ${a.title}${reason ? ` (${reason})` : ""}` });
  });
}

export async function unpinAnnouncement(actor: Actor, id: string) {
  const a = await load(id);
  if (!canManageAnnouncement(actor, a)) throw new ForbiddenError();
  if (!a.pinnedUntil) return;
  await db.$transaction(async (tx) => {
    await tx.announcement.update({ where: { id }, data: { pinnedUntil: null } });
    await audit(tx, actor.userId, { action: "announcement.unpin", entity: "announcement", entityId: id, summary: `Announcement unpinned: ${a.title}` });
  });
}
