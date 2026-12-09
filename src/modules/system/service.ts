import "server-only";
import { db } from "@/platform/db";
import type { Actor } from "@/platform/auth/actor";
import { audit } from "@/platform/audit";
import { AppError } from "@/platform/errors";
import { dispatchOutbox, dispatchSoon, MAX_ATTEMPTS, retryOutboxEvent } from "@/platform/events/outbox";
import { actionEmail, deliverMail, mailConfigured } from "@/platform/mail";

/** Sends a test email to the signed-in person right now, so a wrong setting shows its real error. */
export async function sendTestEmail(actor: Actor) {
  actor.require("settings.manage");
  if (!mailConfigured()) throw new AppError("No mail server is set. Add SMTP_HOST and the login to .env, then restart BOS.");
  try {
    await deliverMail({
      to: actor.email,
      subject: "Qynesis BOS test email",
      html: actionEmail({ heading: "Email works", intro: "This test was sent from Settings → System. Invitations, password resets and notifications use the same mail server." }),
    });
  } catch (e) {
    throw new AppError(`The mail server refused the email: ${e instanceof Error ? e.message : String(e)}`);
  }
  return actor.email;
}

/** Puts one parked event (or all of them) back in line and runs the dispatcher straight away. */
export async function retryParked(actor: Actor, id: string | null) {
  actor.require("settings.manage");
  const ids = id
    ? [id]
    : (await db.outboxEvent.findMany({ where: { processedAt: null, attempts: { gte: MAX_ATTEMPTS } }, select: { id: true } })).map((e) => e.id);
  if (!ids.length) return 0;
  for (const e of ids) await retryOutboxEvent(e);
  await db.$transaction((tx) => audit(tx, actor.userId, { action: "system.retry", entity: "system", entityId: null, summary: `Retried ${ids.length} stuck background ${ids.length === 1 ? "task" : "tasks"}` }));
  await dispatchOutbox(ids.length);
  dispatchSoon();
  return ids.length;
}
