import "server-only";
import { z } from "zod";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { audit } from "@/platform/audit";
import { EMAIL_TYPES } from "@/modules/notifications/notify";
import type { Prisma } from "@/generated/prisma/client";

const nameInput = z.object({ name: z.string().trim().min(2, "Enter your name.").max(120, "Keep the name under 120 characters.") });

/** My display name in BOS (sidebar, messages, audit). Payroll and HR keep the legal name on the staff record. */
export async function updateOwnName(actor: Actor, raw: Record<string, unknown>) {
  const { name } = nameInput.parse(raw);
  if (name === actor.name) return;
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: actor.userId }, data: { name } });
    await audit(tx, actor.userId, { action: "account.name.update", entity: "user", entityId: actor.userId, summary: `Changed their display name to ${name}`, data: { from: actor.name, to: name } });
  });
}

/** Which notification types also arrive by email. Anything not listed in the form is switched off. */
export async function setEmailPreferences(actor: Actor, form: FormData) {
  const email = Object.fromEntries(Object.keys(EMAIL_TYPES).map((k) => [k, form.get(k) === "on"]));
  const user = await db.user.findUniqueOrThrow({ where: { id: actor.userId }, select: { preferences: true } });
  const prefs = { ...((user.preferences ?? {}) as Record<string, unknown>), email };
  await db.user.update({ where: { id: actor.userId }, data: { preferences: prefs as Prisma.InputJsonValue } });
}

/** Account page data for the signed-in person. */
export async function getAccount(actor: Actor) {
  const [user, employee, sessions] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: actor.userId }, select: { name: true, email: true, twoFactorEnabled: true, preferences: true, createdAt: true } }),
    actor.employeeId
      ? db.employee.findUnique({
          where: { id: actor.employeeId },
          select: {
            fullName: true,
            code: true,
            designation: { select: { name: true } },
            signatory: { select: { id: true, displayName: true, title: true, active: true, signatureAsset: { select: { id: true } } } },
          },
        })
      : null,
    db.session.count({ where: { userId: actor.userId, expiresAt: { gt: new Date() } } }),
  ]);
  const prefs = (user.preferences ?? {}) as { email?: Record<string, boolean> };
  return {
    name: user.name,
    email: user.email,
    twoFactorEnabled: user.twoFactorEnabled,
    memberSince: user.createdAt,
    sessions,
    emailTypes: Object.entries(EMAIL_TYPES).map(([key, label]) => ({ key, label, on: prefs.email?.[key] !== false })),
    employee: employee
      ? {
          name: employee.fullName,
          code: employee.code,
          designation: employee.designation?.name ?? null,
          signatory: employee.signatory ? { ...employee.signatory, imageId: employee.signatory.signatureAsset?.id ?? null } : null,
        }
      : null,
  };
}
